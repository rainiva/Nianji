/**
 * 零依赖阿里云 OSS Signature V4（OSS4-HMAC-SHA256）客户端，仅使用 Web Standard crypto.subtle + fetch。
 * 同时兼容阿里云 ESA 边缘函数与 Node.js 20+：
 * - REST 对象操作（PUT / DELETE / ListObjectsV2）
 * - PostObject V4 浏览器表单直传凭证（锁死 bucket / key / Content-Type / x-oss-forbid-overwrite / 精确字节长度）
 * - V4 预签名 GET 查看链接（最长 7 天 = 604800 秒）
 */
const encoder = new TextEncoder();

export function normalizeRegion(region) {
  const clean = String(region ?? '').trim().toLowerCase();
  if (!clean) throw new Error('missing oss region');
  const signRegion = clean.startsWith('oss-') ? clean.slice(4) : clean;
  const endpointRegion = clean.startsWith('oss-') ? clean : `oss-${clean}`;
  if (!/^[a-z0-9-]+$/.test(signRegion)) throw new Error('invalid oss region');
  return { signRegion, endpointRegion };
}

export function formatOssDate(date) {
  const iso = date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const compact = iso.replace(/[-:]/g, '');
  return {
    dateStamp: compact.slice(0, 8),
    isoDate: compact,
  };
}

