import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUICK_UNDO_ACCESSIBLE_MS, QUICK_UNDO_MS, circleParts, quickUndoOf, quickUndoText, taskRow, targetRecord,
  todayHeader, todayLunarText
} from '../entry/src/main/ets/presentation/TodayView.ts';
import * as todayView from '../entry/src/main/ets/presentation/TodayView.ts';
import { dailyCircles } from '../entry/src/main/ets/domain/CountCircles.ts';

const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter: null, sequence: null, ...changes,
});
const parts = (morning, evening, targets = [21, 28]) => [
  { key: 'a', name: '早课', target: targets[0], actual: morning },
  { key: 'b', name: '晚课', target: targets[1], actual: evening },
];
const dabei = (changes = {}) => task({ name: '大悲咒', unit: '遍', target: 49, subtasks: parts(null, null), ...changes });
const view = (summary, tasks = [task()]) => ({ date: '2026-11-06', tasks, freeDays: [], summary });
const at = (day, hour, minute) => ({ year: 2026, month: 11, day, hour, minute });
const fills = (count, filled) => Array.from({ length: count }, (_, i) => Math.max(0, Math.min(1, Math.round((filled - i) * 100) / 100)));
const bold = text => ({ text, strong: true });
const gold = text => ({ text, strong: true, gold: true });
const plain = text => ({ text, strong: false });

test('any date shares the today header overview, including empty, untargeted and all-reached days', () => {
  assert.equal(typeof todayView.daySummary, 'function');
  for (const day of [
    view({ recorded: 4, total: 6, reached: 1, targeted: 5 }),
    view({ recorded: 2, total: 3, reached: 2, targeted: 2 }),
    view({ recorded: 1, total: 1, reached: 0, targeted: 0 }),
    view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, []),
  ]) {
    const header = todayHeader(day, at(6, 21, 36));
    assert.deepEqual(todayView.daySummary(day), {
      line: header.summaryLine, parts: header.summaryParts, segments: header.summarySegments, allReached: header.allReached,
    });
  }
});

test('overview drops double denominators, highlights reached counts in gold and shows 全部达标 when all goals are met', () => {
  for (const [summary, tasks, expected, allReached] of [
    [{ recorded: 10, total: 12, reached: 9, targeted: 12 }, [task()],
      [[plain('已记 '), bold('10 / 12'), plain(' ·')], [plain('达标 '), gold('9')]], false],
    [{ recorded: 2, total: 3, reached: 2, targeted: 2 }, [task()],
      [[plain('已记 '), bold('2 / 3'), plain(' ·')], [gold('全部达标')]], true],
    [{ recorded: 1, total: 2, reached: 0, targeted: 1 }, [task()],
      [[plain('已记 '), bold('1 / 2'), plain(' ·')], [plain('达标 '), bold('0')]], false],
    [{ recorded: 1, total: 1, reached: 0, targeted: 0 }, [task()], [[plain('已记 '), bold('1 / 1')]], false],
    [{ recorded: 0, total: 0, reached: 0, targeted: 0 }, [], [], false],
  ]) {
    const day = view(summary, tasks);
    const result = todayView.daySummary(day);
    assert.deepEqual(result.segments, expected);
    assert.equal(result.allReached, allReached);
    assert.equal(result.segments.map(segment => segment.map(part => part.text).join('')).join(' '), result.line ?? '');
    assert.equal(result.parts.map(part => part.text).join(''), result.line ?? '');
    assert.deepEqual(todayHeader(day, at(6, 21, 36)).summarySegments, expected);
  }
});

test('unsegmented circles group after five only when there are six or more', () => {
  assert.equal(typeof todayView.circleGroupBefore, 'function');
  const { circleGroupBefore } = todayView;
  for (const count of [5, 6, 10]) {
    const segments = [{ startIndex: 0, fills: fills(count, 0) }];
    assert.deepEqual(Array.from({ length: count }, (_, i) => circleGroupBefore(segments, i)),
      Array.from({ length: count }, (_, i) => count >= 6 && i === 5));
  }
  const segmented = [{ startIndex: 0, fills: fills(3, 0) }, { startIndex: 3, fills: fills(4, 0) }];
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => circleGroupBefore(segmented, i)), Array(7).fill(false));
});

