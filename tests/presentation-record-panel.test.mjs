import test from 'node:test';
import assert from 'node:assert/strict';
import {
  afterSaveText, clearLabel, panelPrefill, panelTitle, parseQuantity, partTarget, previousText, quantitySaveAction, subtaskSaveAction,
  subtaskSum, subtaskTotalParts, subtaskValues, SWITCH_PENDING_HINT, switchWarning, targetShortcut
} from '../entry/src/main/ets/presentation/RecordPanel.ts';

const today = '2026-11-06';
const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 500, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, sequence: null, ...changes,
});
const lines = (morning, evening) => [
  { key: 'a', name: '早课', target: 200, actual: morning },
  { key: 'b', name: '晚课', target: 300, actual: evening },
];

test('the panel title names the day and says it records the day\'s total', () => {
  assert.equal(panelTitle('2026-11-06'), '11月6日 · 当天累计总量');
});

test('quantities must be positive whole numbers; zero is not a record', () => {
  assert.deepEqual(parseQuantity(''), { value: null, error: null });
  assert.deepEqual(parseQuantity(' 700 '), { value: 700, error: null });
  assert.deepEqual(parseQuantity('7.5'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('-3'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('0'), { value: null, error: '0 不算记录；要清空请点删除' });
  assert.deepEqual(parseQuantity('99999999999999999999'), { value: null, error: '数字太大' });
});

test('the save button states the result, today or the chosen day', () => {
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity('700'), '声'), { label: '将今日设为 700 声', enabled: true });
  assert.deepEqual(quantitySaveAction('2026-11-04', today, parseQuantity('700'), '声'), { label: '将11月4日设为 700 声', enabled: true });
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity(''), '声'), { label: '填写数量后保存', enabled: false });
  assert.equal(clearLabel(today, today), '删除今日记录');
  assert.equal(clearLabel('2026-11-04', today), '删除11月4日的记录');
  assert.equal(targetShortcut(3000), '按目标 3,000');
  assert.equal(previousText(task({ mode: 'DIRECT', actual: 1800 })), '原为 1,800 声');
  assert.equal(previousText(task()), null);
});

test('a panel opened before the day turned keeps its day and says so once today has moved on', () => {
  const opened = '2026-11-06';
  const now = '2026-11-07';
  assert.equal(panelTitle(opened), '11月6日 · 当天累计总量');
  assert.deepEqual(quantitySaveAction(opened, now, parseQuantity('700'), '声'), { label: '将11月6日设为 700 声', enabled: true });
  assert.equal(clearLabel(opened, now), '删除11月6日的记录');
  assert.equal(switchWarning('SUBTASK', 'DIRECT', opened, now), '切换会替换这天已填的分项');
});

test('the total after saving replaces the day\'s saved amount', () => {
  assert.equal(afterSaveText(12000, 320, 700, '声'), '保存后累计 12,380 声');
  assert.equal(afterSaveText(12000, 320, null, '声'), '保存后累计 11,680 声');
});

test('subtask parts add up, empty parts count as zero, and all zeros clear the day', () => {
  assert.deepEqual(subtaskSum(['200', '', '120']), { total: 320, error: null });
  assert.deepEqual(subtaskSum(['2x', '1']), { total: 1, error: '请填写整数' });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['200', '120']), '声', false), { label: '将今日设为 320 声', enabled: true });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['0', '']), '声', true), { label: '删除今日记录', enabled: true });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['', '']), '声', false), { label: '填写数量后保存', enabled: false });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['2x']), '声', true), { label: '填写数量后保存', enabled: false });
  assert.deepEqual(subtaskValues(lines(null, null), ['200', '']), [{ key: 'a', quantity: 200 }, { key: 'b', quantity: 0 }]);
});

test('switching away from what the day already holds warns first', () => {
  assert.equal(switchWarning('SUBTASK', 'DIRECT', today, today), '切换会替换今天已填的分项');
  assert.equal(switchWarning('DIRECT', 'SUBTASK', today, today), '切换会替换今天已填的总量');
  assert.equal(switchWarning('SUBTASK', 'DIRECT', '2026-11-04', today), '切换会替换这天已填的分项');
  assert.equal(switchWarning(null, 'DIRECT', today, today), null);
  assert.equal(switchWarning('SUBTASK', 'SUBTASK', today, today), null);
  assert.equal(SWITCH_PENDING_HINT, '先选“取消”或“切换”');
});

test('the panel opens prefilled with what the day already holds', () => {
  assert.deepEqual(panelPrefill(task()), { mode: 'DIRECT', quantityText: '', subtaskTexts: [] });
  assert.deepEqual(panelPrefill(task({ mode: 'DIRECT', actual: 320 })), { mode: 'DIRECT', quantityText: '320', subtaskTexts: [] });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(null, null) })), { mode: 'SUBTASK', quantityText: '', subtaskTexts: ['', ''] });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(200, null), mode: 'SUBTASK', actual: 200 })), {
    mode: 'SUBTASK', quantityText: '', subtaskTexts: ['200', ''],
  });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(null, null), mode: 'DIRECT', actual: 450 })), {
    mode: 'DIRECT', quantityText: '450', subtaskTexts: ['', ''],
  });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(200, 0), mode: 'SUBTASK', actual: 200 })).subtaskTexts, ['200', '']);
});

test('subtask lines show each part\'s goal and the running total with the number in bold', () => {
  assert.equal(partTarget(1200), '目标 1,200');
  assert.deepEqual(subtaskTotalParts(subtaskSum(['21', '']), '遍'), [
    { text: '合计 ', strong: false }, { text: '21', strong: true }, { text: ' 遍', strong: false },
  ]);
});
