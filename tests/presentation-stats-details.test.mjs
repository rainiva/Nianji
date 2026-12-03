import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterRowKey, statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';
import { statsTaskDetail, statsTableDetail } from '../entry/src/main/ets/presentation/StatsDetails.ts';

const count = (taskId, changes = {}) => ({ taskId, name: taskId, kind: 'COUNT', unit: '声',
  archived: false, archivedFrom: null, scriptureId: null, baseline: 0, total: 0,
  longGoal: null, sequence: null,
  recordedDays: 0, recordedDaysThisYear: 0, startAmount: 0, yearAmounts: [], monthAmount: 0, replacedGoals: [], ...changes });
const scripture = id => ({ scriptureId: id, title: id, segmentUnit: '品', freeInstances: 0, chapters: [] });
const view = (tasks, scriptures = []) => ({ year: 2026, recordedDays: 0, reachedDays: 0, tasks, scriptures });

test('detail selection uses stable ids and never falls back to another task or table', () => {
  const model = statsPage(view([count('first'), count('second'),
    count('archived', { archived: true, archivedFrom: '2026-11-01' })], [scripture('s1'), scripture('s2')]));
  assert.strictEqual(statsTaskDetail(model, 'second'), model.sections[1]);
  assert.equal(statsTaskDetail(model, 'archived'), null);
  assert.equal(statsTaskDetail(model, 'missing'), null);
  assert.equal(statsTaskDetail(model, ''), null);
  assert.strictEqual(statsTableDetail(model, 's2'), model.tables[1]);
  assert.equal(statsTableDetail(model, 'missing'), null);
  assert.equal(statsTableDetail(model, ''), null);
});

test('sequence detail has round heading and exact progress, preserving every completion', () => {
  const completions = [1, 2, 3].map(book => ({ book, date: `2026-11-0${book}` }));
  const model = statsPage(view([count('reading', { kind: 'SEQUENTIAL', unit: '品',
    total: 5, baseline: 2, scriptureId: 'sutra', sequence: { chapterCount: 28, newBooks: 3,
      progressChapters: 7, nextChapter: 8, nextChapterTitle: '五百弟子受记品', completions } })], [scripture('sutra')]));
  const section = statsTaskDetail(model, 'reading');
  assert.equal(section.sequence.detailHeading, '第 6 部 · 本轮进度');
  assert.equal(section.sequence.detailProgressText, '7 / 28 品 · 续读 第8品 五百弟子受记品');
  assert.equal(section.chapters.sectionHeading, '各品次数');
  assert.equal(section.sequence.completions.length, 3);
  assert.equal(section.sequence.split, '使用前 2 部 + 本应用 3 部');
  assert.equal(section.chapters.scriptureId, 'sutra');
  assert.strictEqual(statsTableDetail(model, 'sutra'), section.chapters,
    'an open table remains available when a new sequential task becomes its owner');
});

test('each sequential detail includes its scripture table without changing overview ownership', () => {
  const sequence = { chapterCount: 28, newBooks: 0, progressChapters: 0,
    nextChapter: 1, nextChapterTitle: '序品', completions: [] };
  const model = statsPage(view(['first', 'second'].map(id => count(id, {
    kind: 'SEQUENTIAL', unit: '品', scriptureId: 'sutra', sequence,
  })), [scripture('sutra')]));
  const second = statsTaskDetail(model, 'second');
  assert.strictEqual(second.chapters, model.sections[0].chapters);
  assert.equal(second.taskId, 'second');
  assert.equal(model.sections[1].chapters, null, 'overview still renders the table only once');
});

test('chapterRowKey is unique for default-named chapters and changes when any count changes', () => {
  const chapters = Array.from({ length: 28 }, (_, i) => ({
    ordinal: i + 1, title: `第${i + 1}品`, sequential: 0, fixed: 0, free: 0, total: 0,
  }));
  const model = statsPage(view([], [{ scriptureId: 'lotus', title: '法华经', segmentUnit: '品', freeInstances: 0, chapters }]));
  const rows = model.tables[0].rows;
  assert.ok(rows.every(row => row.ordinal === ''));
  const keys = rows.map((row, index) => chapterRowKey(row, index));
  assert.equal(new Set(keys).size, 28);
  const base = rows[0];
  const baseKey = chapterRowKey(base, 0);
  for (const field of ['sequential', 'fixed', 'free', 'total']) {
    assert.notEqual(chapterRowKey({ ...base, [field]: 1 }, 0), baseKey, `key must change with ${field}`);
  }
});

test('chapter rows provide rule-4 wrapped segments with grouped numbers for large font', () => {
  const model = statsPage(view([], [{
    scriptureId: 'lotus', title: '法华经', segmentUnit: '品', freeInstances: 0,
    chapters: [{ ordinal: 1, title: '序品', sequential: 1200, fixed: 0, free: 2, total: 1202 }],
  }]));
  assert.deepEqual(model.tables[0].rows[0].sourceSegments, [
    '顺序 1,200 ·',
    '固定 0 ·',
    '自由 2 ·',
    '合计 1,202',
  ]);
  assert.equal(model.tables[0].rows[0].sourceSegments.join(' '), '顺序 1,200 · 固定 0 · 自由 2 · 合计 1,202');
});
