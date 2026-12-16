/**
 * 网页表单交互（念迹 ADR-031 + ESA 零固定费直传架构）：
 * - 页面静态加载后静默拉取 /v1/token（离线恢复后自动补拉）
 * - 截图在浏览器本地压成 JPEG Blob，不转 Base64，不经边缘函数中转
 * - 发送走两阶段状态机：/v1/feedback/prepare -> 浏览器直传 OSS PostObject -> /v1/feedback/commit
 * - 任一阶段断网失败保留草稿；直传或 commit 失败后未改草稿原地重试会自动跳过已上传项，不重复占限额
 */
import { LIMITS } from './limits.mjs';
import {
  commitBody, draftProblem, feedbackMessage, fitWithin, hasUnsent, isSafeOssUploadUrl, prepareBody, problemField,
  sendOutcome, versionFrom,
} from './rules.mjs';

const $ = (id) => document.getElementById(id);
const version = versionFrom(location.search);
let token = null;
let tokenFetchedAt = 0;
let tokenPromise = null;
let shots = [];   // { url, bytes, blob, contentType }
let pending = null; // { commitToken, uploads, uploaded: Set<number> }
let sending = false;
let picking = false;
let doneTimer = null;
let doneHideTimer = null;
// 成功浮签停留几秒后柔和淡出，不常驻。
const NOTICE_MS = 3500;
const TIP_FADE_MS = 260;

const draft = () => ({ text: $('text').value, contact: $('contact').value, shots });

function invalidatePending() {
  pending = null;
}

function setNote(id, message) {
  $(id).textContent = message ?? '';
}

function showFailure(message) {
  const hasMessage = message !== null;
  $('failure-text').textContent = message ?? '';
  $('failure').hidden = !hasMessage;
  $('version').hidden = hasMessage;
}

function clearDone(immediate = false) {
  if (doneTimer !== null) clearTimeout(doneTimer);
  if (doneHideTimer !== null) clearTimeout(doneHideTimer);
  doneTimer = null;
  doneHideTimer = null;
  const tip = $('done');
  tip.classList.remove('show');
  if (immediate || tip.hidden) {
    tip.hidden = true;
    return;
  }
  doneHideTimer = setTimeout(() => {
    tip.hidden = true;
    doneHideTimer = null;
  }, TIP_FADE_MS);
}

function showDone(message) {
  clearDone(true);
  const tip = $('done');
  $('done-text').textContent = message;
  tip.hidden = false;
  requestAnimationFrame(() => tip.classList.add('show'));
  doneTimer = setTimeout(() => clearDone(false), NOTICE_MS);
}

function renderCount() {
  const length = $('text').value.trim().length;
  $('count').textContent = length > 0 ? `${length.toLocaleString('en-US')} / ${LIMITS.maxTextChars.toLocaleString('en-US')}` : '';
}

function renderShots() {
  const box = $('shots');
  box.querySelectorAll('.shot').forEach(node => node.remove());
  shots.forEach((shot, index) => {
    const tile = document.createElement('div');
    tile.className = 'shot';
    const image = document.createElement('img');
    image.src = shot.url;
    image.alt = `第 ${index + 1} 张截图`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `移除第 ${index + 1} 张截图`);
    remove.disabled = sending || picking;
    remove.addEventListener('click', () => {
      if (sending || picking) return;
      clearDone(true);
      showFailure(null);
      setNote('shot-note', null);
      invalidatePending();
      URL.revokeObjectURL(shot.url);
      shots = shots.filter((_, i) => i !== index);
      renderShots();
    });
    tile.append(image, remove);
    box.insertBefore(tile, $('add-shot'));
  });
  $('add-shot').hidden = shots.length >= LIMITS.maxShots;
  $('add-shot').disabled = sending || picking;
  $('send').disabled = sending || picking;
  $('shot-count').textContent = shots.length > 0 ? `${shots.length} / ${LIMITS.maxShots}` : '';
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image not readable'));
    image.src = url;
  });
}