test('the header promotes the date as the main title, shows the single-denominator summary and the lotus state', () => {
  assert.deepEqual(todayHeader(view({ recorded: 4, total: 6, reached: 1, targeted: 5 }), at(6, 21, 36)), {
    title: '11月6日', weekLabel: '周五', beforeCutoff: false, dateText: '11月6日 周五', hint: null,
    summaryLine: '已记 4 / 6 · 达标 1',
    summaryParts: [plain('已记 '), bold('4 / 6'), plain(' · 达标 '), gold('1')],
    summarySegments: [[plain('已记 '), bold('4 / 6'), plain(' ·')], [plain('达标 '), gold('1')]],
    allReached: false,
    allOffPlan: false,
    progressRatio: 4 / 6,
    lotus: 'PARTIAL', lotusLabel: '今天已有记录',
  });
  assert.equal(todayHeader(view({ recorded: 0, total: 2, reached: 0, targeted: 1 }), at(6, 10, 5)).lotus, 'EMPTY');
  assert.equal(todayHeader(view({ recorded: 0, total: 2, reached: 0, targeted: 1 }), at(6, 10, 5)).progressRatio, 0);
  const full = todayHeader(view({ recorded: 2, total: 3, reached: 2, targeted: 2 }), at(6, 10, 5));
  assert.deepEqual([full.lotus, full.lotusLabel, full.allReached, full.summaryLine, full.progressRatio],
    ['FULL', '今天有目标的日课全部达标', true, '已记 2 / 3 · 全部达标', 2 / 3]);
  const untargeted = todayHeader(view({ recorded: 1, total: 1, reached: 0, targeted: 0 }), at(6, 10, 5));
  assert.deepEqual([untargeted.summaryLine, untargeted.summaryParts, untargeted.lotus, untargeted.progressRatio],
    ['已记 1 / 1', [plain('已记 '), bold('1 / 1')], 'PARTIAL', 1]);
  const empty = todayHeader(view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, []), at(6, 10, 5));
  assert.deepEqual([empty.summaryLine, empty.summaryParts, empty.lotus, empty.lotusLabel, empty.allOffPlan, empty.progressRatio],
    [null, [], null, null, false, 0]);
  const allOffPlan = todayHeader(view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, [task({ planned: false, offPlanReason: 'PAUSED' })]), at(6, 10, 5));
  assert.deepEqual([allOffPlan.summaryLine, allOffPlan.lotus, allOffPlan.allReached, allOffPlan.allOffPlan],
    [null, 'EMPTY', false, true]);
});

test('before the day start the header shows yesterday as title with 日界前 and the time hint', () => {
  const h1 = todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 1, 20));
  assert.deepEqual([h1.title, h1.weekLabel, h1.beforeCutoff, h1.hint],
    ['11月6日', '周五 · 日界前', true, '凌晨 1:20 · 仍记为 11月6日']);
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 0, 5)).hint, '凌晨 0:05 · 仍记为 11月6日');
});

test('today lunar text joins lunar date and observance marks cleanly', () => {
  assert.equal(todayLunarText({ segments: [], line: '', lunar: '十月十五', marks: '十斋日', spoken: '' }), '十月十五 · 十斋日');
  assert.equal(todayLunarText({ segments: [], line: '', lunar: '十月十四', marks: null, spoken: '' }), '十月十四');
});

test('an unrecorded row with a goal offers recording the goal', () => {
  assert.deepEqual(taskRow(task()), {
    taskId: 't1', cardKind: 'COUNT', name: '念佛', nameNote: null,
    sequenceProgressText: null, sequenceProgressRatio: 0, sequenceFinishedTag: null, fixedSource: null,
    valueText: '未记录', valueSuffix: null, valueTone: 'MUTED',
    circles: { segments: [{ startIndex: 0, fills: fills(10, 0) }], overflowText: null },
    circleCount: 10, inlineCircles: false, tallCard: false,
    note: '每圈 300 声', circleNote: '每圈 300 声', subtaskNote: null, scaleNote: '每圈 300 声',
    primaryLabel: '记 3,000 声', primaryAction: 'RECORD_TARGET',
    accessibilityText: '念佛，进度 0 圈，共 10 圈，未记录，目标 3,000 声',
    recorded: false, reached: false,
  });
});

