import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as history from '../entry/src/main/ets/presentation/HistoryView.ts';
import {
  dayTitleSegments, historyRow, monthGrid, shiftWeek, weekRange, weekStrip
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
  assert.match(strip, /DateCell\(\{ day: cell\.day, hidden: this\.cellHidden\(row, cell\),[^\n]*\n\s*\.layoutWeight\(1\)\n\s*\.opacity\(this\.cellOpacity\(row, cell\)\)/,
    'the strip fades cells itself, inside the unfold animation or vertical drag');
  // 未来日期改用 placeholder 浅墨、不再叠 0.4 透明度造成双重降权蒸发。
  assert.match(strip, /return \$r\('app\.color\.placeholder'\)/);
  assert.doesNotMatch(strip, /this\.day\.state === 'FUTURE' \? 0\.4 : 1/);
  assert.match(strip, /\.enabled\(!this\.hidden && this\.day\.state !== 'FUTURE'\)/);
  assert.match(strip, /if \(!this\.hidden && this\.day\.state !== 'FUTURE'\) this\.onSelect/);
  // 收起的行与整月时的邻月格换掉查找 ID，测试与读屏不会找到看不见的日期。
  assert.match(strip, /\.id\(this\.hidden \? `history-hidden-\$\{this\.day\.date\}` : `history-day-\$\{this\.day\.date\}`\)/);
  assert.match(strip, /\.accessibilityLevel\(this\.hidden \? 'no-hide-descendants' : 'auto'\)/);
  assert.match(strip, /if \(this\.day\.state !== 'FUTURE'\) return \$r\('app\.color\.text'\)/);
  assert.match(strip, /if \(this\.day\.state === 'RECORDED' \|\| this\.day\.state === 'FUTURE_RECORDED'\) \{\s*Circle\(\)/);
  assert.match(strip, /\.fill\(\$r\('app\.color\.ink'\)\)/);
  assert.match(strip, /if \(this\.day\.selected\) return \$r\('app\.color\.ink'\)/);
  assert.match(strip, /new ChoiceFrame\(this\.day\.selected, RADIUS_FIELD, false, true,\s*\$r\('app\.color\.paper'\), \$r\('app\.color\.control'\), 0\.75, 0\.5, \$r\('app\.color\.ink_border_btn'\)\)/);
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
  assert.equal(dayTitleSegments('2026-11-04', T).join(' '), '11月4日 周三');
  assert.equal(dayTitleSegments(T, T).join(' '), '11月7日 周六 · 今天');
});

test('unrecorded history rows show muted back-filling text with no secondary note', () => {
  const row = historyRow(task());
  assert.deepEqual(row, {
    taskId: 't1', taskIndex: 0, name: '念佛', archivedTag: null,
    valueText: '补记', valueTag: null, valueTone: 'MUTED', reached: false, dropReachedTag: false,
    note: null, subNote: null, subHighlight: null, subTrail: null, backfill: true, offPlanReason: null,
    accessibilityText: '念佛，进度 0 圈，共 10 圈，未记录，目标 3,000 声',
  });
  assert.equal(historyRow(task(), true).valueText, '记录');
  assert.equal(historyRow(task(), false).valueText, '补记');
});

test('historyDayGroups splits recorded (including off-plan recorded), planned unrecorded and off-plan unrecorded', () => {
  const view = {
    date: '2026-11-05',
    freeDays: [],
    summary: { recorded: 1, total: 2, reached: 1, targeted: 1 },
    tasks: [
      task({ taskId: 'p1', name: '计划已记', planned: true, offPlanReason: null, actual: 3000, status: 'REACHED' }),
      task({ taskId: 'p2', name: '计划未记', planned: true, offPlanReason: null, actual: null, status: 'NOT_RECORDED' }),
      task({ taskId: 'o1', name: '暂停临时记', planned: false, offPlanReason: 'PAUSED', actual: 100, status: 'RECORDED' }),
      task({ taskId: 'o2', name: '暂停未记', planned: false, offPlanReason: 'PAUSED', actual: null, status: 'NOT_RECORDED' }),
    ],
  };
  const groups = history.historyDayGroups(view, '2026-11-05');
  assert.deepEqual(groups.recorded.map(r => r.taskId), ['p1', 'o1']);
  assert.deepEqual(groups.unrecorded.map(r => r.taskId), ['p2']);
  assert.deepEqual(groups.offPlan.map(r => r.taskId), ['o2']);
  assert.equal(groups.offPlanTitle, '已暂停 · 1 项');
  assert.equal(groups.allReached, true);
});

test('historyDayGroups splits recorded and unrecorded rows with a 4-item default limit and <=5 full expansion', () => {
  const makeRec = (i, status = 'REACHED') => task({ taskId: `r${i}`, name: `日课${i}`, actual: 100, status });
  const makeUnrec = i => task({ taskId: `u${i}`, name: `未记${i}`, actual: null, status: 'NOT_RECORDED' });
  const dayOf = (tasks, reached = 0, targeted = tasks.length) => ({
    date: '2026-11-06', tasks, freeDays: [], summary: { recorded: tasks.filter(t => t.actual !== null).length, total: tasks.length, reached, targeted },
  });

  // 5 项已记录：不折叠，未记录默认收起。
  const five = history.historyDayGroups(dayOf([makeRec(1), makeRec(2), makeRec(3), makeRec(4), makeRec(5), makeUnrec(1)], 5, 6), T);
  assert.deepEqual([five.recordedCount, five.collapsible, five.hiddenCount, five.defaultUnrecordedOpen], [5, false, 0, false]);
  assert.equal(history.visibleRecordedRows(five.recorded, false).length, 5);

  // 6 项已记录：默认展示前 4 条、折叠其余 2 项；展开后全展。
  const six = history.historyDayGroups(dayOf([makeRec(1), makeRec(2), makeRec(3), makeRec(4), makeRec(5), makeRec(6)], 6, 6), T);
  assert.deepEqual([six.recordedCount, six.collapsible, six.hiddenCount, six.allReached], [6, true, 2, true]);
  assert.equal(history.visibleRecordedRows(six.recorded, false).length, 4);
  assert.equal(history.visibleRecordedRows(six.recorded, true).length, 6);

  // 0 已记录：未记录同样默认收起（方案 1，保持清净统一）。
  const zero = history.historyDayGroups(dayOf([makeUnrec(1), makeUnrec(2)], 0, 2), T);
  assert.deepEqual([zero.recordedCount, zero.unrecorded.length, zero.defaultUnrecordedOpen], [0, 2, false]);

  // 长经名 + 达标数值时“已达标”自动下沉到第 2 行，中等及短名称保持同行。
  assert.equal(historyRow(task({ name: '观世音菩萨普门品', unit: '遍', actual: 108, status: 'REACHED' })).dropReachedTag, true);
  assert.equal(historyRow(task({ name: '截图·圆满念佛', unit: '声', actual: 500, status: 'REACHED' })).dropReachedTag, false);
  assert.equal(historyRow(task({ name: '大悲咒', unit: '遍', actual: 7, status: 'REACHED' })).dropReachedTag, false);
});

test('history lunar link joins lunar date and observance marks cleanly', () => {
  assert.equal(history.historyLunarText({ segments: [], line: '', lunar: '十月十五', marks: '十斋日', spoken: '' }), '十月十五 · 十斋日');
  assert.equal(history.historyLunarText({ segments: [], line: '', lunar: '十月十四', marks: null, spoken: '' }), '十月十四');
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

test('sequential history rows split left reading facts and right book coordinate without next-chapter prompts', () => {
  const sequence = {
    totalBooks: 1, progressChapters: 0, chapterCount: 3, nextChapter: 1, nextChapterTitle: '甲品',
    day: { startChapter: 3, quantity: 1, booksCompletedOnDay: 1 },
  };
  const row = historyRow(task({ kind: 'SEQUENTIAL', unit: '品', actual: 1, target: 1, status: 'REACHED', sequence }));
  assert.deepEqual([row.valueText, row.valueTag], ['1 品', '· 已达标']);
  assert.equal(Object.hasOwn(row, 'nameNote'), false);
  assert.equal(row.note, '第3品 · 读完一部 · 第 2 部 0 / 3');
  assert.deepEqual([row.subNote, row.subHighlight, row.subTrail], ['第3品', '读完一部', '第 2 部 0 / 3']);
  const partial = historyRow(task({ kind: 'SEQUENTIAL', unit: '品', actual: 5, target: null, status: 'RECORDED', sequence: {
    totalBooks: 0, progressChapters: 5, chapterCount: 13, nextChapter: 6, nextChapterTitle: '如来赞叹品',
    day: { startChapter: 1, quantity: 5, booksCompletedOnDay: 0 },
  } }));
  assert.equal(partial.note, '第1～5品 · 第 1 部 5 / 13');
  assert.deepEqual([partial.subNote, partial.subHighlight, partial.subTrail], ['第1～5品', null, '第 1 部 5 / 13']);
  const unrec = historyRow(task({ kind: 'SEQUENTIAL', unit: '品', sequence: { ...sequence, day: null } }));
  assert.deepEqual([unrec.note, unrec.subNote, unrec.subHighlight, unrec.subTrail], ['第 2 部 0 / 3', '第 2 部 0 / 3', null, null]);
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

test('first-mount history chrome stabilizes header width, date strip height and top spacer before async load finishes', () => {
  // 1) 首帧预览日期按默认日界算（凌晨 3 点前归前一天），保证月份与周条首帧即与加载后对齐。
  assert.equal(history.initialHistoryDate({ year: 2026, month: 12, day: 3, hour: 10 }), '2026-12-03');
  assert.equal(history.initialHistoryDate({ year: 2026, month: 12, day: 3, hour: 2 }), '2026-12-02');
  assert.equal(history.initialHistoryDate({ year: 2026, month: 12, day: 3, hour: 3 }), '2026-12-03');

  // 2) 首帧收起态顶栏估算包含状态栏安全区，并随封顶字号单调增长，不再硬编码为无安全区的 152。
  const base0 = history.historyTopChromeEstimate(0, 1);
  const base44 = history.historyTopChromeEstimate(44, 1);
  const large44 = history.historyTopChromeEstimate(44, 1.8);
  const capped44 = history.historyTopChromeEstimate(44, 1.5);
  assert.equal(base44 - base0, 44);
  assert.ok(base44 > 200 && base44 < 225, `expected realistic collapsed chrome height with 44vp status bar, got ${base44}`);
  assert.ok(large44 > base44);
  assert.equal(large44, capped44, 'chrome estimate caps scaling at CHROME_MAX_FONT_SCALE');

  // 3) 页面源码接线：HistoryPage 首帧用估算高度和预览日渲染页头与周条，且 DateStrip 空态仍保留等高占位。
  const page = readFileSync(new URL('../entry/src/main/ets/pages/history/HistoryPage.ets', import.meta.url), 'utf8');
  const strip = readFileSync(new URL('../entry/src/main/ets/pages/history/DateStrip.ets', import.meta.url), 'utf8');
  assert.match(page, /@Local topChromeHeight: number = historyTopChromeEstimate\(safeAreaSignal\.top, textScaleSignal\.fontScale\);/);
  assert.match(page, /@Local previewDate: string = initialHistoryDate\(new SystemClock\(\)\.localNow\(\)\);/);
  assert.match(page, /weekStrip\(this\.displayDate\(\), this\.displayToday\(\), this\.recordedDates\)\.monthTitle/);
  assert.match(page, /DateStrip\(\{\s*selected: this\.displayDate\(\),\s*today: this\.displayToday\(\),/);
  assert.match(strip, /ForEach\(WEEKDAY_NAMES,/, 'empty DateStrip still renders weekday header to avoid zero-height collapse');
  assert.match(strip, /\.constraintSize\(\{ minHeight: MIN_TOUCH \}\)\s*\.padding\(\{ top: 8, bottom: 8 \}\)\s*\.opacity\(0\)/,
    'empty DateStrip keeps a same-height placeholder row so handle and hairline never jump');
});