/** 按 limits.mjs 的长边与质量压成 JPEG Blob；透明处垫白底。读不出的图抛错。 */
async function compress(file) {
  const source = URL.createObjectURL(file);
  try {
    const image = await loadImage(source);
    const size = fitWithin(image.naturalWidth, image.naturalHeight, LIMITS.shotLongEdge);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      result => (result ? resolve(result) : reject(new Error('jpeg encode failed'))), 'image/jpeg', LIMITS.shotQuality));
    return { url: URL.createObjectURL(blob), bytes: blob.size, blob, contentType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function addShots(files) {
  if (sending || picking) return;
  clearDone(true);
  showFailure(null);
  setNote('shot-note', null);
  picking = true;
  renderShots();
  try {
    let added = false;
    for (const file of files.slice(0, LIMITS.maxShots - shots.length)) {
      try {
        const shot = await compress(file);
        if (shot.bytes <= 0 || shot.bytes > LIMITS.maxShotBytes) {
          URL.revokeObjectURL(shot.url);
          setNote('shot-note', feedbackMessage('SHOT_TOO_LARGE'));
        } else {
          shots = shots.concat([shot]);
          added = true;
        }
      } catch {
        setNote('shot-note', feedbackMessage('SHOT_TOO_LARGE'));
      }
    }
    if (added) invalidatePending();
  } finally {
    picking = false;
    renderShots();
  }
}

function setSending(next) {
  sending = next;
  $('send').textContent = next ? '正在发送…' : '发送';
  $('text').disabled = next;
  $('contact').disabled = next;
  renderShots();
}

async function ensureToken() {
  if (token !== null) return { ok: true, fresh: false };
  if (tokenPromise !== null) return tokenPromise;
  tokenPromise = (async () => {
    try {
      const response = await fetch('/v1/token', { method: 'GET', cache: 'no-store' });
      if (!response.ok) return { ok: false, status: response.status, fresh: false };
      const data = await response.json().then(d => d, () => null);
      if (typeof data?.token === 'string' && data.token.length > 0) {
        token = data.token;
        tokenFetchedAt = Date.now();
        return { ok: true, fresh: true };
      }
      return { ok: false, status: 500, fresh: false };
    } catch {
      return { ok: false, status: null, fresh: false };
    } finally {
      tokenPromise = null;
    }
  })();
  return tokenPromise;
}

async function postJson(path, body) {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body,
    });
    const data = await response.json().then(d => d, () => null);
    return { status: response.status, data };
  } catch {
    return { status: null, data: null };
  }
}