test('a row is recorded once it has an amount, reached or not, and only then loses its button', () => {
  const rows = [
    task(),
    task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED' }),
    task({ mode: 'DIRECT', actual: 3000, status: 'REACHED' }),
    task({ target: null, mode: 'DIRECT', actual: 108, status: 'RECORDED' }),
    dabei({ mode: 'SUBTASK', actual: 21, status: 'RECORDED', subtasks: parts(21, null) }),
  ].map(taskRow);
  assert.deepEqual(rows.map(row => row.recorded), [false, true, true, true, true]);
  assert.deepEqual(rows.map(row => row.reached), [false, false, true, false, false]);
  for (const row of rows) assert.equal(row.recorded, row.primaryLabel === null);
});

test('a recorded row has no button and reads its progress as one sentence', () => {
  const row = taskRow(task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED', version: { id: 'r', revision: 1 } }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: fills(10, 6) }]);
  assert.deepEqual([row.valueText, row.valueSuffix, row.valueTone], ['1,800', '/ 3,000 声', 'NORMAL']);
  assert.deepEqual([row.primaryLabel, row.primaryAction], [null, null]);
  assert.equal(row.accessibilityText, '念佛，进度 6 圈，共 10 圈，1,800 声，目标 3,000 声');
  const half = taskRow(task({ target: 500, mode: 'DIRECT', actual: 320, status: 'RECORDED' }));
  assert.equal(half.accessibilityText, '念佛，进度 6 圈半，共 10 圈，320 声，目标 500 声');
  const small = taskRow(task({ target: 500, mode: 'DIRECT', actual: 10, status: 'RECORDED' }));
  assert.equal(small.accessibilityText, '念佛，进度不到 1 圈，共 10 圈，10 声，目标 500 声');
});

test('reaching the goal turns only the reached tag gold, not the circles or the amount', () => {
  const row = taskRow(task({ name: '往生咒', unit: '遍', target: 108, mode: 'DIRECT', actual: 108, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(9, 9) }], overflowText: null });
  assert.deepEqual([row.valueText, row.valueSuffix, row.valueTone, row.note], ['108 遍', '· 已达标', 'GOLD', '每圈 12 遍']);
  assert.equal(row.accessibilityText, '往生咒，进度 9 圈，共 9 圈，108 遍，已达标');
});

test('going over the goal marks the excess without adding circles', () => {
  const row = taskRow(task({ mode: 'DIRECT', actual: 3400, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(10, 10) }], overflowText: '+400 声' });
  assert.deepEqual([row.valueText, row.valueSuffix, row.note], ['3,400 声', '· 已达标', '每圈 300 声']);
  assert.equal(row.accessibilityText, '念佛，进度 10 圈，共 10 圈，3,400 声，目标 3,000 声，超 400 声');
});

test('overflow tail includes the unit while speech keeps the excess wording', () => {
  const row = taskRow(task({ target: 500, mode: 'DIRECT', actual: 700, status: 'REACHED' }));
  assert.equal(row.circles.overflowText, '+200 声');
  assert.equal(row.note, '每圈 50 声');
  assert.deepEqual([row.valueText, row.valueTone], ['700 声', 'GOLD']);
  assert.equal(row.accessibilityText, '念佛，进度 10 圈，共 10 圈，700 声，目标 500 声，超 200 声');
});

test('a goal that does not divide evenly names the last circle', () => {
  const row = taskRow(task({ name: '准提咒', unit: '遍', target: 13, mode: 'DIRECT', actual: 7, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 0.5, 0, 0, 0] }]);
  assert.equal(row.note, '每圈 2 遍 · 末圈 1 遍');
  assert.equal(row.accessibilityText, '准提咒，进度 3 圈半，共 7 圈，7 遍，目标 13 遍');
  assert.deepEqual(circleParts(dailyCircles(13, null), '遍'), ['每圈 2 遍', '末圈 1 遍']);
  assert.deepEqual(circleParts(dailyCircles(49, null), '遍'), ['每圈 7 遍']);
});

