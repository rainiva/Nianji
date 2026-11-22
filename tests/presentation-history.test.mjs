import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as history from '../entry/src/main/ets/presentation/HistoryView.ts';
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

test('navigation reaches recorded future days across weeks, months and years without selecting empty future days', () => {
  for (const [today, recorded] of [
    ['2026-11-08', '2026-11-09'], ['2027-01-31', '2027-02-01'], ['2026-12-31', '2027-01-01'],
  ]) {
    assert.equal(shiftWeek(today, 1, today, [recorded]), recorded);
    assert.equal(history.shiftMonth(today, 1, today, [recorded]), recorded);
    assert.equal(history.maxNavigableDate(today, [recorded]), recorded);
  }
  assert.equal(shiftWeek('2026-11-09', -1, '2026-11-07', ['2026-11-09']), '2026-11-02');
  assert.equal(history.shiftMonth('2027-02-01', 0, '2027-01-31', []), '2027-01-31');
});

test('moving a month preserves the day, clamping month ends and today', () => {
  assert.equal(typeof history.shiftMonth, 'function');
  for (const [selected, months, today, expected] of [
    ['2026-10-04', 1, T, '2026-11-04'],
    ['2026-10-31', 1, T, T],
    ['2026-11-07', 1, T, T],
    ['2026-03-31', -1, T, '2026-02-28'],
    ['2024-01-31', 1, T, '2024-02-29'],
    ['2024-03-31', -1, T, '2024-02-29'],
    ['2025-12-31', 1, T, '2026-01-31'],
    ['2026-01-31', -1, T, '2025-12-31'],
    ['2026-01-31', 2, T, '2026-03-31'],
    ['2026-11-08', 0, T, T],
  ]) assert.equal(history.shiftMonth(selected, months, today), expected);
});

test('month grid supplies one Monday-first weekday header', () => {
  assert.deepEqual(monthGrid('2026-10-20', T, []).weekdays, ['一', '二', '三', '四', '五', '六', '日']);
});

