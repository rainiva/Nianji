import test from 'node:test';
import assert from 'node:assert/strict';
import * as recordPanel from '../entry/src/main/ets/presentation/RecordPanel.ts';
import {
  afterSaveText, allSubtasksAtTarget, clearLabel, panelPrefill, panelTitle, parseQuantity, partTarget, previousText,
  quantityPlaceholder, quantitySaveAction, recordDeleteNote, recordDeleteTitle, subtaskProgress, subtaskSaveAction,
  subtaskSum, subtaskTotalParts, subtaskValues, switchReplaceHint, targetShortcut
} from '../entry/src/main/ets/presentation/RecordPanel.ts';

const today = '2026-11-06';

test('record subtitle segments preserve the concise title', () => {
  assert.equal(typeof recordPanel.panelTitleSegments, 'function');
  const segments = recordPanel.panelTitleSegments('2026-11-10');
  assert.deepEqual(segments, ['11月10日 ·', '当天总量']);
  assert.equal(segments.join(' '), recordPanel.panelTitle('2026-11-10'));
  assert.equal(quantityPlaceholder(today, today), '输入今日总数');
  assert.equal(quantityPlaceholder('2026-11-04', today), '输入当天总数');
});

test('emptying or invalid quantity keeps primary button safely disabled instead of morphing into delete', () => {
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity(''), '声', true),
    { label: '请输入今日总数', enabled: false, danger: false });
  assert.deepEqual(quantitySaveAction('2026-11-04', today, parseQuantity(''), '声', true),
    { label: '请输入当天总数', enabled: false, danger: false });
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity(''), '声', false),
    { label: '请输入今日总数', enabled: false, danger: false });
  for (const text of ['0', 'x', '1000001']) {
    assert.deepEqual(quantitySaveAction(today, today, parseQuantity(text), '声', true),
      { label: '请输入今日总数', enabled: false, danger: false });
  }
});

test('zero hint stays concise regardless of existing record', () => {
  assert.equal(parseQuantity('0', true).error, '0 不算记录');
  assert.equal(parseQuantity('0', false).error, '0 不算记录');
});

test('delete confirmation names the saved amount and exact total drop', () => {
  assert.equal(recordDeleteTitle(today, today, 1200, '声'), '删除今日 1,200 声记录？');
  assert.equal(recordDeleteTitle('2026-10-31', today, 21, '遍'), '删除10月31日 21 遍记录？');
  assert.equal(recordDeleteNote(1200, '声'), '总计将减少 1,200 声');
  assert.equal(afterSaveText(12000, 320, null, '声', true), '删除后总计 11,680 声');
});

test('direct quantities and subtask totals cannot exceed the single-day limit', () => {
  assert.deepEqual(parseQuantity('1000000'), { value: 1000000, error: null });
  assert.deepEqual(parseQuantity('1000001'), { value: null, error: '单日最多 1,000,000' });
  assert.deepEqual(parseQuantity('99999999999999999999'), { value: null, error: '单日最多 1,000,000' });
  assert.equal(quantitySaveAction(today, today, parseQuantity('1000001'), '声', false).enabled, false);
  assert.deepEqual(subtaskSum(['600000', '400000']), { total: 1000000, error: null });
  const tooMuch = subtaskSum(['600000', '400001']);
  assert.deepEqual(tooMuch, { total: 1000001, error: '单日最多 1,000,000' });
  assert.equal(subtaskSaveAction(today, today, tooMuch, '声', true).enabled, false);
  assert.equal(subtaskSum(['99999999999999999999']).error, '单日最多 1,000,000');
});

test('deleting a record warns which day and how much the total will decrease', async () => {
  const { deleteWarning } = await import('../entry/src/main/ets/presentation/RecordPanel.ts');
  assert.equal(deleteWarning(today, today, 1200, '声'), '删除今日记录？总计将减少 1,200 声');
  assert.equal(deleteWarning('2026-10-31', today, 21, '遍'), '删除10月31日的记录？总计将减少 21 遍');
});
const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 500, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter: null, sequence: null, ...changes,
});
const lines = (morning, evening) => [
  { key: 'a', name: '早课', target: 200, actual: morning },
  { key: 'b', name: '晚课', target: 300, actual: evening },
];

test('the panel title names the day and says it records the day\'s total', () => {
  assert.equal(panelTitle('2026-11-06'), '11月6日 · 当天总量');
});