async function uploadToOss(upload, blob) {
  if (!isSafeOssUploadUrl(upload?.url) || !upload.fields || typeof upload.fields !== 'object') {
    return { ok: false, status: 500 };
  }
  const formData = new FormData();
  for (const [key, value] of Object.entries(upload.fields)) {
    formData.append(key, String(value));
  }
  formData.append('file', blob);
  try {
    const response = await fetch(upload.url, { method: 'POST', body: formData });
    // OSS 返回 201 或 409 FileAlreadyExists（同一 key 已由上一次重试写入成功）均视为该附件就绪。
    return { ok: response.status === 200 || response.status === 201 || response.status === 204 || response.status === 409, status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

async function send() {
  if (sending || picking) return;
  const currentDraft = draft();
  const problem = draftProblem(currentDraft);
  ['text-note', 'contact-note', 'shot-note'].forEach(id => setNote(id, null));
  if (problem !== null) {
    const field = problemField(problem);
    const noteId = field === 'TEXT' ? 'text-note' : field === 'CONTACT' ? 'contact-note' : 'shot-note';
    const target = $(field === 'TEXT' ? 'text' : field === 'CONTACT' ? 'contact' : 'shots');
    setNote(noteId, feedbackMessage(problem));
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (field !== 'SHOTS') target.focus({ preventScroll: true });
    return;
  }

  showFailure(null);
  clearDone(true);
  setSending(true);
  let outcome = 'SERVER';
  try {
    if (pending === null) {
      if (token === null) {
        const tokResult = await ensureToken();
        if (!tokResult.ok) {
          outcome = sendOutcome(tokResult.status ?? null, null);
          showFailure(feedbackMessage(outcome));
          return;
        }
        // 离线打开页面刚补拉到新令牌时，避免因 < minFillMs 被服务端防机器人静默丢弃。
        if (tokResult.fresh && Date.now() - tokenFetchedAt < LIMITS.minFillMs) {
          showFailure(feedbackMessage('TOKEN_READY'));
          return;
        }
      }
      const prep = await postJson('/v1/feedback/prepare', prepareBody(currentDraft, version, token, $('nj-extra').value));
      outcome = sendOutcome(prep.status, prep.data?.message ?? null);
      if (outcome !== 'OK') {
        showFailure(feedbackMessage(outcome));
        return;
      }
      // 蜜罐静默丢弃响应（无 commitToken）：保持一致的成功体验。
      if (prep.data?.mode === 'done' || typeof prep.data?.commitToken !== 'string') {
        finishSuccess(null);
        return;
      }
      if (typeof prep.data.nextToken === 'string' && prep.data.nextToken.length > 0) {
        token = prep.data.nextToken;
        tokenFetchedAt = Date.now();
      }
      const uploads = Array.isArray(prep.data.uploads) ? prep.data.uploads : [];
      if (uploads.length !== currentDraft.shots.length) {
        showFailure(feedbackMessage('SERVER'));
        return;
      }
      pending = { commitToken: prep.data.commitToken, uploads, uploaded: new Set() };
    }

    for (let i = 0; i < pending.uploads.length; i += 1) {
      if (pending.uploaded.has(i)) continue;
      const up = await uploadToOss(pending.uploads[i], currentDraft.shots[i].blob);
      if (!up.ok) {
        outcome = up.status === null ? 'OFFLINE' : 'SERVER';
        showFailure(feedbackMessage(outcome));
        return;
      }
      pending.uploaded.add(i);
    }

    const committed = await postJson('/v1/feedback/commit', commitBody(currentDraft, version, pending.commitToken));
    outcome = sendOutcome(committed.status, committed.data?.message ?? null);
    if (outcome !== 'OK') {
      if (outcome === 'EXPIRED') invalidatePending();
      showFailure(feedbackMessage(outcome));
      return;
    }
    const nextToken = typeof committed.data?.nextToken === 'string' && committed.data.nextToken.length > 0
      ? committed.data.nextToken
      : null;
    finishSuccess(nextToken);
  } finally {
    setSending(false);
  }
}

function finishSuccess(nextToken) {
  invalidatePending();
  if (nextToken) {
    token = nextToken;
    tokenFetchedAt = Date.now();
  }
  $('text').value = '';
  $('contact').value = '';
  shots.forEach(shot => URL.revokeObjectURL(shot.url));
  shots = [];
  renderShots();
  renderCount();
  showDone(feedbackMessage('OK'));
}

$('version').textContent = `仅附带版本号 ${version}，不收集设备信息`;
$('text').addEventListener('input', () => {
  clearDone(true);
  showFailure(null);
  setNote('text-note', null);
  invalidatePending();
  renderCount();
  if (token === null) ensureToken();
});
$('contact').addEventListener('input', () => {
  clearDone(true);
  showFailure(null);
  setNote('contact-note', null);
  invalidatePending();
});
$('add-shot').addEventListener('click', () => $('shot-input').click());
$('shot-input').addEventListener('change', (event) => {
  const files = Array.from(event.target.files ?? []);
  event.target.value = '';
  if (files.length > 0) addShots(files);
});
$('send').addEventListener('click', () => { send(); });
// 填了内容还没发就关页或返回，浏览器先确认。
window.addEventListener('beforeunload', (event) => {
  if (!sending && hasUnsent(draft())) event.preventDefault();
});
window.addEventListener('online', () => {
  if (token === null) ensureToken();
});
renderShots();
ensureToken();
