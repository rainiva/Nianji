import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WIDGET_RECORD_METHOD, WIDGET_ROWS, WIDGET_UNDO_MAX_AGE_MS, WIDGET_UNDO_METHOD, canUndoCardRecord, cardRecordTask,
  widgetBindingPayload, widgetCard, widgetLaunch, widgetMediumKey, widgetParams, widgetProgressPercent,
  widgetRecordParams, widgetRecordRequest, widgetRowKey, widgetSmallKey, widgetUndoParams, widgetUndoRequest, withUndo
} from '../entry/src/main/ets/presentation/WidgetView.ts';
import { taskRow } from '../entry/src/main/ets/presentation/TodayView.ts';

const task = (id, changes = {}) => ({
  taskId: id, name: `日课${id}`, kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter: null, sequence: null, ...changes,
});
const recorded = (id, actual, changes = {}) =>
  task(id, { mode: 'DIRECT', actual, status: actual >= (changes.target ?? 3000) ? 'REACHED' : 'RECORDED', ...changes });
const view = (tasks, summary) => ({ date: '2026-11-22', tasks, freeDays: [], summary });

test('the card shows only two rows on the medium card', () => {
  assert.equal(WIDGET_ROWS, 2);
});

test('an unreadable database gives a card that only opens Nianji', () => {
  const card = widgetCard(null);
  assert.equal(card.unavailable, true);
  assert.equal(card.emptyText, '打开念迹');
  assert.deepEqual(card.rows, []);
  assert.equal(card.lotus, null);
});

test('a day without tasks invites the first one', () => {
  const card = widgetCard(view([], { recorded: 0, total: 0, reached: 0, targeted: 0 }));
  assert.equal(card.unavailable, false);
  assert.equal(card.empty, true);
  assert.equal(card.emptyText, '从一项日课开始');
  assert.equal(card.title, '今日日课');
  assert.equal(card.dateText, '11月22日');
  assert.equal(card.lotus, null);
  assert.deepEqual(card.rows, []);
});

test('a partly recorded day prioritizes actionable unrecorded tasks on the medium card', () => {
  const tasks = [recorded('a', 1800), task('b'), recorded('c', 3000), task('d'), task('e'), recorded('f', 5, { target: null, status: 'RECORDED' })];
  const card = widgetCard(view(tasks, { recorded: 3, total: 6, reached: 1, targeted: 5 }));
  assert.equal(card.empty, false);
  assert.equal(card.countText, '3/6');
  assert.deepEqual([card.recorded, card.total], [3, 6]);
  assert.equal(card.smallSummary, '已记录 · 达标 1/5');
  assert.equal(card.reachedSummary, '达标 1/5');
  assert.equal(card.mediumSummary, '3/6 · 达标 1/5');
  assert.equal(card.mediumStatus, '3/6 · 剩 3 项');
  assert.equal(card.lotus, 'PARTIAL');
  assert.equal(card.allReached, false);
  // 中卡智能递补：跳过已记录的 a/c/f，优先把前两项可一键记录的未记日课 b/d 推到台前
  assert.deepEqual(card.rows.map(row => row.taskId), ['b', 'd']);
  for (const row of card.rows) {
    const today = taskRow(tasks.find(item => item.taskId === row.taskId));
    assert.deepEqual([row.name, row.valueText, row.valueSuffix, row.tone, row.accessibilityText],
      [today.name, today.valueText, today.valueSuffix, today.valueTone, today.accessibilityText]);
    assert.equal(row.subtitle, '目标 3,000 声');
    assert.equal(row.recordLabel, '记 3,000 声');
  }
  assert.equal(card.overflowText, '另 4 项 · 1 项未记录');
  assert.equal(card.accessibilityText, '今日日课，已记录 3 项，共 6 项，达标 1 项，共 5 项，11月22日');
});

