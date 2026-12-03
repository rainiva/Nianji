/** 网页表单的交互（ADR-031）：规则在 rules.mjs；截图在浏览器里压成 JPEG 后随正文一次同源提交。 */
import { LIMITS } from './limits.mjs';
import {
  draftProblem, feedbackBody, feedbackMessage, fitWithin, hasUnsent, problemField, sendOutcome, versionFrom
} from './rules.mjs';

const $ = (id) => document.getElementById(id);
const version = versionFrom(location.search);
const token = document.querySelector('meta[name="form-token"]').content;
let shots = [];   // { url, bytes, base64 }
let sending = false;
let picking = false;
let doneTimer = null;
let doneHideTimer = null;
// 成功润玉浮签停留几秒后柔和淡出，不常驻。
const NOTICE_MS = 3500;
const TIP_FADE_MS = 260;

const draft = () => ({ text: $('text').value, contact: $('contact').value, shots });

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
    remove.disabled = sending;
    remove.addEventListener('click', () => {
      clearDone(true);
      showFailure(null);
      setNote('shot-note', null);
      URL.revokeObjectURL(shot.url);
      shots = shots.filter((_, i) => i !== index);
      renderShots();
    });
    tile.append(image, remove);
    box.insertBefore(tile, $('add-shot'));
  });
  $('add-shot').hidden = shots.length >= LIMITS.maxShots;
  $('add-shot').disabled = sending || picking;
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

/** 按 limits.mjs 的长边与质量压成 JPEG；透明处垫白底。读不出的图（如部分浏览器解不了的 HEIC）抛错。 */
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
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return { url: URL.createObjectURL(blob), bytes: blob.size, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function addShots(files) {
  clearDone(true);
  showFailure(null);
  setNote('shot-note', null);
  picking = true;
  renderShots();
  try {
    for (const file of files.slice(0, LIMITS.maxShots - shots.length)) {
      try {
        const shot = await compress(file);
        if (shot.bytes > LIMITS.maxShotBytes) {
          URL.revokeObjectURL(shot.url);
          setNote('shot-note', feedbackMessage('SHOT_TOO_LARGE'));
        } else {
          shots = shots.concat([shot]);
        }
      } catch {
        setNote('shot-note', feedbackMessage('SHOT_TOO_LARGE'));
      }
    }
  } finally {
    picking = false;
    renderShots();
  }
}

function setSending(next) {
  sending = next;
  $('send').disabled = next;
  $('send').textContent = next ? '正在发送…' : '发送';
  $('text').disabled = next;
  $('contact').disabled = next;
  renderShots();
}

async function post(body) {
  try {
    const response = await fetch('/v1/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body,
    });
    // 只有服务端自己的回复带 message；平台限流等回复读不出时为 null。
    const message = await response.json().then(reply => reply?.message ?? null, () => null);
    return { status: response.status, message };
  } catch {
    return { status: null, message: null };
  }
}

async function send() {
  if (sending) return;
  const problem = draftProblem(draft());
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
  const { status, message } = await post(feedbackBody(draft(), version, token, $('nj-extra').value));
  const outcome = sendOutcome(status, message);
  setSending(false);
  if (outcome !== 'OK') {
    showFailure(feedbackMessage(outcome));
    return;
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
$('text').addEventListener('input', () => { clearDone(true); showFailure(null); setNote('text-note', null); renderCount(); });
$('contact').addEventListener('input', () => { clearDone(true); showFailure(null); setNote('contact-note', null); });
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
renderShots();
