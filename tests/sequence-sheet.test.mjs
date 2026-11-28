// 直接执行纯展示层状态机；页面仅保留设备布局契约的文本检查。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SequenceSheetFlow } from '../entry/src/main/ets/presentation/SequenceSheetFlow.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { openServices } from './support/fixture.mjs';

const D = '2026-11-07';
const deferred = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const preview = (quantity, reaffirm = false, books = false) => ({
  edit: { taskId: 't', date: D, quantity, baseline: null }, recordRevision: 1,
  impact: { requiresReaffirmation: reaffirm, changedDays: books ? [
    { date: '2026-11-08', oldBooksAfter: 0, newBooksAfter: 1, oldDailyBooks: 0, newDailyBooks: 1 },
  ] : [],
    before: { totalBooks: 0, days: [] }, after: { totalBooks: books ? 1 : 0, days: [
      { date: D, quantity, startChapter: 1, booksCompletedOnDay: Math.floor(quantity / 2),
        booksAfterDay: Math.floor(quantity / 2), progressAfterDay: quantity % 2, nextChapterAfterDay: quantity % 2 + 1,
        chapterPreview: [] },
    ] } },
});

function sheet(overrides = {}) {
  const timers = new Map();
  let nextTimer = 0;
  const confirms = [];
  const done = [];
  const states = [];
  const switches = [];
  const services = { sequences: { previewDay: async (_id, _date, value) => preview(value),
    confirmEdit: async (value, reaffirm) => { confirms.push([value, reaffirm]); }, ...overrides },
    days: { dayView: async () => ({ tasks: [{ taskId: 't', sequence: { conflicts: [
      { date: D, confirmedStart: 1, projectedStart: 2 },
    ] } }] }) } };
  const instance = new SequenceSheetFlow({
    task: { taskId: 't', name: '经', unit: '品', actual: 2, target: 2, scriptureId: 'scripture' },
    date: D, today: D, titles: ['第1品', '第2品'], scriptureTitle: '经', session: 7,
  }, {
    previewDay: (...args) => services.sequences.previewDay(...args),
    confirmEdit: (...args) => services.sequences.confirmEdit(...args),
    dayView: (...args) => services.days.dayView(...args),
    schedule: (callback, delay) => { assert.equal(delay, 300); timers.set(++nextTimer, callback); return nextTimer; },
    cancel: id => timers.delete(id),
  }, (...args) => done.push(args), state => states.push(state), (...args) => switches.push(args));
  return { instance, confirms, done, services, timers, states, switches,
    flush: async () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); await tick(); } };
}

test('switch to free is offered only for reaffirmation impact, writes nothing and drops late reads', async () => {
  const s = sheet(); s.instance.switchToFree(); assert.deepEqual(s.switches, []);
  s.instance.snapshot = preview(3, false, true); s.instance.view = 'IMPACT';
  s.instance.switchToFree(); assert.deepEqual(s.switches, []);
  const pending = deferred(); s.services.sequences.previewDay = () => pending.promise;
  s.instance.quantityText = '3'; s.instance.previewCurrent();
  s.instance.snapshot = preview(3, true); s.instance.view = 'IMPACT';
  s.instance.switchToFree(); const published = s.states.length;
  assert.deepEqual(s.switches, [[D, 'scripture']]); assert.deepEqual(s.confirms, []);
  assert.deepEqual(s.done, []);
  pending.resolve(preview(9)); await tick();
  assert.equal(s.states.length, published);
  s.instance.switchToFree(); assert.equal(s.switches.length, 1);
});

test('publishes replacement states for input, pending saves and asynchronous results', async () => {
  const pending = deferred();
  const s = sheet({ previewDay: () => pending.promise });
  s.instance.changeQuantity('3');
  assert.equal(s.states.at(-1)?.quantityText, '3');
  assert.equal(s.states.at(-1).value, 3);
  assert.equal(s.states.at(-1).action.enabled, true);
  const saving = s.instance.save();
  assert.equal(s.states.at(-1).busy, true);
  assert.equal(s.states.at(-1).busyText, '正在保存…');
  pending.resolve(preview(3, true)); await saving;
  assert.equal(s.states.at(-1).view, 'IMPACT');
  assert.equal(s.states.at(-1).busy, false);
  assert.notEqual(s.states.at(-1), s.states[0]);
});