test('medium card queue falls through from one-tap unrecorded to other unrecorded, then partial, and empties when all settled', () => {
  const seq = task('s', {
    kind: 'SEQUENTIAL', target: 2, unit: '品',
    sequence: { totalBooks: 0, progressChapters: 0, chapterCount: 28, nextChapter: 1, nextChapterTitle: '序品', conflicts: [], day: null, baselineBooks: 0 },
  });
  const noGoal = task('n', { target: null });
  const partial = recorded('p', 1200, { target: 3000 });
  const done = recorded('r', 3000, { target: 3000 });

  // 第一梯队 1 项（可一键记）+ 第二梯队（顺序未记）补齐两张卡
  const oneTapPlusSeq = widgetCard(view([done, seq, task('t', { unit: '遍', target: 21 }), noGoal], { recorded: 1, total: 4, reached: 1, targeted: 3 }));
  assert.deepEqual(oneTapPlusSeq.rows.map(r => [r.taskId, r.subtitle, r.recordLabel, r.actionLabel]), [
    ['t', '目标 21 遍', '记 21 遍', '记 21 遍'],
    ['s', '续读 第1品 序品', null, '记录品数'],
  ]);

  // 无一键记时：未记无目标 + 部分记录未达标
  const fallback = widgetCard(view([done, partial, noGoal], { recorded: 2, total: 3, reached: 1, targeted: 2 }));
  assert.deepEqual(fallback.rows.map(r => [r.taskId, r.subtitle, r.recordLabel, r.actionLabel]), [
    ['n', '未记录', null, '记录'],
    ['p', '已记 1,200 / 3,000 声', null, '继续记录'],
  ]);

  // 仅剩 1 项待办时只产出 1 行（右卡自然展示今日进度）
  const onlyOne = widgetCard(view([done, partial], { recorded: 2, total: 2, reached: 1, targeted: 2 }));
  assert.deepEqual(onlyOne.rows.map(r => r.taskId), ['p']);
  assert.equal(onlyOne.mediumStatus, '2/2 · 达标 1/2');

  // 全部达标/已记完时 rows 为空，中卡自动切换为圆满进度态
  const settled = widgetCard(view([done, recorded('f', 5, { target: null, status: 'RECORDED' })], { recorded: 2, total: 2, reached: 1, targeted: 1 }));
  assert.deepEqual(settled.rows, []);
  assert.equal(settled.overflowText, null);
  assert.equal(settled.mediumStatus, '2/2 · 全部达标');
});

test('when every targeted task is reached the lotus turns gold and the small card says so', () => {
  const tasks = [recorded('a', 3000), recorded('b', 3000)];
  const card = widgetCard(view(tasks, { recorded: 2, total: 2, reached: 2, targeted: 2 }));
  assert.equal(card.lotus, 'FULL');
  assert.equal(card.allReached, true);
  assert.equal(card.smallSummary, '全部达标');
  assert.equal(card.mediumSummary, '2/2 · 达标 2/2');
  assert.equal(card.overflowText, null);
  assert.equal(card.accessibilityText, '今日日课，全部达标，11月22日');
});

test('a day with no targets leaves out the reached count', () => {
  const tasks = [recorded('a', 5, { target: null, status: 'RECORDED' }), task('b', { target: null })];
  const card = widgetCard(view(tasks, { recorded: 1, total: 2, reached: 0, targeted: 0 }));
  assert.equal(card.smallSummary, '已记录');
  assert.equal(card.reachedSummary, null);
  assert.equal(card.mediumSummary, '1/2');
  assert.equal(card.accessibilityText, '今日日课，已记录 1 项，共 2 项，11月22日');
});

test('hidden rows are summarised, mentioning unrecorded ones only when there are some', () => {
  const allRecorded = [recorded('a', 1), recorded('b', 1), recorded('c', 1)];
  assert.equal(widgetCard(view(allRecorded, { recorded: 3, total: 3, reached: 0, targeted: 3 })).overflowText, '另 1 项');
  const twoOnly = [task('a'), task('b')];
  assert.equal(widgetCard(view(twoOnly, { recorded: 0, total: 2, reached: 0, targeted: 2 })).overflowText, null);
});

test('free-chapter records never reach the card', () => {
  const day = view([task('a')], { recorded: 0, total: 1, reached: 0, targeted: 1 });
  day.freeDays = [{ scriptureId: 's', title: '金刚经', segmentUnit: '分', version: { id: 'f', revision: 1 }, items: [], instances: 3 }];
  assert.deepEqual(widgetCard(day).rows.map(row => row.taskId), ['a']);
  assert.equal(widgetCard(day).countText, '0/1');
});