// Host tests cannot render ArkUI; these checks guard wiring while device QA checks layout and touch.
test('history header owns mode-specific arrows and month navigation stays expanded', () => {
  const page = readFileSync(new URL('../entry/src/main/ets/pages/history/HistoryPage.ets', import.meta.url), 'utf8');
  const strip = readFileSync(new URL('../entry/src/main/ets/pages/history/DateStrip.ets', import.meta.url), 'utf8');
  const head = page.slice(page.indexOf('  pageHead()'), page.indexOf('  dayContent()'));
  assert.match(head, /\.id\(this\.expanded \? 'history-prev-month' : 'history-prev-week'\)\.width\(MIN_TOUCH\)\.height\(MIN_TOUCH\)/);
  assert.match(head, /\.id\(this\.expanded \? 'history-next-month' : 'history-next-week'\)\.width\(MIN_TOUCH\)\.height\(MIN_TOUCH\)/);
  assert.ok(head.indexOf('history-prev-month') < head.indexOf(".id('history-month')"));
  assert.ok(head.indexOf(".id('history-month')") < head.indexOf('history-next-month'));
  assert.doesNotMatch(strip, /history-(prev|next)-(week|month)/);
  const shift = page.slice(page.indexOf('  private shift('), page.indexOf('  private openTask('));
  assert.match(shift, /this\.expanded[\s\S]*shiftMonth\([\s\S]*shiftWeek\(/);
  assert.doesNotMatch(shift, /this\.select\(|this\.expanded\s*=/);
  assert.match(page, /maxNavigableDate\(this.today, this.recordedDates\)/);
  assert.match(strip, /PanGesture\([\s\S]*!this\.expanded[\s\S]*this\.onShift\(/);
  assert.match(strip, /maxNavigableDate\(this.today, this.recordedDates\)/);
});

test('cells omit weekdays under the one header row; recorded days carry an ink dot and past days share the text color', () => {
  const strip = readFileSync(new URL('../entry/src/main/ets/pages/history/DateStrip.ets', import.meta.url), 'utf8');
  assert.doesNotMatch(strip, /this\.day\.weekday/, 'the week strip and the month share one weekday header');
  assert.match(strip, /ForEach\(dateStrip\([\s\S]*?\.weekdays,/);
  assert.match(strip, /DateCell\(\{ day: cell\.day, hidden: this\.cellHidden\(row, cell\),[^\n]*\n\s*\.layoutWeight\(1\)\n\s*\.opacity\(this\.cellHidden\(row, cell\) \? 0 : 1\)/,
    'the strip fades cells itself, inside the unfold animation; a child param would change after it');
  assert.match(strip, /return \$r\('app\.color\.control'\)/);
  assert.match(strip, /this\.day\.state === 'FUTURE' \? 0\.4 : 1/);
  assert.match(strip, /\.enabled\(!this\.hidden && this\.day\.state !== 'FUTURE'\)/);
  assert.match(strip, /if \(!this\.hidden && this\.day\.state !== 'FUTURE'\) this\.onSelect/);
  // 收起的行与整月时的邻月格换掉查找 ID，测试与读屏不会找到看不见的日期。
  assert.match(strip, /\.id\(this\.hidden \? `history-hidden-\$\{this\.day\.date\}` : `history-day-\$\{this\.day\.date\}`\)/);
  assert.match(strip, /\.accessibilityLevel\(this\.hidden \? 'no-hide-descendants' : 'auto'\)/);
  assert.match(strip, /if \(this\.day\.state !== 'FUTURE'\) return \$r\('app\.color\.text'\)/);
  assert.match(strip, /if \(this\.day\.state === 'RECORDED' \|\| this\.day\.state === 'FUTURE_RECORDED'\) \{\s*Circle\(\)/);
  assert.match(strip, /\.fill\(\$r\('app\.color\.ink'\)\)/);
  assert.match(strip, /if \(this\.day\.selected\) return \$r\('app\.color\.ink'\)/);
  assert.match(strip, /new ChoiceFrame\(this.day.selected, RADIUS_FIELD, false, true\)/);
  assert.match(strip, /this.day.selected \? FontWeight.Medium : FontWeight.Normal/);
  assert.match(strip, /Text\(this.day.day\)[^\n]*\n\s*\.fontWeight\(this.day.selected \? FontWeight.Medium : FontWeight.Normal\)/);
  assert.doesNotMatch(strip, /app.color.on_ink/);
});

test('the strip is one month grid whose selected week row fills in the neighbouring months days', () => {
  const start = history.dateStrip('2026-11-01', T, ['2026-10-27']); // 11月1日是周日
  assert.deepEqual(start.weekdays, ['一', '二', '三', '四', '五', '六', '日']);
  assert.equal(start.rows.length, 6);
  assert.deepEqual(start.rows.map(row => row.selected), [true, false, false, false, false, false]);
  assert.deepEqual(start.rows[0].cells.map(c => [c.day.date, c.inMonth, c.day.state]), [
    ['2026-10-26', false, 'EMPTY'], ['2026-10-27', false, 'RECORDED'], ['2026-10-28', false, 'EMPTY'],
    ['2026-10-29', false, 'EMPTY'], ['2026-10-30', false, 'EMPTY'], ['2026-10-31', false, 'EMPTY'],
    ['2026-11-01', true, 'EMPTY'],
  ]);
  assert.deepEqual(start.rows[5].cells.map(c => c === null ? null : c.day.date), ['2026-11-30', null, null, null, null, null, null]);
  const end = history.dateStrip('2026-11-30', T, []);
  assert.deepEqual(end.rows.map(row => row.selected), [false, false, false, false, false, true]);
  assert.deepEqual(end.rows[5].cells.map(c => [c.day.date, c.inMonth, c.day.state]).slice(0, 2),
    [['2026-11-30', true, 'FUTURE'], ['2026-12-01', false, 'FUTURE']]);
  assert.deepEqual(end.rows[0].cells.map(c => c === null ? null : c.day.date).slice(5), [null, '2026-11-01']);
  // 选中周与周条显示同样七天，整月拉开时这一行不换格子。
  const week = weekStrip('2026-11-01', T, ['2026-10-27']).days;
  assert.deepEqual(start.rows[0].cells.map(c => c.day), week);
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

test('unrecorded history rows show muted back-filling text with no secondary note', () => {
  const row = historyRow(task());
  assert.deepEqual(row, {
    taskId: 't1', name: '念佛', archivedTag: null,
    valueText: '补记', valueTag: null, valueTone: 'MUTED', note: null, backfill: true,
    accessibilityText: '念佛，进度 0 圈，共 10 圈，未记录，目标 3,000 声',
  });
});

test('only a row without a record is a back-fill row', () => {
  assert.equal(historyRow(task()).backfill, true);
  assert.equal(historyRow(task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED' })).backfill, false);
  assert.equal(historyRow(task({ mode: 'DIRECT', actual: 3000, status: 'REACHED' })).backfill, false);
});

test('compact history values keep the reached tag apart for gold and combine actual, goal and unit', () => {
  const reached = historyRow(task({ actual: 3200, status: 'REACHED' }));
  assert.deepEqual([reached.valueText, reached.valueTag, reached.valueTone, reached.note], ['3,200 声', '· 已达标', 'GOLD', null]);
  const partial = historyRow(task({ actual: 80, target: 108, unit: '拜', status: 'RECORDED' }));
  assert.deepEqual([partial.valueText, partial.valueTag, partial.valueTone, partial.note], ['80 / 108 拜', null, 'NORMAL', null]);
  const untargeted = historyRow(task({ actual: 3, target: null, unit: '遍', status: 'RECORDED' }));
  assert.deepEqual([untargeted.valueText, untargeted.valueTone, untargeted.note], ['3 遍', 'NORMAL', null]);
  assert.equal(historyRow(task({ actual: 0, target: 108, status: 'RECORDED' })).valueText, '0 / 108 声');
});

test('sequential history rows start the note with book progress before reading detail', () => {
  const sequence = {
    totalBooks: 1, progressChapters: 0, chapterCount: 3, nextChapter: 1, nextChapterTitle: '甲品',
    day: { startChapter: 3, quantity: 1, booksCompletedOnDay: 1 },
  };
  const row = historyRow(task({ kind: 'SEQUENTIAL', unit: '品', actual: 1, target: 1, status: 'REACHED', sequence }));
  assert.deepEqual([row.valueText, row.valueTag], ['1 品', '· 已达标']);
  assert.equal(Object.hasOwn(row, 'nameNote'), false);
  assert.equal(row.note, '第 2 部 · 0 / 3 品 · 第3品 · 下次第1品 甲品 · 读完一部');
  assert.equal(historyRow(task({ kind: 'SEQUENTIAL', unit: '品', sequence: { ...sequence, day: null } })).note, '第 2 部 · 0 / 3 品 · 下次第1品 甲品');
});

test('history accessibility keeps progress and target information and appends archived state', () => {
  const archived = historyRow(task({ archived: true, actual: 3, status: 'RECORDED', target: null }));
  assert.equal(archived.archivedTag, '已归档');
  assert.equal(archived.accessibilityText, '念佛，3 声，未设目标，已归档');
  const reached = historyRow(task({ actual: 3000, status: 'REACHED', archived: true }));
  assert.match(reached.accessibilityText, /进度 10 圈，共 10 圈，3,000 声，已达标/);
  assert.match(reached.accessibilityText, /目标 3,000 声/);
  assert.ok(reached.accessibilityText.endsWith('，已归档'));
});

test('re-reading keeps the last day on screen instead of a loading placeholder', () => {
  const day = { date: '2026-11-06', tasks: [], freeDays: [], summary: { recorded: 0, total: 0, reached: 0, targeted: 0 } };
  assert.equal(history.historyBody(null, null), 'LOADING');
  assert.equal(history.historyBody(null, day), 'DAY');
  assert.equal(history.historyBody('读取失败', day), 'ERROR');
  assert.equal(history.historyBody('读取失败', null), 'ERROR');
});