test('a row without a goal draws no circles and omits the untargeted label visually while keeping spoken context', () => {
  const recorded = taskRow(task({ name: '拜佛', unit: '拜', target: null, mode: 'DIRECT', actual: 108, status: 'RECORDED' }));
  assert.deepEqual([recorded.valueText, recorded.valueSuffix, recorded.circles, recorded.note, recorded.primaryLabel],
    ['108', '拜', null, null, null]);
  assert.equal(recorded.accessibilityText, '拜佛，108 拜，未设目标');
  const fresh = taskRow(task({ name: '拜佛', unit: '拜', target: null }));
  assert.deepEqual([fresh.valueTone, fresh.note, fresh.primaryLabel, fresh.primaryAction, fresh.accessibilityText],
    ['MUTED', null, '记录', 'OPEN_PANEL', '拜佛，未记录，未设目标']);
});

test('subtask circles are split by each part\'s goal and the note lists the parts', () => {
  const row = taskRow(dabei({ subtasks: parts(21, null), mode: 'SUBTASK', actual: 21, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1] }, { startIndex: 3, fills: [0, 0, 0, 0] }]);
  assert.deepEqual([row.valueText, row.valueSuffix], ['21', '/ 49 遍']);
  assert.equal(row.note, '早课 21 · 晚课 未填 · 每圈 7 遍');
  assert.equal(row.circleNote, '早课 21 · 晚课 未填 · 每圈 7 遍');
  assert.deepEqual([row.subtaskNote, row.scaleNote], ['早课 21 · 晚课 未填', '每圈 7 遍']);
  assert.equal(row.accessibilityText, '大悲咒，进度 3 圈，共 7 圈，21 遍，目标 49 遍');
  const direct = taskRow(dabei({ mode: 'DIRECT', actual: 35, status: 'RECORDED' }));
  assert.deepEqual([direct.circles.segments.length, direct.note, direct.subtaskNote, direct.scaleNote],
    [1, '直接填总量 · 每圈 7 遍', '直接填总量', '每圈 7 遍']);
  const fresh = taskRow(dabei());
  assert.deepEqual([fresh.note, fresh.subtaskNote, fresh.scaleNote, fresh.primaryLabel],
    ['每圈 7 遍', null, '每圈 7 遍', '记 49 遍']);
});

test('recording only the morning part fills the morning segment and leaves the evening one empty (AC-37)', () => {
  const row = taskRow(task({ target: 500, subtasks: parts(200, null, [200, 300]), mode: 'SUBTASK', actual: 200, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 1] }, { startIndex: 4, fills: [0, 0, 0, 0, 0, 0] }]);
  assert.equal(row.note, '早课 200 · 晚课 未填 · 每圈 50 声');
  const saved = taskRow(task({ target: 500, subtasks: parts(200, 0, [200, 300]), mode: 'SUBTASK', actual: 200, status: 'RECORDED' }));
  assert.equal(saved.note, '早课 200 · 晚课 未填 · 每圈 50 声', 'a part saved as zero reads as not filled');
});

test('split circles that cannot divide evenly do not name a last circle', () => {
  const row = taskRow(task({ unit: '遍', target: 14, subtasks: parts(7, null, [7, 7]), mode: 'SUBTASK', actual: 7, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 1] }, { startIndex: 4, fills: [0, 0, 0, 0] }]);
  assert.equal(row.note, '早课 7 · 晚课 未填 · 每圈 2 遍');
});

test('large goals group the numbers', () => {
  const row = taskRow(task({ target: 30000 }));
  assert.deepEqual([row.note, row.primaryLabel], ['每圈 3,000 声', '记 30,000 声']);
});

const sequenceState = (changes = {}) => ({
  chapterCount: 28, baselineBooks: 0, totalBooks: 5, progressChapters: 7, nextChapter: 8,
  nextChapterTitle: '五百弟子受记品', conflicts: [], day: null, ...changes,
});
const reading = (changes = {}) => task({
  name: '法华经', kind: 'SEQUENTIAL', unit: '品', target: 2, scriptureId: 's1', sequence: sequenceState(), ...changes,
});