test('a card tap carries its target as the JSON string the system hands to EntryAbility', () => {
  assert.deepEqual(widgetLaunch(JSON.stringify(widgetParams('t1'))), { taskId: 't1' });
  assert.deepEqual(widgetLaunch(JSON.stringify(widgetParams(null))), { taskId: null });
  for (const bad of [undefined, '', 'not json', '[]', '{}', JSON.stringify({ nianji: 'stats' }), JSON.stringify({ nianji: 'today', task: 3 })]) {
    assert.equal(widgetLaunch(bad), null, String(bad));
  }
});

test('app and card read the same card through the today query, and a just-committed record shows at once', async () => {
  const { openServices } = await import('./support/fixture.mjs');
  const { loadWidget } = await import('../entry/src/main/ets/presentation/WidgetView.ts');
  const services = await openServices();
  const chant = await services.tasks.createTask({
    definition: { kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 3000, subtasks: [] }, newScripture: null });
  const now = { year: 2026, month: 11, day: 5, hour: 22, minute: 15 };
  const before = await loadWidget(services.db, now);
  assert.deepEqual([before.card.rows[0].valueText, before.card.countText], ['未记录', '0/1']);
  assert.equal(before.refreshMinutes, 285 + 1, 'refresh one minute after the 3 a.m. day start');
  await services.records.setDailyQuantity({ taskId: chant, date: '2026-11-05', expected: null }, 1800);
  const after = await loadWidget(services.db, now);
  assert.deepEqual([after.card.rows[0].valueText, after.card.rows[0].valueSuffix, after.card.countText], ['1,800', '/ 3,000 声', '1/1']);
  const early = await loadWidget(services.db, { year: 2026, month: 11, day: 6, hour: 2, minute: 58 });
  assert.equal(early.card.dateText, '11月5日', 'before the day start the card still shows the previous practice day');
  assert.equal(early.refreshMinutes, 5, 'never asks the system for less than five minutes');
});

test('only rows the today page records by goal get a record button on the card, with the same label', () => {
  const tasks = [task('a'), recorded('b', 10), task('c', { target: null })];
  const card = widgetCard(view(tasks, { recorded: 1, total: 3, reached: 0, targeted: 2 }));
  // 智能递补：先放未记录可一键记的 a，再放未记录无目标的 c，跳过已记录的 b
  assert.deepEqual(card.rows.map(row => row.taskId), ['a', 'c']);
  assert.deepEqual(card.rows.map(row => row.recordLabel), [taskRow(tasks[0]).primaryLabel, null]);
  assert.equal(card.rows[0].recordLabel, '记 3,000 声');
  assert.equal(card.date, '2026-11-22');
  assert.equal(card.undo, null);
  assert.equal(widgetCard(null).date, '');
});

const quick = (taskId, date = '2026-11-22') => ({ taskId, date, version: { id: 'r1', revision: 1 }, name: '大悲咒', amountText: '21 遍' });

test('a recorded row shows undo only on the card of the same day', () => {
  const card = widgetCard(view([recorded('a', 3000)], { recorded: 1, total: 1, reached: 1, targeted: 1 }));
  assert.deepEqual(withUndo(card, quick('a')).undo, { taskId: 'a', name: '大悲咒', amountText: '21 遍' });
  assert.deepEqual({ ...withUndo(card, quick('a')), undo: null }, card);
  assert.equal(withUndo(card, quick('a', '2026-11-21')).undo, null);
  assert.equal(withUndo(withUndo(card, quick('a')), null).undo, null);
});

