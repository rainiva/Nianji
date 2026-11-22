import test from 'node:test';
import assert from 'node:assert/strict';
import { statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';

const taskStats = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, archivedFrom: null, scriptureId: null,
  baseline: 0, total: 0, longGoal: null, sequence: null,
  recordedDays: 0, recordedDaysThisYear: 0, startAmount: 0, yearAmounts: [], monthAmount: 0, replacedGoals: [], ...changes,
});
const sequenceStats = (changes = {}) => ({
  chapterCount: 28, newBooks: 2, progressChapters: 7, nextChapter: 8, nextChapterTitle: '五百弟子受记品', completions: [], ...changes,
});
const view = (changes = {}) => ({ year: 2026, recordedDays: 0, reachedDays: 0, tasks: [], scriptures: [], ...changes });
const chapters = n => Array.from({ length: n }, (_, i) => ({ ordinal: i + 1, title: `第${i + 1}`, sequential: 1, fixed: 0, free: 0, total: 1 }));
const scripture = (id, title, unit = '品', rows = chapters(28)) => ({
  scriptureId: id, title, segmentUnit: unit, freeInstances: 0, chapters: rows,
});
const reading = (changes = {}) => taskStats({
  name: '法华经', kind: 'SEQUENTIAL', unit: '品', scriptureId: 'lotus', sequence: sequenceStats(), ...changes,
});

test('only active tasks that reached their long goal offer a new goal', () => {
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'count-done', total: 6, longGoal: 5 }),
    reading({ taskId: 'sequence-done', total: 5, longGoal: 5 }),
    taskStats({ taskId: 'fixed-done', scriptureId: 'lotus', unit: '遍', total: 10, longGoal: 10 }),
    taskStats({ taskId: 'count-pending', total: 4, longGoal: 5 }),
    reading({ taskId: 'sequence-pending', total: 4, longGoal: 5 }),
    taskStats({ taskId: 'count-no-goal', total: 100 }),
    reading({ taskId: 'sequence-no-goal', total: 100 }),
    taskStats({ taskId: 'scheduled', total: 5, longGoal: 5, archivedFrom: '2026-11-10' }),
    taskStats({ taskId: 'archived', total: 5, longGoal: 5, archived: true, archivedFrom: '2026-11-05' }),
  ] }));
  assert.deepEqual(page.sections.map(section => [section.taskId, section.newGoalAction]), [
    ['count-done', true], ['sequence-done', true], ['fixed-done', true],
    ['count-pending', false], ['sequence-pending', false],
    ['count-no-goal', false], ['sequence-no-goal', false], ['scheduled', true],
  ]);
  assert.deepEqual(page.archived.map(line => line.taskId), ['archived']);
});

test('a large long goal is shown as a share, with the exact figures in words', () => {
  const page = statsPage(view({ recordedDays: 126, reachedDays: 98,
    tasks: [taskStats({ baseline: 120000, total: 425400, longGoal: 1000000 })] }));
  assert.equal(page.empty, false);
  assert.equal(page.daysText.map(p => p.text).join(''), '记录 126 天 · 达标 98 天');
  assert.deepEqual(page.daysSegments.map(parts => parts.map(p => [p.text, p.strong])), [
    [['记录 ', false], ['126', true], [' 天 ·', false]],
    [['达标 ', false], ['98', true], [' 天', false]],
  ]);
  const s = page.sections[0];
  assert.deepEqual([s.taskId, s.name, s.headNote, s.value, s.unit, s.reachedText], ['t1', '念佛', '长期目标 1,000,000 声', '425,400', '声', '']);
  assert.deepEqual([s.goal.progress, s.goal.reached], ['SHARE', false]);
  assert.deepEqual(s.goal.facts, ['已完成 42%', '含使用前 120,000 声']);
  assert.equal(s.goal.accessibility, '已完成 42%，累计 425,400 声，长期目标 1,000,000 声');
  assert.equal(s.sequence, null);
});