test('sequential next-chapter notes do not repeat default chapter titles and recorded rows omit next-chapter prompts', () => {
  assert.equal(taskRow(reading({ sequence: sequenceState({ nextChapter: 1, nextChapterTitle: '第1品' }) })).note,
    '续读 第1品');
  const recorded = taskRow(reading({ unit: '卷', actual: 1, mode: 'SEQUENTIAL', sequence: sequenceState({
    nextChapter: 2, nextChapterTitle: '第2卷',
    day: { quantity: 1, startChapter: 1, booksCompletedOnDay: 0 },
  }) }));
  assert.deepEqual([recorded.note, recorded.sequenceFinishedTag], ['第1卷', null]);
});

test('a sequential row is a tall card with compact bottom track coordinates and opens the panel', () => {
  const row = taskRow(reading());
  assert.deepEqual([
    row.cardKind, row.tallCard, row.sequenceProgressRatio, row.nameNote, row.sequenceProgressText,
    row.sequenceFinishedTag, row.valueText, row.note, row.primaryLabel, row.primaryAction,
  ], ['SEQUENTIAL', true, 7 / 28, '第 6 部 · 7 / 28 品', '第 6 部 7 / 28', null, '未记录', '续读 第8品 五百弟子受记品', '记录品数', 'OPEN_PANEL']);
  assert.equal(row.circles.segments[0].fills.length, 2);
  assert.equal(row.accessibilityText, '法华经，第 6 部 · 7 / 28 品，进度 0 圈，共 2 圈，未记录，目标 2 品');
});

test('a recorded sequential row names only today chapters plus an independent finished-book tag', () => {
  const day = { quantity: 3, startChapter: 8, chapterTitles: [], booksCompletedOnDay: 0 };
  const row = taskRow(reading({ actual: 3, status: 'REACHED', mode: 'SEQUENTIAL',
    sequence: sequenceState({ progressChapters: 10, nextChapter: 11, nextChapterTitle: '法师品', day }) }));
  assert.deepEqual([row.nameNote, row.sequenceProgressText, row.valueText, row.note, row.sequenceFinishedTag, row.primaryLabel],
    ['第 6 部 · 10 / 28 品', '第 6 部 10 / 28', '3 品', '第8～10品', null, null]);
  const crossing = taskRow(reading({ actual: 4, status: 'REACHED', mode: 'SEQUENTIAL', sequence: sequenceState({
    totalBooks: 6, progressChapters: 2, nextChapter: 3, nextChapterTitle: '譬喻品',
    day: { quantity: 4, startChapter: 27, chapterTitles: [], booksCompletedOnDay: 1 } }) }));
  assert.deepEqual([crossing.note, crossing.sequenceFinishedTag, crossing.sequenceProgressText],
    ['第27～2品', '读完一部', '第 7 部 2 / 28']);
});

test('a sequential row without a goal draws no circles', () => {
  const row = taskRow(reading({ target: null }));
  assert.deepEqual([row.circles, row.note], [null, '续读 第8品 五百弟子受记品']);
  assert.deepEqual([row.primaryLabel, row.primaryAction], ['记录品数', 'OPEN_PANEL']);
});

test('a fixed-chapter row places 2..5 circles inline and wraps 6+ circles into a tall card', () => {
  const fixedChapter = { scriptureTitle: '法华经', segmentUnit: '品', ordinal: 25, title: '观世音菩萨普门品' };
  const one = taskRow(task({ name: '普门品', unit: '遍', target: 1, scriptureId: 's1', fixedChapter }));
  assert.deepEqual([one.cardKind, one.fixedSource, one.inlineCircles, one.tallCard], ['FIXED', '法华经 第25品', false, false]);
  assert.equal(one.note.startsWith('法华经 第25品 · '), true);
  assert.equal(one.nameNote, null);

  const three = taskRow(task({ name: '寿量品', unit: '遍', target: 3, scriptureId: 's1', fixedChapter }));
  assert.deepEqual([three.circleCount, three.inlineCircles, three.tallCard], [3, true, false]);

  const seven = taskRow(task({ name: '寿量品', unit: '遍', target: 7, scriptureId: 's1', fixedChapter }));
  assert.deepEqual([seven.circleCount, seven.inlineCircles, seven.tallCard], [7, false, true]);
});

