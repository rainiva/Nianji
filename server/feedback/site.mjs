import { readFileSync } from 'node:fs';
import { LIMITS } from './limits.mjs';

/**
 * 问题反馈网页（ADR-031）：App 用系统浏览器打开 GET /?v=版本号，网页用同源 POST 把反馈交给 handler。
 * 只提供这一页和它的三个脚本；脚本只能从本站加载，网页只能连本站。
 */
const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const SCRIPTS = new Map(['form.mjs', 'rules.mjs', 'limits.mjs'].map(name => [`/${name}`, read(name)]));

const SECURITY = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src blob:; " +
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** 表单页带本次打开时签发的令牌（只含数字、点与 base64url 字符，可直接写进属性）。 */
const page = (token) => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="form-token" content="${token}">
<title>念迹 · 问题反馈</title>
<style>
:root { --paper: #F3EEE2; --surface: #F9F5EC; --ink: #4F7262; --ink-fill: #8AAA98; --on-ink: #1F2B25; --text: #2B2A27;
  --muted: #6F6A60; --placeholder: #9B9486; --rule: #E2DCCD; --control: #8F8774; --danger: #A2412F; --notice: #EFE6CF;
  --scrim: rgba(43, 42, 39, .38); }
@media (prefers-color-scheme: dark) {
  :root { --paper: #131716; --surface: #1C2220; --ink: #93C2AE; --ink-fill: #689885; --on-ink: #10221B; --text: #E9E4D8;
    --muted: #A7A196; --placeholder: #6B6860; --rule: #2C3431; --control: #66736D; --danger: #E08A76; --notice: #2B2A20;
    --scrim: rgba(0, 0, 0, .55); }
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--paper); color: var(--text); }
body { font: 15px/1.6 system-ui, -apple-system, "HarmonyOS Sans SC", "PingFang SC", sans-serif; }
main { max-width: 560px; margin: 0 auto; padding: calc(16px + env(safe-area-inset-top)) 20px 180px; }
h1 { font-size: 20px; font-weight: 500; margin: 8px 0 16px; }
.notice { display: flex; gap: 8px; padding: 12px 14px; border-radius: 8px; background: var(--notice); margin-bottom: 16px; }
.notice.fail { color: var(--danger); }
.label { display: flex; justify-content: space-between; color: var(--muted); font-size: 13px; margin: 24px 0 8px; }
.label:first-of-type { margin-top: 0; }
textarea, input[type=text] { width: 100%; font: inherit; color: var(--text); background: transparent; caret-color: var(--ink);
  border: .5px solid var(--control); border-radius: 8px; padding: 12px 14px; outline: none; }
textarea { min-height: 132px; resize: vertical; }
textarea:focus, input[type=text]:focus { border: 1px solid var(--ink); padding: 11.5px 13.5px; }
::placeholder { color: var(--placeholder); }
.note { color: var(--danger); font-size: 13px; margin: 6px 0 0; }
.note:empty { display: none; }
.shots { display: flex; flex-wrap: wrap; gap: 16px; }
.shot { position: relative; width: 74px; height: 154px; border-radius: 8px; overflow: hidden; background: var(--surface);
  border: .5px solid var(--control); }
.shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
.shot button { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 50%; border: 0; padding: 0;
  background: var(--scrim); color: #fff; font-size: 14px; line-height: 22px; }
.add { width: 74px; height: 154px; border-radius: 8px; border: 1px dashed var(--ink); color: var(--ink); background: none;
  font: inherit; font-size: 13px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.add span { font-size: 22px; line-height: 1; }
.warn { margin: 8px 0 0; padding-left: 8px; border-left: 2px solid var(--control); color: var(--muted); font-size: 13px; }
footer { position: fixed; left: 0; right: 0; bottom: 0; background: var(--paper);
  padding: 12px 20px calc(24px + env(safe-area-inset-bottom)); box-shadow: 0 -6px 16px rgba(0, 0, 0, .06); }
footer > * { max-width: 520px; margin-left: auto; margin-right: auto; }
.ver { text-align: center; color: var(--muted); font-size: 13px; margin-bottom: 16px; }
#send { display: block; width: 100%; min-height: 52px; border: 0; border-radius: 999px; background: var(--ink-fill);
  color: var(--on-ink); font: inherit; font-size: 17px; font-weight: 500; }
button:disabled { opacity: .5; }
[hidden] { display: none !important; }
/* 防机器人的陷阱栏：真人看不见、读屏跳过、Tab 键不经过；程序自动填表会填它。 */
.trap { position: absolute; left: -10000px; top: 0; width: 1px; height: 1px; overflow: hidden; }
</style>
<script type="module" src="/form.mjs"></script>
</head><body>
<main>
  <h1>问题反馈</h1>
  <div class="notice fail" id="failure" role="alert" hidden></div>
  <div class="notice" id="done" role="status" hidden></div>
  <noscript><p class="notice fail">这一页需要开启 JavaScript 才能发送。</p></noscript>
  <label class="label" for="text"><span>反馈内容</span><span id="count"></span></label>
  <textarea id="text"
    placeholder="遇到的问题或建议，都可以写在这里&#10;如遇异常，写明在哪个页面、做了什么，方便排查"></textarea>
  <p class="note" id="text-note"></p>
  <label class="label" for="contact"><span>联系方式（选填）</span></label>
  <input type="text" id="contact" placeholder="邮箱或微信号，方便进一步沟通" autocomplete="off">
  <p class="note" id="contact-note"></p>
  <div class="label"><span>截图（选填，最多 ${LIMITS.maxShots} 张）</span><span id="shot-count"></span></div>
  <div class="shots" id="shots">
    <button type="button" class="add" id="add-shot" aria-label="添加截图"><span>＋</span>添加</button>
  </div>
  <input type="file" id="shot-input" accept="image/*" multiple hidden>
  <p class="note" id="shot-note"></p>
  <p class="warn">截图会直接发送，含修习记录可先遮挡</p>
  <div class="trap" aria-hidden="true">
    <label for="nj-extra">这一栏请留空</label>
    <input type="text" id="nj-extra" tabindex="-1" autocomplete="off">
  </div>
</main>
<footer>
  <p class="ver" id="version">仅附带版本号，不收集设备信息</p>
  <button type="button" id="send">发送</button>
</footer>
</body></html>
`;

const respond = (statusCode, type, body, cache = 'no-cache') =>
  ({ statusCode, headers: { ...SECURITY, 'Cache-Control': cache, 'Content-Type': type }, body });

/** GET 请求：根路径给带令牌的表单页（每次新签，不缓存），三个脚本按名给出，其余 404。 */
export function siteResponse(path, token) {
  if (path === '/' || path === '') return respond(200, 'text/html; charset=utf-8', page(token), 'no-store');
  const script = SCRIPTS.get(path);
  if (script !== undefined) return respond(200, 'text/javascript; charset=utf-8', script);
  return respond(404, 'text/plain; charset=utf-8', 'not found');
}