test('a goal of 30 or less is counted in units, and reaching it turns gold', () => {
  const row = statsPage(view({ tasks: [taskStats({ name: '普门品', unit: '遍', total: 18, longGoal: 30 })] })).sections[0];
  assert.deepEqual([row.goal.progress, row.goal.reached], ['COUNT', false]);
  assert.deepEqual(row.goal.facts, ['已完成 18 / 30 遍']);
  assert.equal(row.goal.accessibility, '已完成 18 / 30 遍，累计 18 遍，长期目标 30 遍');
  const done = statsPage(view({ tasks: [taskStats({ unit: '遍', total: 10368, longGoal: 10000 })] })).sections[0];
  assert.deepEqual([done.goal.reached, done.reachedText], [true, '已达长期目标，继续累计']);
  const none = statsPage(view({ tasks: [taskStats({ total: 500 })] })).sections[0];
  assert.deepEqual([none.goal.progress, none.goal.facts, none.headNote], ['NONE', [], '']);
  assert.deepEqual([none.goal.reached, none.goal.accessibility], [false, '']);
});

test('a sequential detail shows books, current progress and every completion newest first', () => {
  const completions = [
    { book: 3, date: '2026-09-01' }, { book: 4, date: '2026-10-09' }, { book: 5, date: '2026-11-03' },
  ];
  const s = statsPage(view({ tasks: [reading({ baseline: 2, total: 5, longGoal: 10,
    sequence: sequenceStats({ newBooks: 3, completions }) })] })).sections[0];
  assert.deepEqual([s.headNote, s.value, s.unit], ['顺序通读 · 28 品 · 长期目标 10 部', '5', '部']);
  assert.deepEqual([s.sequence.split, s.sequence.goalText, s.sequence.reached], ['使用前 2 部 + 本应用 3 部', '已完成 5 / 10 部', false]);
  assert.deepEqual([s.sequence.firstOrdinal, s.sequence.circles, s.sequence.filled, s.sequence.windowText], [1, 28, 7, '']);
  assert.equal(s.sequence.detailHeading, '第 6 部 · 本轮进度');
  assert.equal(s.sequence.detailProgressText, '7 / 28 品 · 下次第8品 五百弟子受记品');
  assert.equal(s.sequence.accessibility, '第 6 部读到 7 / 28 品，下次第8品 五百弟子受记品');
  assert.deepEqual(s.sequence.completions, [
    { book: '第 5 部', date: '11月3日 完成' }, { book: '第 4 部', date: '10月9日 完成' }, { book: '第 3 部', date: '9月1日 完成' },
  ]);
  assert.equal(s.goal, null);
  assert.deepEqual(completions.map(c => c.book), [3, 4, 5], 'presentation must not reorder its input');
});

test('an 80-volume scripture shows the current ten volumes and uses its segment unit', () => {
  const s = statsPage(view({ tasks: [reading({ unit: '卷', sequence: sequenceStats({
    chapterCount: 80, progressChapters: 37, nextChapter: 38, nextChapterTitle: '第38卷',
  }) })] })).sections[0];
  assert.deepEqual([s.sequence.firstOrdinal, s.sequence.circles, s.sequence.filled, s.sequence.windowText], [31, 10, 7, '这一段：第31～40卷']);
  assert.equal(s.headNote, '顺序通读 · 80 卷');
  assert.equal(s.sequence.detailProgressText, '37 / 80 卷 · 下次第38卷');
  assert.equal(s.sequence.accessibility, '第 1 部读到 37 / 80 卷，下次第38卷');
});

test('zero baseline and no long goal omit their extra labels', () => {
  const s = statsPage(view({ tasks: [reading({ total: 2 })] })).sections[0];
  assert.equal(s.sequence.split, '本应用 2 部');
  assert.equal(s.sequence.goalText, '');
  assert.equal(s.sequence.reached, false);
  assert.equal(s.headNote, '顺序通读 · 28 品');
  assert.equal(s.reachedText, '');
});

