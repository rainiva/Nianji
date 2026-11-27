import test from 'node:test';
import assert from 'node:assert/strict';
import { statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';
import { statsListRows, tableSourceNote } from '../entry/src/main/ets/presentation/StatsListRows.ts';

const task = (changes = {}) => ({ taskId: 't', name: '念佛', kind: 'COUNT', unit: '声', archived: false,
  archivedFrom: null, scriptureId: null, baseline: 0, total: 0, longGoal: null, sequence: null,
  recordedDays: 0, recordedDaysThisYear: 0, startAmount: 0, yearAmounts: [], monthAmount: 0, replacedGoals: [], ...changes });
const page = (tasks = [], scriptures = []) => statsPage({ year: 2026, recordedDays: 0, reachedDays: 0, tasks, scriptures });
const sequence = { chapterCount: 28, newBooks: 5, progressChapters: 7, nextChapter: 8, nextChapterTitle: '第8品', completions: [] };

test('quantity rows say how much of the long goal is done, in words', () => {
  const rows = statsListRows(page([
    task({ taskId: 'lotus', total: 425400, longGoal: 1000000 }),
    task({ taskId: 'row', unit: '遍', total: 18, longGoal: 30 }),
    task({ taskId: 'none', total: 500 }),
    task({ taskId: 'done', total: 100, longGoal: 100 }),
  ]));
  assert.deepEqual(rows.map(r => [r.key, r.value, r.note, r.noteGold]), [
    ['task:lotus', '425,400 声', '长期目标 1,000,000 声 · 已完成 42%', false],
    ['task:row', '18 遍', '已完成 18 / 30 遍', false],
    ['task:none', '500 声', '未设长期目标', false],
    ['task:done', '100 声', '已达长期目标，继续累计', true],
  ]);
  assert.ok(rows.every(row => !Object.hasOwn(row, 'lotusFilled')));
  // 达标只让说明与塔转金，数值仍用正文色（2026-11-22 用户选定：金色太多）。
  assert.ok(rows.every(row => !Object.hasOwn(row, 'valueGold')));
});

test('sequence rows retain book totals and progress, goal and reached notes', () => {
  const reading = changes => task({ kind: 'SEQUENTIAL', unit: '品', scriptureId: 's', sequence, total: 5, ...changes });
  const rows = statsListRows(page([reading({}), reading({ taskId: 'goal', longGoal: 10 }), reading({ taskId: 'done', longGoal: 5 })]));
  assert.deepEqual(rows.map(r => [r.value, r.note, r.noteGold]), [
    ['5 部', '第 6 部 · 7 / 28 品', false],
    ['5 部', '已完成 5 / 10 部', false],
    ['5 部', '已完成 5 / 5 部', true],
  ]);
});

test('fixed chapter context is exact; standalone tables then archive summary follow active task order', () => {
  const scripture = { scriptureId: 's', title: '法华经', segmentUnit: '品', freeInstances: 1, chapters: [] };
  const model = page([task({ taskId: 'fixed', fixedChapter: { scriptureTitle: '法华经', ordinal: 25, unit: '品' } }),
    task({ taskId: 'old', archived: true, archivedFrom: '2026-11-01' })], [scripture]);
  const before = JSON.stringify(model);
  assert.deepEqual(statsListRows(model).map(r => [r.kind, r.key, r.title, r.value, r.note]), [
    ['TASK', 'task:fixed', '念佛', '0 声', '法华经 第25品'],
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
    ['1 拜', '长期目标 31 拜 · 已完成 3%', false],
    ['12 遍', '华严经 第4卷 · 已完成 12 / 30 遍', false],
  ]);
});

test('multiple task and scripture rows retain model order without repeating an owned table', () => {
  const scripture = id => ({ scriptureId: id, title: id, segmentUnit: '品', freeInstances: 1, chapters: [] });
  const model = page([
    task({ taskId: 'z' }),
    task({ taskId: 'reading', kind: 'SEQUENTIAL', unit: '品', scriptureId: 'owned', sequence }),
    task({ taskId: 'a' }),
    task({ taskId: 'old-2', archived: true, archivedFrom: '2026-11-01' }),
    task({ taskId: 'old-1', archived: true, archivedFrom: '2026-11-02' }),
  ], [scripture('table-z'), scripture('owned'), scripture('table-a')]);
  const rows = statsListRows(model);
  assert.deepEqual(rows.map(row => row.key), [
    'task:z', 'task:reading', 'task:a', 'table:table-z', 'table:table-a', 'archived',
  ]);
  assert.equal(rows.at(-1).value, '2 项');
  assert.equal(model.sections[1].chapters.scriptureId, 'owned');
});

test('a share below one percent says so instead of showing zero', () => {
  const rows = statsListRows(page([task({ total: 50, longGoal: 100000 }), task({ taskId: 'zero', total: 0, longGoal: 100000 })]));
  assert.deepEqual(rows.map(r => r.note), ['长期目标 100,000 声 · 已完成不到 1%', '长期目标 100,000 声 · 已完成 0%']);
});

test('task rows carry their pagoda or sand heap; untargeted zero rows omit empty lotuses and mute text', () => {
  const rows = statsListRows(page([
    task({ taskId: 'goal', total: 500, longGoal: 1000, yearAmounts: [{ year: 2026, amount: 500 }] }),
    task({ taskId: 'goal-zero', total: 0, longGoal: 1000 }),
    task({ taskId: 'heap', total: 30, recordedDays: 3, recordedDaysThisYear: 3 }),
    task({ taskId: 'heap-zero', total: 0, recordedDays: 0 }),
    task({ taskId: 'seq-started', kind: 'SEQUENTIAL', unit: '品', scriptureId: 's2', total: 0, recordedDays: 1, recordedDaysThisYear: 1,
      sequence: { ...sequence, newBooks: 0, progressChapters: 2 } }),
    task({ taskId: 'old', archived: true, archivedFrom: '2026-01-01' }),
  ], [{ scriptureId: 's', title: '金刚经', segmentUnit: '分', freeInstances: 1, chapters: [] }]));
  assert.deepEqual(rows.map(r => [r.key, r.pagoda === null ? null : r.pagoda.kind, r.muted]), [
    ['task:goal', 'PAGODA', false],
    ['task:goal-zero', 'PAGODA', true],
    ['task:heap', 'HEAP', false],
    ['task:heap-zero', null, true],
    ['task:seq-started', 'HEAP', false],
    ['table:s', null, false],
    ['archived', null, true],
  ]);
  assert.equal(rows[0].pagoda.fill, 0.5);
});

test('standalone table note names only the sources actually recorded', () => {
  const table = rows => ({ scriptureId: 's', title: '法华经', unit: '品', note: '', rows });
  const row = (fixed, free) => ({ ordinal: '', title: '序品', sequential: 0, fixed, free, total: fixed + free });
  assert.equal(tableSourceNote(table([row(2, 0)])), '只有固定品');
  assert.equal(tableSourceNote(table([row(0, 3)])), '只有自由选品');
  assert.equal(tableSourceNote(table([row(2, 0), row(0, 1)])), '固定品与自由选品');
  assert.equal(tableSourceNote(table([row(0, 0)])), '固定品或自由选品');
});