test('record and undo taps carry the shown day and never pass for each other or for a launch', () => {
  const record = widgetRecordParams('a', '2026-11-22');
  const undo = widgetUndoParams('a', '2026-11-22');
  assert.equal(record.method, WIDGET_RECORD_METHOD);
  assert.equal(undo.method, WIDGET_UNDO_METHOD);
  assert.notEqual(WIDGET_RECORD_METHOD, WIDGET_UNDO_METHOD);
  for (const [params, read] of [[record, widgetRecordRequest], [undo, widgetUndoRequest]]) {
    assert.deepEqual(read(JSON.stringify(params)), { taskId: 'a', date: '2026-11-22' });
    assert.deepEqual(read(JSON.stringify({ params })), { taskId: 'a', date: '2026-11-22' });
    assert.deepEqual(read(JSON.stringify({ params: JSON.stringify(params) })), { taskId: 'a', date: '2026-11-22' });
  }
  for (const bad of [undefined, '', 'x', '[]', JSON.stringify(widgetParams('a')), JSON.stringify({ nianji: 'record', task: 'a' }), JSON.stringify(undo)]) {
    assert.equal(widgetRecordRequest(bad), null, String(bad));
  }
  for (const bad of [undefined, '', 'x', JSON.stringify(widgetParams('a')), JSON.stringify({ nianji: 'undo', task: 'a' }), JSON.stringify(record)]) {
    assert.equal(widgetUndoRequest(bad), null, String(bad));
  }
  assert.equal(widgetLaunch(JSON.stringify(record)), null);
  assert.equal(widgetLaunch(JSON.stringify(undo)), null);
});

test('a card undo deletes only the record just made there, within the undo window', () => {
  const pending = { undo: quick('a'), recordedAtMs: 1000 };
  const request = { taskId: 'a', date: '2026-11-22' };
  assert.equal(canUndoCardRecord(pending, request, 1000), true);
  assert.equal(canUndoCardRecord(pending, request, 1000 + WIDGET_UNDO_MAX_AGE_MS), true);
  assert.equal(WIDGET_UNDO_MAX_AGE_MS, 10000);
  assert.equal(canUndoCardRecord(null, request, 1000), false);
  assert.equal(canUndoCardRecord(pending, { ...request, taskId: 'b' }, 1000), false);
  assert.equal(canUndoCardRecord(pending, { ...request, date: '2026-11-21' }, 1000), false);
  assert.equal(canUndoCardRecord(pending, request, 1001 + WIDGET_UNDO_MAX_AGE_MS), false);
  assert.equal(canUndoCardRecord(pending, request, 999), false);
});

test('the small card redraws when undo state, next task, count or reached summary changes', () => {
  const card = widgetCard(view([recorded('a', 3000), task('b')], { recorded: 1, total: 2, reached: 1, targeted: 2 }));
  const key = widgetSmallKey(card, '', '');
  assert.notEqual(widgetSmallKey(card, 'a', '大悲咒'), key);
  assert.notEqual(widgetSmallKey(card, 'a', '大悲咒'), widgetSmallKey(card, 'b', '普门品'));
  assert.notEqual(widgetSmallKey({ ...card, countText: '2/2' }, '', ''), key);
  assert.notEqual(widgetSmallKey({ ...card, reachedSummary: '达标 2/2' }, '', ''), key);
  assert.notEqual(widgetSmallKey({ ...card, remainingText: '还有 1 项未记录' }, '', ''), key);
  assert.notEqual(widgetSmallKey({ ...card, next: null }, '', ''), key);
  assert.equal(widgetSmallKey({ ...card }, '', ''), key);
});

test('widgetProgressPercent clamps ratios to 0..100 for small and medium progress tracks', () => {
  assert.equal(widgetProgressPercent(0, 0), 0);
  assert.equal(widgetProgressPercent(0, 5), 0);
  assert.equal(widgetProgressPercent(7, 11), 64);
  assert.equal(widgetProgressPercent(11, 11), 100);
  assert.equal(widgetProgressPercent(15, 11), 100);
  assert.equal(widgetProgressPercent(-1, 5), 0);
});