test('baseline alone can reach both book and quantity long goals', () => {
  const page = statsPage(view({ tasks: [
    reading({ baseline: 10, total: 10, longGoal: 10, sequence: sequenceStats({ newBooks: 0, progressChapters: 0, nextChapter: 1, nextChapterTitle: '第1品' }) }),
    taskStats({ taskId: 'count', baseline: 10000, total: 10000, longGoal: 10000 }),
    taskStats({ taskId: 'row', unit: '遍', baseline: 30, total: 30, longGoal: 30 }),
  ] }));
  assert.equal(page.sections[0].sequence.reached, true);
  assert.equal(page.sections[0].reachedText, '已达长期目标，继续累计');
  assert.equal(page.sections[0].sequence.goalText, '已完成 10 / 10 部');
  assert.equal(page.sections[0].sequence.detailHeading, '第 11 部 · 本轮进度');
  assert.equal(page.sections[0].sequence.detailProgressText, '0 / 28 品 · 下次第1品');
  for (const s of page.sections.slice(1)) {
    assert.equal(s.goal.reached, true);
    assert.equal(s.reachedText, '已达长期目标，继续累计');
  }
  assert.deepEqual(page.sections[2].goal.facts, ['已完成 30 / 30 遍', '含使用前 30 遍']);
});

test('completion history is complete for empty, short and long histories', () => {
  for (const count of [0, 1, 2, 3, 108]) {
    const completions = Array.from({ length: count }, (_, i) => ({ book: i + 1, date: '2026-11-03' }));
    const s = statsPage(view({ tasks: [reading({ sequence: sequenceStats({ completions }) })] })).sections[0].sequence;
    assert.deepEqual(s.completions, Array.from({ length: count }, (_, i) => ({
      book: `第 ${count - i} 部`, date: '11月3日 完成',
    })));
  }
});

test('chapter tables attach only to the first active sequential task of each scripture', () => {
  const rows = chapters(28);
  rows[27] = { ordinal: 28, title: '普贤菩萨劝发品', sequential: 0, fixed: 0, free: 0, total: 0 };
  rows[0] = { ordinal: 1, title: '序品', sequential: 2, fixed: 3, free: 4, total: 9 };
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'fixed', scriptureId: 'lotus' }), reading(), reading({ taskId: 'second' }),
    taskStats({ taskId: 'diamond-fixed', scriptureId: 'diamond' }),
    reading({ taskId: 'archived', scriptureId: 'old', archived: true, archivedFrom: '2026-11-05' }),
  ], scriptures: [scripture('lotus', '法华经', '品', rows), scripture('diamond', '金刚经'), scripture('old', '旧经', '卷')] }));
  assert.deepEqual(page.sections.map(s => s.taskId), ['fixed', 't1', 'second', 'diamond-fixed']);
  assert.equal(page.sections[0].chapters, null);
  const table = page.sections[1].chapters;
  assert.equal(table.scriptureId, 'lotus');
  assert.equal(table.title, '法华经各品次数');
  assert.equal(table.unit, '品');
  assert.equal(table.note, '三种来源分开统计，仅作参考，不能折算成完整部数；不含使用前的部数。');
  assert.equal(table.rows.length, 28);
  assert.deepEqual(table.rows[0], {
    ordinal: '第1品', title: '序品', sequential: 2, fixed: 3, free: 4, total: 9,
    sourceSegments: ['顺序 2 ·', '固定 3 ·', '自由 4 ·', '合计 9'],
  });
  assert.deepEqual(table.rows[27], {
    ordinal: '第28品', title: '普贤菩萨劝发品', sequential: 0, fixed: 0, free: 0, total: 0,
    sourceSegments: ['顺序 0 ·', '固定 0 ·', '自由 0 ·', '合计 0'],
  });
  assert.equal(page.sections[2].chapters, null);
  assert.equal(page.sections[3].chapters, null);
  assert.deepEqual(page.tables.map(t => t.scriptureId), ['diamond', 'old']);
  assert.equal(page.tables[1].title, '旧经各卷次数');
  assert.equal(page.tables[1].unit, '卷');
  assert.equal(page.tables[1].rows[0].ordinal, '第1卷');
});

test('archived rows show quantity or books and the exact archive and goal notes', () => {
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'active', archivedFrom: '2026-11-10' }),
    taskStats({ taskId: 'walk', name: '经行', unit: '圈', total: 3120, archived: true, archivedFrom: '2026-11-05' }),
    reading({ taskId: 'books', total: 5, longGoal: 10, archived: true, archivedFrom: '2026-11-05' }),
    taskStats({ taskId: 'fixed', name: '普门品', unit: '遍', total: 500, longGoal: 10000, archived: true, archivedFrom: '2026-11-05' }),
  ] }));
  assert.deepEqual(page.sections.map(s => s.taskId), ['active']);
  assert.deepEqual(page.archived, [
    { taskId: 'walk', name: '经行', value: '3,120 圈', note: '11月5日起归档 · 未设长期目标' },
    { taskId: 'books', name: '法华经', value: '5 部', note: '11月5日起归档 · 长期目标 10 部' },
    { taskId: 'fixed', name: '普门品', value: '500 遍', note: '11月5日起归档 · 长期目标 10,000 遍' },
  ]);
});

