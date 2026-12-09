import test from 'node:test';
import assert from 'node:assert/strict';
import { statsHeaderEstimate, statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';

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

test('only active tasks that reached their long goal offer a new goal and count in gold summary', () => {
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
  assert.equal(page.goldCount, 4);
  assert.equal(page.goldSummaryText, '已圆满 4 项');
  assert.equal(page.pondSummaryText, '8 项在修 · 1 项已归档');
  assert.deepEqual(page.archived.map(line => [line.taskId, line.stage, line.gold]), [['archived', 6, true]]);
  assert.deepEqual(page.archivedStages, [6]);
});

test('a large long goal is shown as a share, with the exact figures in words', () => {
  const page = statsPage(view({ recordedDays: 126, reachedDays: 98,
    tasks: [taskStats({ baseline: 120000, total: 425400, longGoal: 1000000, recordedDays: 126,
      yearAmounts: [{ year: 2025, amount: 177000 }, { year: 2026, amount: 128400 }], monthAmount: 15200 })] }));
  assert.equal(page.empty, false);
  assert.equal(page.goldCount, 0);
  assert.equal(page.goldSummaryText, '');
  assert.equal(page.daysText.map(p => p.text).join(''), '记录 126 天 · 全达标 98 天');
  assert.deepEqual(page.daysSegments.map(parts => parts.map(p => [p.text, p.strong])), [
    [['记录 ', false], ['126', true], [' 天 ·', false]],
    [['全达标 ', false], ['98', true], [' 天', false]],
  ]);
  const s = page.sections[0];
  assert.deepEqual([s.taskId, s.name, s.headNote, s.value, s.unit, s.reachedText], ['t1', '念佛', '', '425,400', '声', '']);
  assert.deepEqual([s.goal.progress, s.goal.reached], ['SHARE', false]);
  assert.equal(s.goal.heroSubText, '目标 1,000,000 声 · 42%');
  assert.equal(s.goal.baselineFooterText, '总累计含使用前 120,000 声');
  assert.deepEqual(s.goal.facts, ['已完成 42%', '含使用前 120,000 声']);
  assert.equal(s.goal.thisYearValue, '128,400 声');
  assert.equal(s.goal.thisMonthValue, '15,200 声');
  assert.equal(s.goal.recordedDaysText, '已记录 126 天');
  assert.deepEqual(s.goal.yearRows, [
    { year: 2026, label: '2026 年', value: '128,400 声' },
    { year: 2025, label: '2025 年', value: '177,000 声' },
  ]);
  assert.equal(s.goal.accessibility, '已完成 42%，累计 425,400 声，长期目标 1,000,000 声');
  assert.deepEqual([s.lotus.stage, s.lotus.gold, s.lotus.hasGoal], [3, false, true]);
  assert.ok(s.lotus.subProgress > 0.5 && s.lotus.subProgress < 0.7);
  assert.ok(Math.abs(s.lotus.totalGrowth - 0.4254) < 1e-6);
  assert.equal(s.sequence, null);
});

test('a goal of 30 or less is counted in units, and reaching it turns lotus stage 6 gold', () => {
  const row = statsPage(view({ tasks: [taskStats({ name: '普门品', unit: '遍', total: 18, longGoal: 30 })] })).sections[0];
  assert.deepEqual([row.goal.progress, row.goal.reached], ['COUNT', false]);
  assert.deepEqual(row.goal.facts, ['已完成 18 / 30 遍']);
  assert.equal(row.lotus.stage, 4);
  const done = statsPage(view({ tasks: [taskStats({ unit: '遍', total: 10368, longGoal: 10000 })] })).sections[0];
  assert.deepEqual([done.goal.reached, done.reachedText], [true, '已达长期目标，继续累计']);
  assert.deepEqual(done.lotus, { stage: 6, subProgress: 1, totalGrowth: 1, gold: true, hasGoal: true });
  const none = statsPage(view({ tasks: [taskStats({ total: 500, recordedDays: 20 })] })).sections[0];
  assert.deepEqual([none.goal.progress, none.goal.facts, none.headNote], ['NONE', [], '']);
  assert.deepEqual([none.lotus.stage, none.lotus.gold, none.lotus.hasGoal], [3, false, false]);
  assert.ok(none.lotus.subProgress > 0 && none.lotus.totalGrowth > 0.5);
});

test('a sequential detail shows books, current progress and every completion newest first', () => {
  const completions = [
    { book: 3, date: '2026-09-01' }, { book: 4, date: '2026-10-09' }, { book: 5, date: '2026-11-03' },
  ];
  const s = statsPage(view({ tasks: [reading({ baseline: 2, total: 5, longGoal: 10,
    sequence: sequenceStats({ newBooks: 3, completions }) })] })).sections[0];
  assert.deepEqual([s.headNote, s.value, s.unit], ['', '5', '部']);
  assert.deepEqual([s.sequence.split, s.sequence.goalText, s.sequence.reached], ['使用前 2 部 + 本应用 3 部', '已完成 5 / 10 部', false]);
  assert.deepEqual([s.sequence.firstOrdinal, s.sequence.circles, s.sequence.filled, s.sequence.windowText], [1, 28, 7, '']);
  assert.equal(s.sequence.detailHeading, '第 6 部 · 本轮进度');
  assert.equal(s.sequence.roundCountText, '7 / 28 品');
  assert.equal(s.sequence.roundRatio, 7 / 28);
  assert.equal(s.sequence.nextText, '续读 第8品 五百弟子受记品');
  assert.equal(s.sequence.detailProgressText, '7 / 28 品 · 续读 第8品 五百弟子受记品');
  assert.equal(s.sequence.accessibility, '第 6 部读到 7 / 28 品，续读 第8品 五百弟子受记品');
  assert.deepEqual(s.sequence.completions, [
    { book: '第 5 部', date: '11月3日 完成' }, { book: '第 4 部', date: '10月9日 完成' }, { book: '第 3 部', date: '9月1日 完成' },
  ]);
  assert.equal(s.goal, null);
  assert.deepEqual([s.lotus.stage, s.lotus.gold, s.lotus.hasGoal], [3, false, true]);
  assert.deepEqual(completions.map(c => c.book), [3, 4, 5], 'presentation must not reorder its input');
});

test('an 80-volume scripture shows the current ten volumes and uses its segment unit', () => {
  const s = statsPage(view({ tasks: [reading({ unit: '卷', sequence: sequenceStats({
    chapterCount: 80, progressChapters: 37, nextChapter: 38, nextChapterTitle: '第38卷',
  }) })] })).sections[0];
  assert.deepEqual([s.sequence.firstOrdinal, s.sequence.circles, s.sequence.filled, s.sequence.windowText], [31, 10, 7, '这一段：第31～40卷']);
  assert.equal(s.headNote, '');
  assert.equal(s.sequence.detailProgressText, '37 / 80 卷 · 续读 第38卷');
  assert.equal(s.sequence.accessibility, '第 1 部读到 37 / 80 卷，续读 第38卷');
});

test('zero baseline and no long goal omit their extra labels', () => {
  const s = statsPage(view({ tasks: [reading({ total: 2 })] })).sections[0];
  assert.equal(s.sequence.split, '本应用 2 部');
  assert.equal(s.sequence.goalText, '');
  assert.equal(s.sequence.reached, false);
  assert.equal(s.headNote, '');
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
  assert.equal(page.sections[0].lotus.stage, 6);
  for (const s of page.sections.slice(1)) {
    assert.equal(s.goal.reached, true);
    assert.equal(s.lotus.stage, 6);
  }
  assert.deepEqual(page.sections[2].goal.facts, ['已完成 30 / 30 遍', '含使用前 30 遍']);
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
  assert.equal(table.rows.length, 28);
  assert.deepEqual(table.rows[0].sourceSegments, ['顺序 2 ·', '固定 3 ·', '自由 4 ·', '合计 9']);
  assert.deepEqual(page.tables.map(t => t.scriptureId), ['diamond', 'old']);
});

test('archived rows keep their frozen lotus stage and archive note', () => {
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'active', archivedFrom: '2026-11-10' }),
    taskStats({ taskId: 'walk', name: '经行', unit: '圈', total: 3120, recordedDays: 300, archived: true, archivedFrom: '2026-11-05' }),
    reading({ taskId: 'books', total: 5, longGoal: 10, archived: true, archivedFrom: '2026-11-05' }),
    taskStats({ taskId: 'fixed', name: '普门品', unit: '遍', total: 10000, longGoal: 10000, archived: true, archivedFrom: '2026-11-05' }),
  ] }));
  assert.deepEqual(page.archived, [
    { taskId: 'walk', name: '经行', value: '3,120 圈', note: '11月5日起归档 · 未设长期目标', stage: 5, gold: false },
    { taskId: 'books', name: '法华经', value: '5 部', note: '11月5日起归档 · 长期目标 10 部', stage: 3, gold: false },
    { taskId: 'fixed', name: '普门品', value: '10,000 遍', note: '11月5日起归档 · 长期目标 10,000 遍', stage: 6, gold: true },
  ]);
  assert.deepEqual(page.archivedStages, [5, 3, 6]);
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

