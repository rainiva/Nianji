import test from 'node:test';
import assert from 'node:assert/strict';
import { circleParts, taskRow, targetRecord, todayHeader } from '../entry/src/main/ets/presentation/TodayView.ts';
import * as todayView from '../entry/src/main/ets/presentation/TodayView.ts';
import { dailyCircles } from '../entry/src/main/ets/domain/CountCircles.ts';

const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, sequence: null, ...changes,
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
const plain = text => ({ text, strong: false });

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

test('the header shows the date, the overview line and the lotus state', () => {
  assert.deepEqual(todayHeader(view({ recorded: 4, total: 6, reached: 1, targeted: 5 }), at(6, 21, 36)), {
    title: '今日日课', dateText: '11月6日 周五', hint: null,
    summaryLine: '已记录 4/6 · 达标 1/5',
    summaryParts: [plain('已记录 '), bold('4/6'), plain(' · 达标 '), bold('1/5')],
    lotus: 'PARTIAL', lotusLabel: '今天已有记录',
  });
  assert.equal(todayHeader(view({ recorded: 0, total: 2, reached: 0, targeted: 1 }), at(6, 10, 5)).lotus, 'EMPTY');
  const full = todayHeader(view({ recorded: 2, total: 3, reached: 2, targeted: 2 }), at(6, 10, 5));
  assert.deepEqual([full.lotus, full.lotusLabel], ['FULL', '今天有目标的日课全部达标']);
  const untargeted = todayHeader(view({ recorded: 1, total: 1, reached: 0, targeted: 0 }), at(6, 10, 5));
  assert.deepEqual([untargeted.summaryLine, untargeted.summaryParts, untargeted.lotus], ['已记录 1/1', [plain('已记录 '), bold('1/1')], 'PARTIAL']);
  const empty = todayHeader(view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, []), at(6, 10, 5));
  assert.deepEqual([empty.summaryLine, empty.summaryParts, empty.lotus, empty.lotusLabel], [null, [], null, null]);
});

test('before the day start the header says the time still counts for the previous day', () => {
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 1, 20)).hint, '凌晨 1:20 · 仍记为 11月6日');
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 0, 5)).hint, '凌晨 0:05 · 仍记为 11月6日');
});

test('an unrecorded row with a goal offers recording the goal', () => {
  assert.deepEqual(taskRow(task()), {
    taskId: 't1', name: '念佛', valueText: '未记录', valueSuffix: null, valueTone: 'MUTED',
    circles: { segments: [{ startIndex: 0, fills: fills(10, 0) }], overflowText: null, gold: false },
    note: '每圈 300 声', primaryLabel: '按目标记录 3,000 声', primaryAction: 'RECORD_TARGET',
    accessibilityText: '念佛，进度 0 圈，共 10 圈，未记录，目标 3,000 声',
  });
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

test('reaching the goal turns the value and the circles gold', () => {
  const row = taskRow(task({ name: '往生咒', unit: '遍', target: 108, mode: 'DIRECT', actual: 108, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(9, 9) }], overflowText: null, gold: true });
  assert.deepEqual([row.valueText, row.valueSuffix, row.valueTone, row.note], ['108 遍 · 已达标', null, 'GOLD', '每圈 12 遍']);
  assert.equal(row.accessibilityText, '往生咒，进度 9 圈，共 9 圈，108 遍，已达标');
});

test('going over the goal marks the excess without adding circles', () => {
  const row = taskRow(task({ mode: 'DIRECT', actual: 3400, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(10, 10) }], overflowText: '+400 声', gold: true });
  assert.deepEqual([row.valueText, row.note], ['3,400 声 · 已达标', '每圈 300 声']);
  assert.equal(row.accessibilityText, '念佛，进度 10 圈，共 10 圈，3,400 声，目标 3,000 声，超 400 声');
});

test('overflow tail includes the unit while speech keeps the excess wording', () => {
  const row = taskRow(task({ target: 500, mode: 'DIRECT', actual: 700, status: 'REACHED' }));
  assert.equal(row.circles.overflowText, '+200 声');
  assert.equal(row.note, '每圈 50 声');
  assert.deepEqual([row.valueText, row.valueTone], ['700 声 · 已达标', 'GOLD']);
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

test('a row without a goal draws no circles', () => {
  const recorded = taskRow(task({ name: '拜佛', unit: '拜', target: null, mode: 'DIRECT', actual: 108, status: 'RECORDED' }));
  assert.deepEqual([recorded.valueText, recorded.valueSuffix, recorded.circles, recorded.note, recorded.primaryLabel],
    ['108', '拜', null, '未设目标', null]);
  assert.equal(recorded.accessibilityText, '拜佛，108 拜，未设目标');
  const fresh = taskRow(task({ name: '拜佛', unit: '拜', target: null }));
  assert.deepEqual([fresh.valueTone, fresh.primaryLabel, fresh.primaryAction, fresh.accessibilityText],
    ['MUTED', '记录', 'OPEN_PANEL', '拜佛，未记录，未设目标']);
});

test('subtask circles are split by each part\'s goal and the note lists the parts', () => {
  const row = taskRow(dabei({ subtasks: parts(21, null), mode: 'SUBTASK', actual: 21, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1] }, { startIndex: 3, fills: [0, 0, 0, 0] }]);
  assert.deepEqual([row.valueText, row.valueSuffix], ['21', '/ 49 遍']);
  assert.equal(row.note, '早课 21 · 晚课 未填 · 每圈 7 遍');
  assert.equal(row.accessibilityText, '大悲咒，进度 3 圈，共 7 圈，21 遍，目标 49 遍');
  const direct = taskRow(dabei({ mode: 'DIRECT', actual: 35, status: 'RECORDED' }));
  assert.deepEqual([direct.circles.segments.length, direct.note], [1, '直接填总量 · 每圈 7 遍']);
  const fresh = taskRow(dabei());
  assert.deepEqual([fresh.note, fresh.primaryLabel], ['每圈 7 遍', '按目标记录 49 遍']);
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
  assert.deepEqual([row.note, row.primaryLabel], ['每圈 3,000 声', '按目标记录 30,000 声']);
});

test('sequential rows are not part of this plan', () => {
  assert.throws(() => taskRow(task({ kind: 'SEQUENTIAL' })), /Sequential/);
});

test('recording the goal sets the total, or every part to its own goal', () => {
  assert.deepEqual(targetRecord(task()), { mode: 'DIRECT', quantity: 3000, values: [] });
  assert.deepEqual(targetRecord(dabei()), {
    mode: 'SUBTASK', quantity: 49, values: [{ key: 'a', quantity: 21 }, { key: 'b', quantity: 28 }],
  });
  assert.throws(() => targetRecord(task({ target: null })), /goal/);
});