test('sequential chapter notes handle one chapter, multiple books and custom units', () => {
  const single = taskRow(reading({ unit: '卷', actual: 1, status: 'RECORDED', mode: 'SEQUENTIAL',
    sequence: sequenceState({ day: { quantity: 1, startChapter: 7, chapterTitles: [], booksCompletedOnDay: 0 } }) }));
  assert.deepEqual([single.note, single.sequenceFinishedTag], ['第7卷', null]);
  const multiple = taskRow(reading({ actual: 56, status: 'REACHED', mode: 'SEQUENTIAL',
    sequence: sequenceState({ day: { quantity: 56, startChapter: 8, chapterTitles: [], booksCompletedOnDay: 2 } }) }));
  assert.deepEqual([multiple.note, multiple.sequenceFinishedTag], ['第8～7品', '读完 2 部']);
  assert.equal(multiple.circles.overflowText, '+54 品');
});

test('a fixed-chapter row without a goal keeps only its scripture prefix', () => {
  const row = taskRow(task({ target: null, fixedChapter: {
    scriptureTitle: '法华经', segmentUnit: '品', ordinal: 25, title: '观世音菩萨普门品',
  } }));
  assert.equal(row.note, '法华经 第25品');
  assert.equal(row.fixedSource, '法华经 第25品');
});

test('recording the goal sets the total, or every part to its own goal', () => {
  assert.deepEqual(targetRecord(task()), { mode: 'DIRECT', quantity: 3000, values: [] });
  assert.deepEqual(targetRecord(dabei()), {
    mode: 'SUBTASK', quantity: 49, values: [{ key: 'a', quantity: 21 }, { key: 'b', quantity: 28 }],
  });
  assert.throws(() => targetRecord(task({ target: null })), /goal/);
});

test('a goal tap can be undone for a few seconds, naming what was recorded', () => {
  assert.equal(QUICK_UNDO_MS, 4000);
  assert.ok(QUICK_UNDO_ACCESSIBLE_MS > QUICK_UNDO_MS);
  const version = { id: 'r1', revision: 1 };
  const undo = quickUndoOf(task(), '2026-11-06', version);
  assert.deepEqual(undo, { taskId: 't1', date: '2026-11-06', version, name: '念佛', amountText: '3,000 声' });
  assert.equal(quickUndoText(undo), '已记 念佛 3,000 声');
  const fixed = task({ name: '乙品', unit: '遍', target: 1, fixedChapter: { scriptureTitle: '金刚经', segmentUnit: '品', ordinal: 2, title: '乙品' } });
  assert.equal(quickUndoText(quickUndoOf(fixed, '2026-11-06', version)), '已记 乙品 1 遍');
  assert.equal(quickUndoText(quickUndoOf(dabei(), '2026-11-06', version)), '已记 大悲咒 49 遍');
  assert.throws(() => quickUndoOf(task({ target: null }), '2026-11-06', version));
});

test('first-mount today preview head and header estimate stabilize top layout before async load finishes', () => {
  assert.deepEqual(todayView.todayPreviewHead({ year: 2026, month: 12, day: 3, hour: 10, minute: 0 }),
    { title: '12月3日', weekLabel: '周四' });
  assert.deepEqual(todayView.todayPreviewHead({ year: 2026, month: 12, day: 3, hour: 2, minute: 15 }),
    { title: '12月2日', weekLabel: '周三 · 日界前' });

  const base0 = todayView.todayHeaderEstimate(0, 1);
  const base44 = todayView.todayHeaderEstimate(44, 1);
  const large44 = todayView.todayHeaderEstimate(44, 1.8);
  assert.equal(base44 - base0, 44);
  assert.ok(base44 >= 120 && base44 <= 145, `expected realistic today header height with 44vp status bar, got ${base44}`);
  assert.ok(large44 > base44);
});