test('opening reads the start once; edits before and after that read project immediately without queries or timers', async () => {
  const requests = [];
  const s = sheet({ previewDay: async (_id, _date, n) => { const p = deferred(); requests.push([n, p]); return p.promise; } });
  s.instance.start(); await tick();
  s.instance.changeQuantity('3');
  assert.equal(s.instance.preview, null);
  assert.equal(s.timers.size, 0);
  assert.equal(s.instance.state.picker, null);
  requests[0][1].resolve(preview(2)); await tick();
  assert.equal(s.instance.state.picker.range, '第 1 品～第 2 部第 1 品');
  s.instance.changeQuantity('4');
  assert.equal(s.instance.state.picker.range, '第 1 品～第 2 部第 2 品');
  assert.equal(requests.length, 1);
  s.instance.selectChapter(s.instance.state.picker.books[1].chapters[0]);
  assert.equal(s.instance.state.value, 3);
  s.instance.selectChapter(s.instance.state.picker.books[0].chapters[0]);
  assert.equal(s.instance.state.value, 1);
  s.instance.step(1);
  assert.equal(s.instance.state.value, 2);
  s.instance.step(-5);
  assert.equal(s.instance.state.value, 1);
  s.instance.changeQuantity('0');
  assert.equal(s.instance.state.picker.books.flatMap(b => b.chapters).some(c => c.selected), false);
  assert.equal(s.instance.state.action.enabled, false);
  s.instance.dispose();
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

test('cancel deletion before the initial start arrives reloads that start and keeps the empty draft', async () => {
  const requests = [];
  const s = sheet({ previewDay: (_id, _date, value) => {
    const result = deferred(); requests.push([value, result]); return result.promise;
  } });
  s.instance.start();
  s.instance.changeQuantity('');
  await s.instance.save();
  assert.equal(s.instance.view, 'EDIT', 'clearing input never triggers delete');
  s.instance.requestDelete();
  assert.equal(s.instance.view, 'CONFIRM_DELETE');
  s.instance.back();
  assert.equal(requests.length, 2);
  assert.equal(requests[1][0], 1);
  requests[1][1].resolve(preview(1)); await tick();
  assert.equal(s.instance.state.quantityText, '');
  assert.ok(s.instance.state.picker);
  assert.equal(s.instance.state.picker.books[0].chapters.some(c => c.selected), false);
  requests[0][1].resolve(preview(2)); await tick();
  assert.equal(s.instance.preview.edit.quantity, 1);
});

test('book-only impact saves without reaffirmation; deletion enters via explicit requestDelete', async () => {
  const s = sheet({ previewDay: async (_id, _date, n) => preview(n, false, true) });
  s.instance.quantityText = '3'; await s.instance.save();
  assert.equal(s.instance.view, 'IMPACT');
  await s.instance.confirmImpact(); assert.equal(s.confirms[0][1], false);
  const del = sheet(); del.instance.requestDelete();
  assert.equal(del.instance.view, 'CONFIRM_DELETE');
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

test('the impact preview omits table headers, shows subtitle and keeps title and buttons outside the scroll body', () => {
  const sheet = readFileSync(new URL('../entry/src/main/ets/pages/today/SequenceSheet.ets', import.meta.url), 'utf8');
  const preview = readFileSync(new URL('../entry/src/main/ets/pages/record/ImpactPreview.ets', import.meta.url), 'utf8');
  assert.doesNotMatch(preview, /所改|只有这些日子确实是按新的顺序读的/);
  assert.match(preview, /export struct ImpactTitle/);
  assert.match(preview, /export struct ImpactPreview/);
  assert.match(preview, /accessibilityText\(row\.accessibility\)/);
  assert.match(preview, /accessibilityText\(item\.accessibility\)/);
  assert.match(sheet, /ImpactTitle\(\{ title: \(this\.renderedImpact as ImpactView\)\.title, subtitle: \(this\.renderedImpact as ImpactView\)\.subtitle \}\)/);
  assert.match(sheet, /ImpactPreview\(\{\s*impact: this\.renderedImpact as ImpactView,\s*dimmed: this\.view === 'STALE',\s*summaryBg: \$r\('app\.color\.surface'\)\s*\}\)/);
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
  s.instance.requestDelete(); await s.instance.remove();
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
    assert.equal(s.instance.failure, '没有读出是哪几天');
    s.services.days.dayView = async () => { reads++; return { tasks: [{ taskId: 't', sequence: { conflicts: [
      { date: D, confirmedStart: 1, projectedStart: 2 },
    ] } }] }; };
    await s.instance.retryConflict();
    assert.equal(reads, 2);
    assert.equal(s.instance.view, 'CONFLICT');
    assert.equal(s.instance.failure, null);
    assert.equal(s.instance.conflicts.length, 1);
    assert.equal(s.confirms.length, 0);
  }
});

test('deleting a full book shows later book-only impact and confirms without reaffirmation', async () => {
  const chosen = preview(0, false, true);
  const s = sheet({ previewDay: async () => chosen });
  s.instance.requestDelete();
  assert.equal(s.instance.view, 'CONFIRM_DELETE');
  await s.instance.remove();
  assert.equal(s.instance.view, 'IMPACT');
  assert.equal(s.confirms.length, 0);
  await s.instance.confirmImpact();
  assert.deepEqual(s.confirms, [[chosen, false]]);
});

test('three chapters and two recorded days: deleting the first preserves the later start but changes its book', async () => {
  const services = await openServices();
  const titles = ['序品', '方便品', '譬喻品'];
  const scriptureId = await services.scriptures.createScripture({ title: '经', segmentUnit: '品', chapterTitles: titles });
  const taskId = await services.tasks.createTask({
    definition: { kind: 'SEQUENTIAL', name: '经', unit: null, scriptureId, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: null, subtasks: [] }, newScripture: null,
  });
  for (const date of ['2026-11-01', '2026-11-02']) {
    await services.sequences.confirmEdit(await services.sequences.previewDay(taskId, date, 3), false);
  }
  const task = (await services.days.dayView('2026-11-01')).tasks.find(task => task.taskId === taskId);
  const writes = [];
  const flow = new SequenceSheetFlow({ task, date: '2026-11-01', today: '2026-11-05', titles,
    scriptureTitle: '经', session: 8 }, {
    previewDay: (...args) => services.sequences.previewDay(...args),
    confirmEdit: async (...args) => { writes.push(args); await services.sequences.confirmEdit(...args); },
    dayView: date => services.days.dayView(date), schedule: () => 1, cancel: () => {},
  }, () => {}, () => {}, () => {});
  flow.requestDelete(); await flow.remove();
  assert.equal(flow.state.view, 'IMPACT');
  const later = flow.state.snapshot.impact.changedDays.find(day => day.date === '2026-11-02');
  assert.equal(later.oldStart, later.newStart);
  assert.equal(later.oldBooksAfter, 2);
  assert.equal(later.newBooksAfter, 1);
  assert.equal(writes.length, 0);
  await flow.confirmImpact();
  assert.equal(writes[0][1], false);
  const saved = (await services.days.dayView('2026-11-02')).tasks.find(task => task.taskId === taskId);
  assert.equal(saved.sequence.totalBooks, 1);
});

test('closing during conflict detail retry drops late reads without writing or publishing', async () => {
  const pending = deferred();
  const s = sheet();
  s.instance.view = 'CONFLICT';
  s.services.days.dayView = () => pending.promise;
  const reading = s.instance.retryConflict();
  s.instance.close();
  const published = s.states.length;
  pending.reject(new Error('late read')); await reading;
  assert.equal(s.states.length, published);
  assert.equal(s.confirms.length, 0);
  assert.equal(s.instance.failure, null);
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
  assert.equal(retry.instance.failure, '没有保存成功，原记录没有改动');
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

test('a pending delete reads as deleting, not saving', async () => {
  const pending = deferred();
  const s = sheet({ previewDay: () => pending.promise });
  s.instance.requestDelete();
  assert.equal(s.states.at(-1).view, 'CONFIRM_DELETE');
  const removing = s.instance.remove();
  assert.equal(s.states.at(-1).busyText, '正在删除…');
  pending.resolve(preview(0)); await removing;
});