test('empty means neither tasks nor scripture counts exist', () => {
  const empty = statsPage(view());
  assert.equal(empty.empty, true);
  assert.deepEqual([empty.sections, empty.tables, empty.archived], [[], [], []]);
  assert.equal(statsPage(view({ tasks: [taskStats()] })).empty, false);
  const freeOnly = statsPage(view({ scriptures: [scripture('free', '自由选品经')] }));
  assert.equal(freeOnly.empty, false);
  assert.equal(freeOnly.tables.length, 1);
  assert.equal(statsPage(view({ tasks: [taskStats({ archived: true, archivedFrom: '2026-11-05' })] })).empty, false);
});

// ⓘ 气泡分条：每条一个名称加一句解释，末尾一句提醒；文字精简过（2026-11-22 用户选定，原为四段连排太密）。
test('the explanation is a short list of terms, then one closing note', () => {
  const page = statsPage(view());
  assert.deepEqual(page.explanation.map(item => [item.term, item.text]), [
    ['记录天', '记了任一项日课或自由选品的一天。'],
    ['达标天', '设了目标的日课全部达标的一天。不计连续天数。'],
    ['塔', '设了长期目标的日课。按完成比例填沙，填满转金。'],
    ['沙堆', '没设长期目标的日课。按记过的天数长高，三年到顶，各项不比大小。'],
  ]);
  assert.equal(page.explanationNote, '图只表示大概，准确数字看文字。');
});

test('a quantity baseline without a long goal remains visible without a figure', () => {
  const s = statsPage(view({ tasks: [taskStats({ baseline: 120000, total: 120000 })] })).sections[0];
  assert.equal(s.value, '120,000');
  assert.equal(s.goal.progress, 'NONE');
  assert.deepEqual(s.goal.facts, ['含使用前 120,000 声']);
  assert.equal(s.goal.accessibility, '');
});

// 莲座塔的图形模型（实施计划第 4 步）：设了长期目标的画塔，没设的画沙堆；只表示大概，文字另写。
const pagodaOf = (task, year = 2026) => statsPage(view({ year, tasks: [taskStats(task)] })).sections[0].pagoda;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('a task with a long goal is a pagoda filled by share, with year layers and the start-of-year height', () => {
  const p = pagodaOf({ baseline: 2000, total: 38260, longGoal: 100000, startAmount: 2000,
    yearAmounts: [{ year: 2025, amount: 22000 }, { year: 2026, amount: 14260 }] });
  assert.equal(p.kind, 'PAGODA');
  close(p.fill, 0.3826);
  close(p.startFill, 0.24);
  assert.deepEqual([p.gold, p.startGold], [false, false]);
  assert.deepEqual(p.layers.map(layer => layer.year), [null, 2025, 2026]);
  close(p.layers[2].to, 0.3826);
});

test('a pagoda that reached its goal is gold; reached this year it starts below full, reached earlier it starts gold', () => {
  const thisYear = pagodaOf({ total: 10400, longGoal: 10000, yearAmounts: [{ year: 2025, amount: 6000 }, { year: 2026, amount: 4400 }] });
  assert.deepEqual([thisYear.kind, thisYear.fill, thisYear.gold, thisYear.startGold], ['PAGODA', 1, true, false]);
  close(thisYear.startFill, 0.6);
  const earlier = pagodaOf({ total: 12000, longGoal: 10000, yearAmounts: [{ year: 2025, amount: 11000 }, { year: 2026, amount: 1000 }] });
  assert.deepEqual([earlier.fill, earlier.startFill, earlier.gold, earlier.startGold], [1, 1, true, true]);
  // 圆满后铺满整座塔：各层按总量分。
  close(earlier.layers.at(-1).to, 1);
  close(earlier.layers[0].to, 11000 / 12000);
});

