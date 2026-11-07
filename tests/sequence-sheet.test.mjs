// 执行面板自身的事件方法；不模拟 ArkUI 渲染，专门守护异步预览与确认边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as panel from '../entry/src/main/ets/presentation/SequencePanel.ts';
import { errorMessage, retryable } from '../entry/src/main/ets/presentation/Errors.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const D = '2026-11-07';
const deferred = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const preview = (quantity, reaffirm = false, books = false) => ({
  edit: { taskId: 't', date: D, quantity, baseline: null }, recordRevision: 1,
  impact: { requiresReaffirmation: reaffirm, changedDays: books ? [
    { date: '2026-11-08', oldBooksAfter: 0, newBooksAfter: 1, oldDailyBooks: 0, newDailyBooks: 1 },
  ] : [],
    before: { totalBooks: 0, days: [] }, after: { totalBooks: books ? 1 : 0, days: [] } },
});

function sheet(overrides = {}) {
  const path = new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url);
  let source = readFileSync(path, 'utf8');
  source = source.slice(0, source.indexOf('  @Builder')) + '\n}';
  source = source.replace(/^import[\s\S]*?;\r?\n/gm, '')
    .replace(/@(?:ComponentV2|Require|Param|Local|Event)\b/g, '').replace('export struct SequenceSheet', 'class SequenceSheet');
  const timers = new Map();
  let nextTimer = 0;
  const confirms = [];
  const done = [];
  const services = { sequences: { previewDay: async (_id, _date, value) => preview(value),
    confirmEdit: async (value, reaffirm) => { confirms.push([value, reaffirm]); }, ...overrides },
    days: { dayView: async () => ({ tasks: [{ taskId: 't', sequence: { conflicts: [
      { date: D, confirmedStart: 1, projectedStart: 2 },
    ] } }] }) } };
  const dependencies = { ...panel, errorMessage, retryable, RuleViolation,
    appServices: async () => services,
    window: { getLastWindow: async () => ({ on() {}, off() {} }) },
    setTimeout: (callback, delay) => { assert.equal(delay, 300); timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  };
  const instance = new Function(...Object.keys(dependencies), stripTypeScriptTypes(source) + '\nreturn new SequenceSheet();')(...Object.values(dependencies));
  Object.assign(instance, { task: { taskId: 't', name: '经', unit: '品', actual: 2, target: 2 },
    date: D, today: D, titles: ['第1品', '第2品'], session: 7,
    getUIContext: () => ({ getHostContext() {}, px2vp: n => n }),
    onDone: (...args) => done.push(args) });
  return { instance, confirms, done, services, timers,
    flush: async () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); await tick(); } };
}

test('quantity edits invalidate immediately, debounce and discard late or closed previews', async () => {
  const requests = [];
  const s = sheet({ previewDay: async (_id, _date, n) => { const p = deferred(); requests.push([n, p]); return p.promise; } });
  s.instance.aboutToAppear(); await tick();
  s.instance.changeQuantity('3');
  assert.equal(s.instance.preview, null);
  assert.equal(s.timers.size, 1);
  requests[0][1].resolve(preview(2)); await tick();
  assert.equal(s.instance.preview, null);
  await s.flush();
  assert.equal(requests[1][0], 3);
  s.instance.changeQuantity('4'); await s.flush();
  requests[2][1].resolve(preview(4)); await tick();
  requests[1][1].resolve(preview(3)); await tick();
  assert.equal(s.instance.preview.edit.quantity, 4);
  s.instance.changeQuantity('5'); await s.flush();
  s.instance.aboutToDisappear();
  requests[3][1].resolve(preview(5)); await tick();
  assert.equal(s.instance.preview, null);
});

test('save re-previews mismatched input and locks the impact snapshot until going back', async () => {
  const s = sheet({ previewDay: async (_id, _date, n) => preview(n, true) });
  s.instance.quantityText = '3'; s.instance.preview = preview(2);
  await s.instance.save();
  assert.equal(s.instance.view, 'IMPACT');
  const locked = s.instance.snapshot;
  s.instance.changeQuantity('9');
  assert.equal(s.instance.quantityText, '3');
  await s.instance.confirmImpact();
  assert.equal(s.confirms[0][0], locked);
  assert.equal(s.confirms[0][1], true);
  assert.deepEqual(s.done, [[true, 7, 't']]);
});

