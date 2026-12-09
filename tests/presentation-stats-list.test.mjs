import test from 'node:test';
import assert from 'node:assert/strict';
import { statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';
import { statsListRows, tableSourceNote } from '../entry/src/main/ets/presentation/StatsListRows.ts';

const task = (changes = {}) => ({ taskId: 't', name: '念佛', kind: 'COUNT', unit: '声', archived: false,
  archivedFrom: null, scriptureId: null, baseline: 0, total: 0, longGoal: null, sequence: null,
  recordedDays: 0, recordedDaysThisYear: 0, startAmount: 0, yearAmounts: [], monthAmount: 0, replacedGoals: [], ...changes });
const page = (tasks = [], scriptures = []) => statsPage({ year: 2026, recordedDays: 0, reachedDays: 0, tasks, scriptures });
const sequence = { chapterCount: 28, newBooks: 5, progressChapters: 7, nextChapter: 8, nextChapterTitle: '第8品', completions: [] };

test('quantity rows say goal progress or recorded days in words and keep values non-gold', () => {
  const rows = statsListRows(page([
    task({ taskId: 'lotus', total: 425400, longGoal: 1000000 }),
    task({ taskId: 'row', unit: '遍', total: 18, longGoal: 30 }),
    task({ taskId: 'none', total: 500, recordedDays: 24 }),
    task({ taskId: 'done', total: 100, longGoal: 100 }),
  ]));
  assert.deepEqual(rows.map(r => [r.key, r.value, r.note, r.noteGold, r.noteGoldTag]), [
    ['task:lotus', '425,400 声', '目标 1,000,000 声 · 42%', false, ''],
    ['task:row', '18 遍', '已完成 18 / 30 遍', false, ''],
    ['task:none', '500 声', '记过 24 天', false, ''],
    ['task:done', '100 声', '已达长期目标，继续累计', true, ''],
  ]);
  assert.ok(rows.every(row => !Object.hasOwn(row, 'pagoda')));
  assert.ok(rows.every(row => !Object.hasOwn(row, 'valueGold')));
});

test('sequence rows retain book totals and progress, goal and reached notes', () => {
  const reading = changes => task({ kind: 'SEQUENTIAL', unit: '品', scriptureId: 's', sequence, total: 5, ...changes });
  const rows = statsListRows(page([reading({}), reading({ taskId: 'goal', longGoal: 10 }), reading({ taskId: 'done', longGoal: 5 })]));
  assert.deepEqual(rows.map(r => [r.value, r.note, r.noteGold, r.noteGoldTag]), [
    ['5 部', '第 6 部 · 7 / 28 品', false, ''],
    ['5 部', '目标 10 部 · 第 6 部 7 / 28', false, ''],
    ['5 部', '已达长期目标，继续累计', true, ''],
  ]);
});

test('fixed chapter context is exact; standalone tables then archive summary follow active task order', () => {
  const scripture = { scriptureId: 's', title: '法华经', segmentUnit: '品', freeInstances: 1, chapters: [] };
  const model = page([task({ taskId: 'fixed', recordedDays: 5, fixedChapter: { scriptureTitle: '法华经', ordinal: 25, unit: '品' } }),
    task({ taskId: 'old', archived: true, archivedFrom: '2026-11-01' })], [scripture]);
  const before = JSON.stringify(model);
  assert.deepEqual(statsListRows(model).map(r => [r.kind, r.key, r.title, r.value, r.note]), [
    ['TASK', 'task:fixed', '念佛', '0 声', '法华经 第25品 · 记过 5 天'],
    ['TABLE', 'table:s', '法华经各品次数', '', '固定品或自由选品'],
    ['ARCHIVED', 'archived', '已归档', '1 项', ''],
  ]);
  assert.equal(JSON.stringify(model), before);
  const rows = statsListRows(model);
  assert.deepEqual(rows.map(r => [r.taskId, r.scriptureId]), [['fixed', ''], ['', 's'], ['', '']]);
  assert.deepEqual(statsListRows(page()), []);
});

test('goal boundaries, over-goal totals and custom units retain one source of progress truth', () => {
  const rows = statsListRows(page([
    task({ taskId: 'small-done', unit: '圈', total: 31, longGoal: 30 }),
    task({ taskId: 'first-lotus', unit: '拜', total: 1, longGoal: 31 }),
    task({ taskId: 'fixed-goal', unit: '遍', total: 12, longGoal: 30,
      fixedChapter: { scriptureTitle: '华严经', ordinal: 4, unit: '卷' } }),
  ]));
  assert.deepEqual(rows.map(r => [r.value, r.note, r.noteGold]), [
    ['31 圈', '已达长期目标，继续累计', true],
    ['1 拜', '目标 31 拜 · 3%', false],
    ['12 遍', '华严经 第4卷 · 已完成 12 / 30 遍', false],
  ]);
});

test('zero progress task rows are muted while started sequential tasks stay normal', () => {
  const rows = statsListRows(page([
    task({ taskId: 'goal', total: 500, longGoal: 1000 }),
    task({ taskId: 'goal-zero', total: 0, longGoal: 1000 }),
    task({ taskId: 'no-goal-zero', total: 0, recordedDays: 0 }),
    task({ taskId: 'seq-started', kind: 'SEQUENTIAL', unit: '品', scriptureId: 's2', total: 0, recordedDays: 1,
      sequence: { ...sequence, newBooks: 0, progressChapters: 2 } }),
    task({ taskId: 'old', archived: true, archivedFrom: '2026-01-01' }),
  ], [{ scriptureId: 's', title: '金刚经', segmentUnit: '分', freeInstances: 1, chapters: [] }]));
  assert.deepEqual(rows.map(r => [r.key, r.muted]), [
    ['task:goal', false],
    ['task:goal-zero', true],
    ['task:no-goal-zero', true],
    ['task:seq-started', false],
    ['table:s', false],
    ['archived', true],
  ]);
});

test('a share below one percent says so instead of showing zero', () => {
  const rows = statsListRows(page([task({ total: 50, longGoal: 100000 }), task({ taskId: 'zero', total: 0, longGoal: 100000 })]));
  assert.deepEqual(rows.map(r => r.note), ['目标 100,000 声 · 不到 1%', '目标 100,000 声 · 0%']);
});

test('previously reached tasks carry a gold 曾圆满 tag so active gold rows reconcile with header goldCount', () => {
  const model = page([
    task({ taskId: 're-aimed', total: 73400, longGoal: 100000, replacedGoals: [{ goal: 50000, totalOnReplacedDay: 51000 }] }),
    task({ taskId: 'done', total: 51000, longGoal: 50000 }),
    task({ taskId: 'pending', total: 422, longGoal: 1080 }),
  ]);
  const rows = statsListRows(model);
  assert.equal(model.goldCount, 2);
  assert.equal(rows.filter(r => r.noteGold || r.noteGoldTag !== '').length, model.goldCount);
  assert.deepEqual(rows.map(r => [r.key, r.note, r.noteGold, r.noteGoldTag]), [
    ['task:re-aimed', '目标 100,000 声 · 73%', false, '曾圆满'],
    ['task:done', '已达长期目标，继续累计', true, ''],
    ['task:pending', '目标 1,080 声 · 39%', false, ''],
  ]);
  assert.equal(model.pondLotuses[0].noteGoldTag, '曾圆满');
  assert.equal(model.pondLotuses[1].noteGoldTag, '');
});

test('standalone table note names only the sources actually recorded', () => {
  const table = rows => ({ scriptureId: 's', title: '法华经', unit: '品', note: '', rows });
  const row = (fixed, free) => ({ ordinal: '', title: '序品', sequential: 0, fixed, free, total: fixed + free });
  assert.equal(tableSourceNote(table([row(2, 0)])), '只有固定品');
  assert.equal(tableSourceNote(table([row(0, 3)])), '只有自由选品');
  assert.equal(tableSourceNote(table([row(2, 0), row(0, 1)])), '固定品与自由选品');
  assert.equal(tableSourceNote(table([row(0, 0)])), '固定品或自由选品');
});
