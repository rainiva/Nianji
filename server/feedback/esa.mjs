/**
 * 阿里云 ESA（边缘安全加速）免费版边缘函数入口。
 * - 静态页面与脚本由 ESA Pages（public/）直接边缘分发（0 次函数消耗）
 * - /v1/* 请求由 esa.jsonc 的 edgeFunctionFirst 精准路由至此
 * - 零第三方依赖：仅使用 Web Standard API + oss-v4.mjs + directmail.mjs
 */
import { createDirectMailClient } from './directmail.mjs';
import { createEdgeOssLimiter, handleFeedbackApi, reply, safeErrorSummary, sha256Hex } from './handler.mjs';
import { LIMITS } from './limits.mjs';
import { createOssClient } from './oss-v4.mjs';

let cachedWorkersEnv;

async function resolveRuntimeEnv(passedEnv) {
  if (passedEnv && typeof passedEnv === 'object' && ('ALIYUN_ACCESS_KEY_ID' in passedEnv || 'IP_SALT' in passedEnv)) {
    return passedEnv;
  }
  if (cachedWorkersEnv === undefined) {
    try {
      const mod = await import('alibaba:workers');
      cachedWorkersEnv = mod?.env ?? null;
    } catch {
      cachedWorkersEnv = null;
    }
  }
  return cachedWorkersEnv ?? passedEnv ?? {};
}

function readEnv(env, name, fallback = undefined) {
  const fromArg = env && typeof env === 'object' ? env[name] : undefined;
  const fromProcess = typeof process !== 'undefined' && process?.env ? process.env[name] : undefined;
  const value = fromArg ?? fromProcess ?? fallback;
  if (value === undefined || value === null || String(value).trim() === '') {
    const err = new Error(`missing env ${name}`);
    err.code = `MISSING_ENV_${name}`;
    throw err;
  }
  return String(value).trim();
}

/**
 * 阿里云 ESA 边缘函数客户端 IP 提取：
 * 优先使用 ESA 运行时可信字段 `request.info.remote_addr`，其次兼容 `clientIp` 与 ESA 托管头 `ali-real-client-ip`。
 * 严禁盲信客户端可伪造的 `x-forwarded-for`，防止绕过单 IP 限流。
 */
export function extractClientIp(request) {
  const remoteAddr = request?.info?.remote_addr;
  if (typeof remoteAddr === 'string' && remoteAddr.trim()) return remoteAddr.trim();
  const clientIp = request?.info?.clientIp;
  if (typeof clientIp === 'string' && clientIp.trim()) return clientIp.trim();
  const realIp = request?.headers?.get?.('ali-real-client-ip');
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return 'unknown';
}

function isAlreadyExists(error) {
  return error?.code === 'FileAlreadyExists' || error?.status === 409;
}

export function createEsaDeps(env, overrides = {}) {
  const accessKeyId = readEnv(env, 'ALIYUN_ACCESS_KEY_ID');
  const accessKeySecret = readEnv(env, 'ALIYUN_ACCESS_KEY_SECRET');
  const ossRegion = readEnv(env, 'OSS_REGION');
  const ossBucket = readEnv(env, 'OSS_BUCKET');
  const mailFrom = readEnv(env, 'MAIL_FROM');
  const mailTo = readEnv(env, 'MAIL_TO');
  const ipSalt = readEnv(env, 'IP_SALT');
  const dmRegion = readEnv(env, 'DM_REGION', 'cn-hangzhou');
  const fetchImpl = overrides.fetchImpl ?? globalThis.fetch;
  const now = overrides.now ?? (() => new Date());

  const oss = overrides.oss ?? createOssClient({
    region: ossRegion,
    bucket: ossBucket,
    accessKeyId,
    accessKeySecret,
    fetchImpl,
    now,
  });

  const mailer = overrides.mailer ?? createDirectMailClient({
    accessKeyId,
    accessKeySecret,
    fromAddress: mailFrom,
    toAddress: mailTo,
    regionId: dmRegion,
    fetchImpl,
    now,
  });

  return {
    now,
    newId: overrides.newId ?? (() => crypto.randomUUID()),
    formKey: ipSalt,
    ipHash: async (ip) => (await sha256Hex(`${ipSalt}:${ip}`)).slice(0, 16),
    tokens: {
      async consume(issuedDate, nonce) {
        try {
          await oss.put(`tokens/${issuedDate}/${nonce}`, '1', { contentType: 'text/plain', forbidOverwrite: true });
          return true;
        } catch (error) {
          if (isAlreadyExists(error)) return false;
          throw error;
        }
      },
      async release(issuedDate, nonce) {
        try {
          await oss.delete(`tokens/${issuedDate}/${nonce}`);
        } catch {
          // Best-effort rollback: never mask the primary error.
        }
      },
    },
    limiter: createEdgeOssLimiter(oss),
    uploads: {
      createPostUpload: (opts) => oss.createPostUpload(opts),
      signGetUrl: (opts) => oss.signGetUrl(opts),
    },
    store: {
      async save(record) {
        const key = `feedback/${record.date}/${record.id}/feedback.json`;
        try {
          await oss.put(key, JSON.stringify(record), {
            contentType: 'application/json; charset=utf-8',
            forbidOverwrite: true,
          });
          return { alreadyExists: false };
        } catch (error) {
          if (isAlreadyExists(error)) return { alreadyExists: true };
          throw error;
        }
      },
    },
    mailer,
  };
}

function toWebResponse(result) {
  return new Response(result.body, {
    status: result.statusCode,
    headers: result.headers,
  });
}

const KNOWN_API_PATHS = new Set(['/v1/token', '/v1/feedback/prepare', '/v1/feedback/commit']);

async function readBoundedBody(request, maxBytes) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return { tooLarge: true };
  if (!request.body || typeof request.body.getReader !== 'function') {
    const buf = new Uint8Array(await request.arrayBuffer());
    return buf.byteLength > maxBytes ? { tooLarge: true } : { bytes: buf };
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes: out };
}

export async function handleEsaRequest(request, env, overrides = {}) {
  try {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    // 路由与方法前置快检：避免把未知路径或超大恶意请求体读进边缘函数内存。
    if (!KNOWN_API_PATHS.has(url.pathname)) return toWebResponse(reply(404, 'not found'));
    if (url.pathname === '/v1/token' && method !== 'GET') return toWebResponse(reply(405, 'GET only'));
    if (url.pathname !== '/v1/token' && method !== 'POST') return toWebResponse(reply(405, 'POST only'));

    let body = new Uint8Array(0);
    if (method === 'POST') {
      const read = await readBoundedBody(request, LIMITS.maxMetaBodyBytes);
      if (read.tooLarge) return toWebResponse(reply(413, 'rejected'));
      body = read.bytes;
    }

    const runtimeEnv = overrides.deps ? undefined : await resolveRuntimeEnv(env);
    const deps = overrides.deps ?? createEsaDeps(runtimeEnv, overrides);
    const result = await handleFeedbackApi({
      method,
      path: url.pathname,
      sourceIp: extractClientIp(request),
      contentType: request.headers.get('content-type') ?? '',
      body,
    }, deps);
    return toWebResponse(result);
  } catch (error) {
    console.error(`feedback esa handler failed: ${safeErrorSummary(error)}`);
    return toWebResponse(reply(500, 'internal error'));
  }
}

export default {
  async fetch(request, context) {
    return handleEsaRequest(request, context);
  },
};