test('book-only impact saves without reaffirmation; deletion requires its inline confirmation', async () => {
  const s = sheet({ previewDay: async (_id, _date, n) => preview(n, false, true) });
  s.instance.quantityText = '3'; await s.instance.save();
  assert.equal(s.instance.view, 'IMPACT');
  await s.instance.confirmImpact(); assert.equal(s.confirms[0][1], false);
  const del = sheet(); del.instance.changeQuantity(''); await del.flush();
  assert.equal(del.instance.preview, null);
  await del.instance.save(); assert.equal(del.instance.view, 'CONFIRM_DELETE');
  assert.equal(del.confirms.length, 0);
  await del.instance.remove(); assert.equal(del.confirms[0][0].edit.quantity, 0);
  assert.equal(del.confirms[0][1], false);
});

test('completing a book only today saves directly with one tap', async () => {
  const chosen = preview(3, false, true);
  chosen.impact.changedDays[0].date = D;
  const s = sheet({ previewDay: async () => chosen });
  s.instance.quantityText = '3';
  await s.instance.save();
  assert.equal(s.instance.view, 'EDIT');
  assert.deepEqual(s.confirms, [[chosen, false]]);
  assert.deepEqual(s.done, [[true, 7, 't']]);
});

test('the impact count line is rendered only when it is non-null', () => {
  const source = readFileSync(new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url), 'utf8');
  assert.match(source, /if \(this\.impact\(\)\?\.count !== null\)\s*\{\s*Text\(this\.impact\(\)\?\.count \?\? ''\)/);
});

