import test from 'node:test';
import assert from 'node:assert/strict';
import { statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';
import { statsListRows, STATS_NOTE_LOTUS_SIZE } from '../entry/src/main/ets/presentation/StatsListRows.ts';

const task = (changes = {}) => ({ taskId: 't', name: '念佛', kind: 'COUNT', unit: '声', archived: false,
  archivedFrom: null, scriptureId: null, baseline: 0, total: 0, longGoal: null, sequence: null, ...changes });
const page = (tasks = [], scriptures = []) => statsPage({ recordedDays: 0, reachedDays: 0, tasks, scriptures });
const sequence = { chapterCount: 28, newBooks: 5, progressChapters: 7, nextChapter: 8, nextChapterTitle: '第8品', completions: [] };

test('quantity rows carry inline lotus metadata only for large goals and exact completion notes', () => {
  const rows = statsListRows(page([
    task({ taskId: 'lotus', total: 425400, longGoal: 1000000 }),
    task({ taskId: 'row', unit: '遍', total: 18, longGoal: 30 }),
    task({ taskId: 'none', total: 500 }),
    task({ taskId: 'done', total: 100, longGoal: 100 }),
  ]));
  assert.deepEqual(rows.map(r => [r.key, r.value, r.note, r.lotusFilled, r.valueGold, r.noteGold]), [
    ['task:lotus', '425,400 声', '已填 45 / 108 瓣 · 长期目标 1,000,000 声', 45, false, false],
    ['task:row', '18 遍', '已完成 18 / 30 遍', null, false, false],
    ['task:none', '500 声', '未设长期目标', null, false, false],
    ['task:done', '100 声', '已达长期目标，继续累计', 108, true, true],
  ]);
});

test('sequence rows retain book totals and progress, goal and reached notes', () => {
  const reading = changes => task({ kind: 'SEQUENTIAL', unit: '品', scriptureId: 's', sequence, total: 5, ...changes });
  const rows = statsListRows(page([reading({}), reading({ taskId: 'goal', longGoal: 10 }), reading({ taskId: 'done', longGoal: 5 })]));
  assert.deepEqual(rows.map(r => [r.value, r.note, r.valueGold, r.noteGold, r.lotusFilled]), [
    ['5 部', '第 6 部 · 7 / 28 品', false, false, null],
    ['5 部', '已完成 5 / 10 部', false, false, null],
    ['5 部', '已完成 5 / 5 部', true, true, null],
  ]);
});

test('fixed chapter context is exact; standalone tables then archive summary follow active task order', () => {
  const scripture = { scriptureId: 's', title: '法华经', segmentUnit: '品', freeInstances: 1, chapters: [] };
  const model = page([task({ taskId: 'fixed', fixedChapter: { scriptureTitle: '法华经', ordinal: 25, unit: '品' } }),
    task({ taskId: 'old', archived: true, archivedFrom: '2026-11-01' })], [scripture]);
  const before = JSON.stringify(model);
  assert.deepEqual(statsListRows(model).map(r => [r.kind, r.key, r.title, r.value, r.note]), [
    ['TASK', 'task:fixed', '念佛', '0 声', '法华经 第 25 品'],
    ['TABLE', 'table:s', '法华经各品次数', '', '只有固定品与自由选品'],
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
  assert.deepEqual(rows.map(r => [r.value, r.note, r.lotusFilled, r.valueGold, r.noteGold]), [
    ['31 圈', '已达长期目标，继续累计', null, true, true],
    ['1 拜', '已填 3 / 108 瓣 · 长期目标 31 拜', 3, false, false],
    ['12 遍', '华严经 第 4 卷 · 已完成 12 / 30 遍', null, false, false],
  ]);
  assert.equal(STATS_NOTE_LOTUS_SIZE, 16);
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