/** RFC 3986 编码；保留路径分隔符 '/' 时设 keepSlash=true。 */
export function uriEncode(str, keepSlash = false) {
  return encodeURIComponent(String(str))
    .replace(/[!'()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%2F/g, keepSlash ? '/' : '%2F');
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function bytesToBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSha256Raw(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function deriveOssV4SigningKey(accessKeySecret, dateStamp, signRegion) {
  const dateKey = await hmacSha256Raw(encoder.encode(`aliyun_v4${accessKeySecret}`), dateStamp);
  const regionKey = await hmacSha256Raw(dateKey, signRegion);
  const serviceKey = await hmacSha256Raw(regionKey, 'oss');
  return hmacSha256Raw(serviceKey, 'aliyun_v4_request');
}

function canonicalQueryString(params) {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [uriEncode(k), uriEncode(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : (a[0] < b[0] ? -1 : 1)))
    .map(([k, v]) => (v === '' ? k : `${k}=${v}`))
    .join('&');
}

function canonicalUri(bucket, key) {
  const cleanKey = String(key ?? '').replace(/^\/+/, '');
  return cleanKey ? `/${bucket}/${uriEncode(cleanKey, true)}` : `/${bucket}/`;
}

/**
 * 计算 OSS V4 Authorization Header（用于服务端 PUT / DELETE / ListObjectsV2 请求）。
 * 必选签入：content-type（如有）、content-md5（如有）、所有 x-oss-* 头；附加头（如 host）写入 AdditionalHeaders。
 */
export async function signOssV4Headers({
  method,
  region,
  bucket,
  key = '',
  query = {},
  headers = {},
  accessKeyId,
  accessKeySecret,
  now = new Date(),
}) {
  const { signRegion, endpointRegion } = normalizeRegion(region);
  const { dateStamp, isoDate } = formatOssDate(now);
  const host = `${bucket}.${endpointRegion}.aliyuncs.com`;
  const normalized = new Map();
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined || v === null) continue;
    normalized.set(k.toLowerCase(), String(v).trim());
  }
  normalized.set('host', host);
  normalized.set('x-oss-date', isoDate);
  normalized.set('x-oss-content-sha256', 'UNSIGNED-PAYLOAD');

  // OSS V4：content-type、content-md5、x-oss-* 为默认必选规范头，其余（此处仅 host）列在 AdditionalHeaders 中。
  const additional = [];
  const headerEntries = [...normalized.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let canonicalHeaders = '';
  for (const [name, value] of headerEntries) {
    canonicalHeaders += `${name}:${value}\n`;
    if (name !== 'content-type' && name !== 'content-md5' && !name.startsWith('x-oss-')) {
      additional.push(name);
    }
  }
  const additionalHeaders = additional.join(';');
  const queryStr = canonicalQueryString(query);
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri(bucket, key),
    queryStr,
    canonicalHeaders,
    additionalHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const scope = `${dateStamp}/${signRegion}/oss/aliyun_v4_request`;
  const stringToSign = [
    'OSS4-HMAC-SHA256',
    isoDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await deriveOssV4SigningKey(accessKeySecret, dateStamp, signRegion);
  const signature = bytesToHex(await hmacSha256Raw(signingKey, stringToSign));
  const authParts = [`Credential=${accessKeyId}/${scope}`];
  if (additionalHeaders) authParts.push(`AdditionalHeaders=${additionalHeaders}`);
  authParts.push(`Signature=${signature}`);

  const outHeaders = {};
  for (const [name, value] of normalized.entries()) {
    if (name !== 'host') outHeaders[name] = value;
  }
  outHeaders.Authorization = `OSS4-HMAC-SHA256 ${authParts.join(',')}`;

  const cleanKey = String(key ?? '').replace(/^\/+/, '');
  const path = cleanKey ? `/${uriEncode(cleanKey, true)}` : '/';
  const url = queryStr ? `https://${host}${path}?${queryStr}` : `https://${host}${path}`;
  return { url, headers: outHeaders, signature, canonicalRequest };
}

/**
 * 生成 OSS V4 PostObject 浏览器表单直传凭证。
 * Policy 硬锁 bucket、key、Content-Type、x-oss-forbid-overwrite 与精确字节长度，客户端无法篡改任何字段。
 */
export async function createOssPostUpload({
  region,
  bucket,
  key,
  contentType,
  size,
  expiresSec = 300,
  accessKeyId,
  accessKeySecret,
  now = new Date(),
}) {
  const { signRegion, endpointRegion } = normalizeRegion(region);
  const { dateStamp, isoDate } = formatOssDate(now);
  const expiration = new Date(now.getTime() + expiresSec * 1000).toISOString();
  const credential = `${accessKeyId}/${dateStamp}/${signRegion}/oss/aliyun_v4_request`;

  const policy = {
    expiration,
    conditions: [
      { bucket },
      ['eq', '$key', key],
      ['eq', '$x-oss-content-type', contentType],
      ['eq', '$x-oss-forbid-overwrite', 'true'],
      ['eq', '$success_action_status', '201'],
      ['content-length-range', size, size],
      { 'x-oss-signature-version': 'OSS4-HMAC-SHA256' },
      { 'x-oss-credential': credential },
      { 'x-oss-date': isoDate },
    ],
  };

  const encodedPolicy = bytesToBase64(encoder.encode(JSON.stringify(policy)));
  const signingKey = await deriveOssV4SigningKey(accessKeySecret, dateStamp, signRegion);
  const signature = bytesToHex(await hmacSha256Raw(signingKey, encodedPolicy));

  return {
    url: `https://${bucket}.${endpointRegion}.aliyuncs.com/`,
    key,
    contentType,
    size,
    fields: {
      key,
      'x-oss-content-type': contentType,
      'x-oss-forbid-overwrite': 'true',
      success_action_status: '201',
      policy: encodedPolicy,
      'x-oss-signature-version': 'OSS4-HMAC-SHA256',
      'x-oss-credential': credential,
      'x-oss-date': isoDate,
      'x-oss-signature': signature,
    },
  };
}

/**
 * 生成 OSS V4 预签名 GET 下载/查看 URL（阿里云限制 expiresSec 为 1 ~ 604800 秒，即最长 7 天）。
 */
export async function signOssGetUrl({
  region,
  bucket,
  key,
  expiresSec = 604800,
  accessKeyId,
  accessKeySecret,
  now = new Date(),
}) {
  const boundedExpires = Math.max(1, Math.min(604800, Math.floor(expiresSec)));
  const { signRegion, endpointRegion } = normalizeRegion(region);
  const { dateStamp, isoDate } = formatOssDate(now);
  const host = `${bucket}.${endpointRegion}.aliyuncs.com`;
  const scope = `${dateStamp}/${signRegion}/oss/aliyun_v4_request`;

  const query = {
    'x-oss-additional-headers': 'host',
    'x-oss-credential': `${accessKeyId}/${scope}`,
    'x-oss-date': isoDate,
    'x-oss-expires': String(boundedExpires),
    'x-oss-signature-version': 'OSS4-HMAC-SHA256',
  };
  const queryStr = canonicalQueryString(query);
  const canonicalRequest = [
    'GET',
    canonicalUri(bucket, key),
    queryStr,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'OSS4-HMAC-SHA256',
    isoDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await deriveOssV4SigningKey(accessKeySecret, dateStamp, signRegion);
  const signature = bytesToHex(await hmacSha256Raw(signingKey, stringToSign));
  const cleanKey = String(key ?? '').replace(/^\/+/, '');
  return `https://${host}/${uriEncode(cleanKey, true)}?${queryStr}&x-oss-signature=${signature}`;
}

function unescapeXml(text) {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

/** 提取 OSS ListObjectsV2 XML 响应中的所有对象键。 */
export function parseListObjectsV2Keys(xml) {
  const keys = [];
  const pattern = /<Key>([\s\S]*?)<\/Key>/g;
  let match;
  while ((match = pattern.exec(xml)) !== null) {
    keys.push(unescapeXml(match[1]));
  }
  return keys;
}

function extractOssErrorCode(xml, status) {
  const match = /<Code>([^<]{1,64})<\/Code>/.exec(xml);
  if (match) return match[1].trim();
  if (status === 409) return 'FileAlreadyExists';
  if (status === 404) return 'NoSuchKey';
  return `OSS_HTTP_${status}`;
}

function makeOssError(status, xml) {
  const code = extractOssErrorCode(xml, status);
  const err = new Error(`OSS request failed (${code})`);
  err.code = code;
  err.status = status;
  return err;
}

/** 创建轻量级零依赖 OSS V4 适配器。 */
export function createOssClient({
  region,
  bucket,
  accessKeyId,
  accessKeySecret,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
}) {
  return {
    async put(key, body, { contentType = 'application/octet-stream', forbidOverwrite = false } = {}) {
      const extraHeaders = { 'content-type': contentType };
      if (forbidOverwrite) extraHeaders['x-oss-forbid-overwrite'] = 'true';
      const signed = await signOssV4Headers({
        method: 'PUT',
        region,
        bucket,
        key,
        headers: extraHeaders,
        accessKeyId,
        accessKeySecret,
        now: now(),
      });
      const res = await fetchImpl(signed.url, { method: 'PUT', headers: signed.headers, body });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw makeOssError(res.status, text);
      }
    },

    async delete(key) {
      const signed = await signOssV4Headers({
        method: 'DELETE',
        region,
        bucket,
        key,
        accessKeyId,
        accessKeySecret,
        now: now(),
      });
      const res = await fetchImpl(signed.url, { method: 'DELETE', headers: signed.headers });
      if (!res.ok && res.status !== 404) {
        const text = await res.text().catch(() => '');
        throw makeOssError(res.status, text);
      }
    },

    async listKeys(prefix, maxKeys = 101) {
      const signed = await signOssV4Headers({
        method: 'GET',
        region,
        bucket,
        key: '',
        query: {
          'list-type': '2',
          'max-keys': String(maxKeys),
          prefix,
        },
        accessKeyId,
        accessKeySecret,
        now: now(),
      });
      const res = await fetchImpl(signed.url, { method: 'GET', headers: signed.headers });
      const text = await res.text().catch(() => '');
      if (!res.ok) throw makeOssError(res.status, text);
      return parseListObjectsV2Keys(text);
    },

    createPostUpload({ key, contentType, size, expiresSec }) {
      return createOssPostUpload({
        region,
        bucket,
        key,
        contentType,
        size,
        expiresSec,
        accessKeyId,
        accessKeySecret,
        now: now(),
      });
    },

    signGetUrl({ key, expiresSec }) {
      return signOssGetUrl({
        region,
        bucket,
        key,
        expiresSec,
        accessKeyId,
        accessKeySecret,
        now: now(),
      });
    },
  };
}