test('after reaching a goal and setting a bigger one, the pagoda stays gold while the words follow the new goal', () => {
  const page = statsPage(view({ tasks: [taskStats({ total: 12000, longGoal: 100000,
    yearAmounts: [{ year: 2026, amount: 12000 }], replacedGoals: [{ goal: 10000, totalOnReplacedDay: 10400 }] })] }));
  const s = page.sections[0];
  assert.deepEqual([s.pagoda.kind, s.pagoda.fill, s.pagoda.gold, s.pagoda.startGold], ['PAGODA', 1, true, true]);
  assert.deepEqual([s.reachedText, s.newGoalAction, s.goal.facts], ['', false, ['已完成 12%']]);
  // 旧目标没达到就换掉的，不算圆满过。
  const missed = pagodaOf({ total: 12000, longGoal: 100000, yearAmounts: [{ year: 2026, amount: 12000 }],
    replacedGoals: [{ goal: 20000, totalOnReplacedDay: 11000 }] });
  assert.equal(missed.gold, false);
  close(missed.fill, 0.12);
});

test('a task without a long goal is a sand heap that grows by recorded days and is never gold', () => {
  const p = pagodaOf({ total: 6840, recordedDays: 400, recordedDaysThisYear: 35, yearAmounts: [{ year: 2026, amount: 6840 }] });
  assert.deepEqual([p.kind, p.gold, p.startGold, p.layers], ['HEAP', false, false, []]);
  assert.ok(p.fill > p.startFill && p.startFill > 0);
  const none = pagodaOf({ total: 0 });
  assert.deepEqual([none.kind, none.fill, none.startFill], ['HEAP', 0, 0]);
});

test('a sequential reading with a part goal is a pagoda counted in chapters; without one it is a sand heap', () => {
  const s = statsPage(view({ tasks: [reading({ baseline: 1, total: 3, longGoal: 10, startAmount: 11,
    sequence: sequenceStats({ chapterCount: 8, progressChapters: 2 }),
    yearAmounts: [{ year: 2025, amount: 5 }, { year: 2026, amount: 10 }] })] })).sections[0].pagoda;
  assert.equal(s.kind, 'PAGODA');
  close(s.fill, (3 + 2 / 8) / 10);
  close(s.startFill, 16 / 80);
  assert.deepEqual(s.layers.map(layer => layer.year), [null, 2025, 2026]);
  const heap = statsPage(view({ tasks: [reading({ total: 3, recordedDays: 20, recordedDaysThisYear: 20 })] })).sections[0].pagoda;
  assert.deepEqual([heap.kind, heap.startFill], ['HEAP', 0]);
});

test('quantity details show this year and this month; sequential details and list rows do not', () => {
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'goal', total: 13260, longGoal: 100000,
      yearAmounts: [{ year: 2025, amount: 1000 }, { year: 2026, amount: 12260 }], monthAmount: 1500 }),
    taskStats({ taskId: 'none', total: 30, yearAmounts: [{ year: 2025, amount: 30 }] }),
    reading({ taskId: 'read', yearAmounts: [{ year: 2026, amount: 40 }], monthAmount: 8 }),
  ] }));
  assert.equal(page.sections[0].goal.periodText, '本年 12,260 声 · 本月 1,500 声');
  assert.equal(page.sections[1].goal.periodText, '本年 0 声 · 本月 0 声');
  assert.equal(page.sections[2].goal, null);
  assert.ok(!page.sections[0].goal.facts.some(fact => fact.includes('本年')));
});

// 详情页沙堆下面一行小字；塔没有（2026-11-22 用户选定）。
test('only a sand heap carries the note under it in the detail page', () => {
  const page = statsPage(view({ tasks: [taskStats({ taskId: 'heap', total: 6840, recordedDays: 400 }),
    taskStats({ taskId: 'goal', total: 12000, longGoal: 100000, yearAmounts: [{ year: 2026, amount: 12000 }] })] }));
  const [heap, goal] = page.sections;
  assert.equal(heap.pagoda.kind, 'HEAP');
  assert.equal(heap.heapNote, '沙堆按记过的天数长，与每天记多少无关。设了长期目标后改画塔。');
  assert.equal(goal.pagoda.kind, 'PAGODA');
  assert.equal(goal.heapNote, null);
});