test('editing reserves reading and summary space across chapter counts and preview states', () => {
  const source = readFileSync(new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url), 'utf8');
  const editor = source.slice(source.indexOf('  editor(): void {'), source.indexOf('  impactContent(): void {'));
  // Check the ArkUI container boundaries; Node cannot measure the device's FIT_CONTENT sheet.
  function container(start) {
    const open = editor.indexOf('{', start);
    let depth = 1;
    let end = open + 1;
    while (depth > 0 && end < editor.length) {
      if (editor[end] === '{') depth++;
      if (editor[end] === '}') depth--;
      end++;
    }
    return { body: editor.slice(open + 1, end - 1), tail: editor.slice(end), end };
  }
  const area = container(editor.indexOf('    Column() {'));
  assert.match(area.tail, /^\.width\('100%'\)\.height\(170\)\.alignItems\(HorizontalAlign.Start\)/);
  for (const text of ['按顺序推定的品目', '删除后这天不再有记录', '正在推算…']) {
    assert.ok(area.body.includes(text), `${text} must share the fixed reading area`);
  }
  assert.match(area.body, /Text\(this\.reading\(\)\?\.more/);
  assert.doesNotMatch(area.body, /Text\(this\.reading\(\)\?\.(after|finished|next)/);
  const scroll = container(editor.indexOf('Scroll()', editor.indexOf('    Column() {')));
  assert.ok(scroll.end < area.end, 'chapter scrolling must remain inside the reading area');
  assert.match(scroll.body, /ForEach\(this\.reading\(\)\?\.chapters/);
  assert.match(scroll.body, /\.lineHeight\(24\)/);
  assert.match(scroll.tail, /^\.width\('100%'\)\.height\(120\)\.scrollBar\(BarState.Off\)/);
  const summary = container(editor.indexOf('    Column() {', area.end));
  assert.match(summary.tail, /^\.width\('100%'\)\.height\(90\)\.alignItems\(HorizontalAlign.Start\)/);
  for (const line of ['after', 'finished', 'next']) {
    assert.ok(summary.body.includes(`Text(this.reading()?.${line} ?? '')`));
  }
  assert.doesNotMatch(summary.body, /\bif\s*\(/, 'empty preview and finished states must retain their line slots');
});

test('stale confirmation refreshes the frozen quantity and conflict re-reads the day', async () => {
  const s = sheet({ confirmEdit: async () => { throw new RuleViolation('STALE_PREVIEW', 'stale'); },
    previewDay: async (_id, _date, n) => preview(n, true) });
  s.instance.quantityText = '3'; await s.instance.save(); await s.instance.confirmImpact();
  assert.equal(s.instance.view, 'STALE');
  await s.instance.refresh(); assert.equal(s.instance.view, 'IMPACT');
  const c = sheet({ previewDay: async () => { throw new RuleViolation('ANCHOR_CONFLICT', 'conflict'); } });
  c.instance.quantityText = '3'; await c.instance.save();
  assert.equal(c.instance.view, 'CONFLICT');
  assert.deepEqual(c.instance.conflicts, ['11月7日：保存时从第1品起，现在推出第2品']);
  assert.equal(c.confirms.length, 0);
});

test('delete impact requires reaffirmation; refresh without impact returns to editing without writing', async () => {
  const s = sheet({ previewDay: async (_id, _date, n) => preview(n, true) });
  s.instance.changeQuantity('0'); await s.instance.save(); await s.instance.remove();
  assert.equal(s.instance.view, 'IMPACT');
  assert.equal(s.instance.snapshot.edit.quantity, 0);
  assert.equal(s.confirms.length, 0);
  await s.instance.confirmImpact(); assert.equal(s.confirms[0][1], true);
  const stale = sheet({ confirmEdit: async () => { throw new RuleViolation('STALE_PREVIEW', 'stale'); } });
  stale.instance.quantityText = '3'; await stale.instance.save();
  assert.equal(stale.instance.view, 'STALE');
  await stale.instance.refresh();
  assert.equal(stale.instance.view, 'EDIT');
  assert.equal(stale.instance.snapshot, null);
  assert.equal(stale.instance.preview.edit.quantity, 3);
  assert.equal(stale.done.length, 0);
});

test('confirmation and refresh conflicts share day re-reading, including failed reads', async () => {
  for (const operation of ['confirmImpact', 'refresh']) {
    let reads = 0;
    const conflict = async () => { throw new RuleViolation('ANCHOR_CONFLICT', 'conflict'); };
    const s = sheet(operation === 'confirmImpact' ? { confirmEdit: conflict } : { previewDay: conflict });
    s.services.days.dayView = async date => { reads++; assert.equal(date, D); throw new Error('read failed'); };
    s.instance.snapshot = preview(3, true);
    s.instance.view = operation === 'confirmImpact' ? 'IMPACT' : 'STALE';
    await s.instance[operation]();
    assert.equal(reads, 1);
    assert.equal(s.instance.view, 'CONFLICT');
    assert.deepEqual(s.instance.conflicts, []);
    assert.equal(s.instance.failure, null);
  }
});

test('a matching preview is reused and failed confirmation can retry the same snapshot', async () => {
  const s = sheet({ previewDay: async () => { throw new Error('must reuse'); } });
  const cached = preview(3);
  s.instance.quantityText = '3'; s.instance.preview = cached;
  await s.instance.save();
  assert.equal(s.confirms[0][0], cached);
  const retry = sheet();
  let attempts = 0;
  retry.services.sequences.confirmEdit = async () => { if (++attempts === 1) throw new Error('disk busy'); };
  retry.instance.quantityText = '3';
  await retry.instance.save();
  assert.equal(retry.instance.canRetry, true);
  assert.equal(retry.instance.failure, '没有保存成功，原记录未改动');
  retry.instance.retry(); await tick();
  assert.equal(attempts, 2);
  assert.deepEqual(retry.done, [[true, 7, 't']]);
});

test('closing ignores late preview errors but reports an already successful write with its original session', async () => {
  const pending = deferred();
  const s = sheet({ previewDay: () => pending.promise });
  s.instance.quantityText = '3'; s.instance.previewCurrent(); await tick();
  s.instance.close();
  pending.reject(new RuleViolation('ANCHOR_CONFLICT', 'late')); await tick();
  assert.equal(s.instance.view, 'EDIT');
  const write = deferred();
  const saving = sheet({ confirmEdit: () => write.promise });
  saving.instance.quantityText = '3'; const result = saving.instance.save(); await tick();
  saving.instance.close(); write.resolve(); await result;
  assert.deepEqual(saving.done, [[false, 7, 't'], [true, 7, 't']]);
});
