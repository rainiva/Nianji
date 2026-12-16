/**
 * 零依赖阿里云邮件推送 DirectMail（SingleSendMail 2015-11-23）HTTPS RPC 客户端。
 * 仅使用 Web Standard crypto.subtle + fetch，兼容阿里云 ESA 边缘函数与 Node.js 20+。
 */
const encoder = new TextEncoder();

/** 阿里云 RPC 签名专用的 RFC 3986 百分号编码（空格为 %20，! ' ( ) * 全部转义）。 */
export function rpcPercentEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/[!'()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function bytesToBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

async function hmacSha1Base64(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToBase64(new Uint8Array(sig));
}

/** 计算阿里云 RPC 1.0 HMAC-SHA1 签名，并输出可直接作为 POST application/x-www-form-urlencoded 的请求体。 */
export async function signDirectMailRpc(params, accessKeySecret, method = 'POST') {
  const sortedEntries = Object.entries(params)
    .filter(([k, v]) => k !== 'Signature' && v !== undefined && v !== null)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = sortedEntries
    .map(([k, v]) => `${rpcPercentEncode(k)}=${rpcPercentEncode(v)}`)
    .join('&');

  const stringToSign = `${method.toUpperCase()}&${rpcPercentEncode('/')}&${rpcPercentEncode(canonicalQuery)}`;
  const signature = await hmacSha1Base64(`${accessKeySecret}&`, stringToSign);
  const body = `Signature=${rpcPercentEncode(signature)}&${canonicalQuery}`;
  return { signature, stringToSign, body };
}

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function extractDmErrorCode(raw, status) {
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.Code === 'string' && parsed.Code) return parsed.Code;
  } catch {
    const xmlMatch = /<Code>([^<]{1,64})<\/Code>/.exec(raw);
    if (xmlMatch) return xmlMatch[1].trim();
  }
  return `DM_HTTP_${status}`;
}

export function resolveDirectMailEndpoint(regionId = 'cn-hangzhou') {
  const clean = String(regionId ?? 'cn-hangzhou').trim().toLowerCase();
  if (!clean || clean === 'cn-hangzhou') return 'https://dm.aliyuncs.com/';
  return `https://dm.${clean}.aliyuncs.com/`;
}

export function createDirectMailClient({
  accessKeyId,
  accessKeySecret,
  fromAddress,
  toAddress,
  regionId = 'cn-hangzhou',
  endpoint = resolveDirectMailEndpoint(regionId),
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  newNonce = () => crypto.randomUUID(),
}) {
  return {
    async send({ subject, text, html }) {
      const timestamp = now().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const params = {
        AccessKeyId: accessKeyId,
        AccountName: fromAddress,
        Action: 'SingleSendMail',
        AddressType: '1',
        Format: 'JSON',
        RegionId: regionId,
        ReplyToAddress: 'false',
        SignatureMethod: 'HMAC-SHA1',
        SignatureNonce: newNonce(),
        SignatureVersion: '1.0',
        Subject: subject,
        TextBody: text,
        Timestamp: timestamp,
        ToAddress: toAddress,
        Version: '2015-11-23',
      };
      if (html) params.HtmlBody = html;
      const { body } = await signDirectMailRpc(params, accessKeySecret, 'POST');
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
        body,
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        const code = extractDmErrorCode(raw, res.status);
        const err = new Error(`DirectMail request failed (${code})`);
        err.code = code;
        err.status = res.status;
        throw err;
      }
    },
  };
}