test('the explanation describes recorded days, reached days and both lotus modes', () => {
  const page = statsPage(view());
  assert.deepEqual(page.explanation.map(item => [item.term, item.text]), [
    ['记录天', '记了任一项日课或自由选品的一天。'],
    ['全达标天', '设了目标的日课全部达标的一天。不计连续天数。'],
    ['有长期目标的莲花', '按累计进度分六档开合，达标后玉瓣染淡金并定格。'],
    ['没设长期目标的莲花', '按记过的天数由花苞渐开至盛放，不转淡金。'],
  ]);
  assert.equal(page.explanationNote, '图只表示大概，准确数字看文字。');
});

test('after reaching a goal and setting a bigger one, the lotus stays stage 6 gold while words follow the new goal', () => {
  const page = statsPage(view({ tasks: [taskStats({ total: 12000, longGoal: 100000,
    yearAmounts: [{ year: 2026, amount: 12000 }], replacedGoals: [{ goal: 10000, totalOnReplacedDay: 10400 }] })] }));
  const s = page.sections[0];
  assert.deepEqual(s.lotus, { stage: 6, subProgress: 1, totalGrowth: 1, gold: true, hasGoal: true });
  assert.deepEqual([s.reachedText, s.newGoalAction, s.goal.facts], ['', false, ['已完成 12%']]);
  assert.equal(page.goldCount, 1);
  // 旧目标未达成即换掉不算圆满过
  const missed = statsPage(view({ tasks: [taskStats({ total: 12000, longGoal: 100000,
    yearAmounts: [{ year: 2026, amount: 12000 }], replacedGoals: [{ goal: 20000, totalOnReplacedDay: 11000 }] })] })).sections[0];
  assert.deepEqual([missed.lotus.stage, missed.lotus.gold, missed.lotus.hasGoal], [2, false, true]);
});

test('untargeted tasks open from bud (stage 1) to full bloom (stage 5) by recorded days and never turn gold', () => {
  const page = statsPage(view({ tasks: [
    taskStats({ taskId: 'bud', total: 0, recordedDays: 0 }),
    taskStats({ taskId: 'year', total: 6840, recordedDays: 400 }),
  ] }));
  assert.deepEqual(page.sections[0].lotus, { stage: 1, subProgress: 0, totalGrowth: 0, gold: false, hasGoal: false });
  assert.deepEqual(page.sections[1].lotus, { stage: 5, subProgress: 1, totalGrowth: 1, gold: false, hasGoal: false });
  assert.equal(page.goldCount, 0);
});

test('quantity details show this year and this month; sequential details do not', () => {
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

test('statsHeaderEstimate includes safeAreaTop and accounts for stacked large-font subtitle height', () => {
  const base0 = statsHeaderEstimate(0, 1);
  const base44 = statsHeaderEstimate(44, 1);
  const large44 = statsHeaderEstimate(44, 1.8);
  assert.equal(base44 - base0, 44);
  assert.ok(base44 >= 132 && base44 <= 152, `expected realistic stats header height with 44vp status bar, got ${base44}`);
  assert.ok(large44 > base44);
});