test('quantities must be positive whole numbers; zero is not a record', () => {
  assert.deepEqual(parseQuantity(''), { value: null, error: null });
  assert.deepEqual(parseQuantity(' 700 '), { value: 700, error: null });
  assert.deepEqual(parseQuantity('7.5'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('-3'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('0'), { value: null, error: '0 不算记录' });
  assert.deepEqual(parseQuantity('99999999999999999999'), { value: null, error: '单日最多 1,000,000' });
});

test('the save button states the result, today or the chosen day', () => {
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity('700'), '声', false), { label: '今日记为 700 声', enabled: true, danger: false });
  assert.deepEqual(quantitySaveAction('2026-11-04', today, parseQuantity('700'), '声', false), { label: '11月4日记为 700 声', enabled: true, danger: false });
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity(''), '声', false), { label: '请输入今日总数', enabled: false, danger: false });
  assert.equal(clearLabel(today, today), '删除今日记录');
  assert.equal(clearLabel('2026-11-04', today), '删除11月4日的记录');
  assert.equal(targetShortcut(3000), '按目标 3,000');
  assert.equal(previousText(task({ mode: 'DIRECT', actual: 1800 })), '已记 1,800 声');
  assert.equal(previousText(task()), null);
});

test('a panel opened before the day turned keeps its day and says so once today has moved on', () => {
  const opened = '2026-11-06';
  const now = '2026-11-07';
  assert.equal(panelTitle(opened), '11月6日 · 当天总量');
  assert.deepEqual(quantitySaveAction(opened, now, parseQuantity('700'), '声', false), { label: '11月6日记为 700 声', enabled: true, danger: false });
  assert.equal(clearLabel(opened, now), '删除11月6日的记录');
  assert.equal(switchReplaceHint('SUBTASK', 'DIRECT', opened, now), '保存后将替换这天分项记录');
});

test('the total after saving replaces the day\'s saved amount', () => {
  assert.equal(afterSaveText(12000, 320, 700, '声'), '保存后总计 12,380 声');
  assert.equal(afterSaveText(12000, 320, null, '声'), '保存后总计 11,680 声');
});

test('subtask parts add up, empty parts stay disabled instead of deleting, and progress tracks target', () => {
  assert.deepEqual(subtaskSum(['200', '', '120']), { total: 320, error: null });
  assert.deepEqual(subtaskSum(['2x', '1']), { total: 1, error: '请填写整数' });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['200', '120']), '声', false), { label: '今日记为 320 声', enabled: true, danger: false });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['0', '']), '声', true), { label: '填写分项后保存', enabled: false, danger: false });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['', '']), '声', false), { label: '填写分项后保存', enabled: false, danger: false });
  assert.deepEqual(subtaskSaveAction('2026-11-04', today, subtaskSum(['', '']), '声', true), { label: '填写当天分项后保存', enabled: false, danger: false });
  assert.deepEqual(subtaskValues(lines(null, null), ['200', '']), [{ key: 'a', quantity: 200 }, { key: 'b', quantity: 0 }]);
  assert.deepEqual(subtaskProgress(subtaskSum(['200', '']), 500, '声', today, today), { text: '已填 200 / 500 声', reached: false });
  assert.deepEqual(subtaskProgress(subtaskSum(['200', '300']), 500, '声', today, today), { text: '已达今日目标 500 声', reached: true });
  assert.equal(allSubtasksAtTarget(lines(null, null), ['200', '200']), false);
  assert.equal(allSubtasksAtTarget(lines(null, null), ['200', '300']), true);
});

test('switching mode without blocking shows a single-line replacement note only when a different mode is saved', () => {
  assert.equal(switchReplaceHint('SUBTASK', 'DIRECT', today, today), '保存后将替换今日分项记录');
  assert.equal(switchReplaceHint('DIRECT', 'SUBTASK', today, today), '保存后将替换今日总量记录');
  assert.equal(switchReplaceHint('SUBTASK', 'DIRECT', '2026-11-04', today), '保存后将替换这天分项记录');
  assert.equal(switchReplaceHint(null, 'DIRECT', today, today), null);
  assert.equal(switchReplaceHint('SUBTASK', 'SUBTASK', today, today), null);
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

test('subtask lines show each part\'s goal with unit and the running total with the number in bold', () => {
  assert.equal(partTarget(1200), '目标 1,200');
  assert.equal(partTarget(500, '声'), '目标 500 声');
  assert.deepEqual(subtaskTotalParts(subtaskSum(['21', '']), '遍'), [
    { text: '合计 ', strong: false }, { text: '21', strong: true }, { text: ' 遍', strong: false },
  ]);
});

test('sequence deletion warns that later progress is recomputed, not that a total drops', () => {
  const today = '2026-11-07';
  assert.equal(recordPanel.sequenceDeleteWarning(today, today), '删除今日记录？之后的进度会重算，有变化时先列出影响再确认');
  assert.equal(recordPanel.sequenceDeleteWarning('2026-11-02', today), '删除11月2日的记录？之后的进度会重算，有变化时先列出影响再确认');
});

test('busy text names the running operation', () => {
  assert.deepEqual(['READ', 'SAVE', 'DELETE'].map(recordPanel.busyText), ['正在读取…', '正在保存…', '正在删除…']);
});
