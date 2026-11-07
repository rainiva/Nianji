import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayTitle, historyRow, monthGrid, shiftWeek, weekRange, weekStrip
} from '../entry/src/main/ets/presentation/HistoryView.ts';

const T = '2026-11-07'; // 周六
const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter: null, sequence: null, ...changes,
});

test('a week runs Monday to Sunday around the selected day', () => {
  assert.deepEqual(weekRange('2026-11-04'), { from: '2026-11-02', to: '2026-11-08' });
  assert.deepEqual(weekRange('2026-11-08'), { from: '2026-11-02', to: '2026-11-08' });
});

test('the strip marks recorded, empty and future days and the selection', () => {
  const strip = weekStrip('2026-11-04', T, ['2026-11-02', '2026-11-04']);
  assert.equal(strip.monthTitle, '2026年11月');
  assert.deepEqual(strip.days.map(d => [d.day, d.weekday, d.state, d.selected]), [
    ['2', '一', 'RECORDED', false], ['3', '二', 'EMPTY', false], ['4', '三', 'RECORDED', true], ['5', '四', 'EMPTY', false],
    ['6', '五', 'EMPTY', false], ['7', '六', 'EMPTY', false], ['8', '日', 'FUTURE', false],
  ]);
});

test('moving a week keeps the weekday but never passes today', () => {
  assert.equal(shiftWeek('2026-11-04', -1, T), '2026-10-28');
  assert.equal(shiftWeek('2026-10-30', 1, T), '2026-11-06');
  assert.equal(shiftWeek('2026-11-01', 1, T), T);
});

test('a future day is clickable only when it already holds a record', () => {
  const strip = weekStrip('2026-11-07', T, ['2026-11-08']);
  assert.equal(strip.days[6].state, 'FUTURE_RECORDED');
  assert.equal(weekStrip('2026-11-07', T, []).days[6].state, 'FUTURE');
});

test('a month grid pads to whole weeks starting on Monday', () => {
  const grid = monthGrid('2026-10-20', T, ['2026-10-20']);
  assert.equal(grid.title, '2026年10月');
  assert.equal(grid.weeks[0].slice(0, 3).every(cell => cell === null), true); // 10月1日是周四
  assert.equal(grid.weeks[0][3].day, '1');
  const twentieth = grid.weeks.flat().find(cell => cell !== null && cell.date === '2026-10-20');
  assert.deepEqual([twentieth.state, twentieth.selected], ['RECORDED', true]);
});

test('the selected day reads as month, day and weekday, marked when it is today', () => {
  assert.equal(dayTitle('2026-11-04', T), '11月4日 周三');
  assert.equal(dayTitle(T, T), '11月7日 周六 · 今天');
});

test('history rows offer back-filling and name the goal of that day', () => {
  const row = historyRow(task());
  assert.deepEqual([row.primaryLabel, row.primaryAction, row.archivedTag], ['补记', 'OPEN_PANEL', null]);
  assert.equal(row.note.startsWith('当日目标 3,000 声'), true);
  const archived = historyRow(task({ archived: true, actual: 3, status: 'RECORDED', target: null }));
  assert.deepEqual([archived.archivedTag, archived.accessibilityText.endsWith('，已归档')], ['已归档', true]);
  assert.equal(historyRow(task({ actual: 3200, status: 'REACHED' })).primaryLabel, null);
});