test('widget binding pushes flat non-null undo strings and small card never blocks the next task', () => {
  const card = widgetCard(view([recorded('a', 3000), task('b')], { recorded: 1, total: 2, reached: 1, targeted: 2 }));
  const active = widgetBindingPayload(withUndo(card, quick('a')), 1);
  assert.equal(active.undoTaskId, 'a');
  assert.equal(active.undoName, '大悲咒');
  assert.equal(active.undoAmount, '21 遍');
  assert.equal(active.undoSeq, 1);

  const cleared = widgetBindingPayload(card, 2);
  assert.equal(cleared.undoTaskId, '');
  assert.equal(cleared.undoName, '');
  assert.equal(cleared.undoAmount, '');
  assert.equal(cleared.undoSeq, 2);

  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('entry/src/main/ets/infrastructure/WidgetCards.ets'), /widgetBindingPayload\(/);
  for (const file of ['entry/src/main/ets/widget/pages/TodaySmallCard.ets', 'entry/src/main/ets/widget/pages/TodayMediumCard.ets']) {
    const src = read(file);
    assert.match(src, /@LocalStorageProp\('undoTaskId'\)/);
    assert.doesNotMatch(src, /this\.card\.undo\b/);
  }
  const small = read('entry/src/main/ets/widget/pages/TodaySmallCard.ets');
  assert.match(small, /@LocalStorageProp\('undoName'\)/);
  assert.match(small, /widgetProgressPercent\(/);
  assert.match(small, /this\.card\.reachedSummary/);
  assert.match(small, /markSize: 26/);
  assert.doesNotMatch(small, /undoTask\(/);
  const medium = read('entry/src/main/ets/widget/pages/TodayMediumCard.ets');
  assert.match(medium, /@LocalStorageProp\('undoName'\)/);
  assert.match(medium, /widgetMediumKey\(/);
  assert.match(medium, /widgetProgressPercent\(/);
  assert.match(medium, /\.height\('74%'\)/);
  assert.match(medium, /\.backgroundColor\(\$r\('app\.color\.hairline'\)\)/);
  assert.doesNotMatch(medium, /app\.color\.surface/);
  assert.doesNotMatch(medium, /OVERFLOW_HEIGHT/);

  const strings = read('entry/src/main/resources/base/element/string.json');
  assert.doesNotMatch(strings, /点两下|前两项|列表/);
  assert.match(strings, /一点按目标记下/);
  assert.match(strings, /自动递补两项待办/);
});

test('the medium card redraws when undo state, visible slots or progress summary change', () => {
  const card = widgetCard(view([task('a'), task('b')], { recorded: 0, total: 2, reached: 0, targeted: 2 }));
  const key = widgetMediumKey(card, '', '');
  assert.notEqual(widgetMediumKey(card, 'a', '日课a'), key);
  assert.notEqual(widgetMediumKey(card, 'a', '日课a'), widgetMediumKey(card, 'b', '日课b'));
  assert.notEqual(widgetMediumKey({ ...card, mediumStatus: '1/2 · 剩 1 项' }, '', ''), key);
  assert.equal(widgetMediumKey({ ...card }, '', ''), key);
});

test('the small card offers the first task the today page records by goal with a compact target subtitle, then what is left', () => {
  const tasks = [recorded('a', 10), task('b', { kind: 'SEQUENTIAL', target: 2, unit: '品', sequence: { totalBooks: 0, progressChapters: 0, chapterCount: 3, nextChapter: 1, nextChapterTitle: '甲', conflicts: [], day: null, baselineBooks: 0 } }), task('c', { unit: '遍', target: 21 })];
  const card = widgetCard(view(tasks, { recorded: 1, total: 3, reached: 0, targeted: 3 }));
  assert.equal(card.next.taskId, 'c');
  assert.equal(card.next.recordLabel, '记 21 遍');
  assert.equal(card.nextNote, '目标 21 遍');
  assert.equal(card.remainingText, null);
  const onlySequential = widgetCard(view(tasks.slice(0, 2), { recorded: 1, total: 2, reached: 0, targeted: 2 }));
  assert.equal(onlySequential.next, null);
  assert.equal(onlySequential.remainingText, '还有 1 项未记录');
  const done = widgetCard(view([recorded('a', 3000)], { recorded: 1, total: 1, reached: 1, targeted: 1 }));
  assert.deepEqual([done.next, done.remainingText], [null, null]);
});

test('widgetRowKey changes when name, value, suffix, record label or undo state changes', () => {
  const base = {
    taskId: 't1', name: '念佛', valueText: '未记录', valueSuffix: '/ 3,000 声',
    tone: 'MUTED', accessibilityText: '念佛', recordLabel: '记 3,000 声',
  };
  const key = widgetRowKey(base, null);
  assert.notEqual(widgetRowKey({ ...base, name: '早课念佛' }, null), key);
  assert.notEqual(widgetRowKey({ ...base, valueText: '3,000' }, null), key);
  assert.notEqual(widgetRowKey({ ...base, valueSuffix: '/ 5,000 声' }, null), key);
  assert.notEqual(widgetRowKey({ ...base, recordLabel: null }, null), key);
  assert.notEqual(widgetRowKey(base, 't1'), key);
  assert.equal(widgetRowKey(base, 'other'), key);
});

test('cardRecordTask accepts only today unrecorded targeted tasks and rejects all other cases', () => {
  const targetTask = task('a');
  const recordedTask = recorded('b', 3000);
  const noTarget = task('c', { target: null });
  const sequential = task('d', {
    kind: 'SEQUENTIAL', target: 2, unit: '品',
    sequence: { totalBooks: 0, progressChapters: 0, chapterCount: 3, nextChapter: 1, nextChapterTitle: '甲', conflicts: [], day: null, baselineBooks: 0 },
  });
  const archivedTask = task('e', { archived: true });
  const todayView = view([targetTask, recordedTask, noTarget, sequential, archivedTask], { recorded: 1, total: 5, reached: 1, targeted: 4 });
  assert.strictEqual(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'a'), targetTask);
  assert.equal(cardRecordTask('2026-11-23', '2026-11-22', todayView, 'a'), null, 'different date');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', null, 'a'), null, 'missing view');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'missing'), null, 'not found or archived out of view');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'b'), null, 'already recorded');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'c'), null, 'no target');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'd'), null, 'sequential');
  assert.equal(cardRecordTask('2026-11-22', '2026-11-22', todayView, 'e'), null, 'archived');
});

test('form_config.json specifies a valid refresh strategy for every updateEnabled card', () => {
  const config = JSON.parse(readFileSync(new URL('../entry/src/main/resources/base/profile/form_config.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(config.forms) && config.forms.length > 0);
  for (const form of config.forms) {
    assert.equal(typeof form.updateEnabled, 'boolean', `${form.name}: updateEnabled must be explicit`);
    if (!form.updateEnabled) continue;
    const hasDuration = Number.isInteger(form.updateDuration) && form.updateDuration > 0;
    const hasScheduled = typeof form.scheduledUpdateTime === 'string'
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(form.scheduledUpdateTime)
      && form.scheduledUpdateTime !== '00:00';
    assert.ok(hasDuration !== hasScheduled,
      `${form.name}: updateEnabled cards must choose exactly one of updateDuration (>0) or scheduledUpdateTime (HH:MM)`);
  }
});

test('widgetCard filters out off-plan/paused tasks and cardRecordTask refuses off-plan quick record', () => {
  const planned = {
    taskId: 'p1', name: '计划功课', kind: 'COUNT', unit: '遍', archived: false,
    planned: true, offPlanReason: null, schedule: { kind: 'EVERY_DAY' }, pause: null,
    target: 21, subtasks: [], mode: null, actual: null, status: 'NOT_RECORDED',
    version: null, scriptureId: null, fixedChapter: null, sequence: null,
  };
  const paused = {
    ...planned, taskId: 'o1', name: '已暂停功课', planned: false, offPlanReason: 'PAUSED',
  };
  const view = {
    date: '2026-11-05',
    tasks: [paused, planned],
    freeDays: [],
    summary: { recorded: 0, total: 1, reached: 0, targeted: 1 },
  };
  const card = widgetCard(view);
  assert.deepEqual(card.rows.map(r => r.taskId), ['p1']);
  assert.equal(card.next?.taskId, 'p1');
  assert.equal(cardRecordTask('2026-11-05', '2026-11-05', view, 'o1'), null);
  assert.equal(cardRecordTask('2026-11-05', '2026-11-05', view, 'p1')?.taskId, 'p1');

  const allOff = widgetCard({
    date: '2026-11-05', tasks: [paused], freeDays: [],
    summary: { recorded: 0, total: 0, reached: 0, targeted: 0 },
  });
  assert.equal(allOff.empty, true);
  assert.equal(allOff.emptyText, '今日无计划日课');
  assert.equal(allOff.allReached, false);
});
