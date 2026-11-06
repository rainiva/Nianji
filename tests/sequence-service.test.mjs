import test from 'node:test';
import assert from 'node:assert/strict';
import { SequenceService } from '../entry/src/main/ets/application/SequenceService.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const sequentialDef = (changes = {}) => ({
  kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const noGoal = { dailyTarget: null, subtasks: [] };
const row = (local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision = 1) =>
  ({ local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision });
const sequenceRows = (db, taskId) => db.query(
  'SELECT local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision FROM daily_record WHERE task_id = ? ORDER BY local_date',
  [taskId]);
const revisionOf = async (db, taskId) => (await db.query('SELECT record_revision FROM task WHERE id = ?', [taskId]))[0].record_revision;

function lotus(services, count = 8) {
  return services.scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
}

async function sequentialTask(services, changes = {}) {
  const scriptureId = changes.scriptureId ?? await lotus(services);
  return services.tasks.createTask({
    definition: sequentialDef({ ...changes, scriptureId }), activeFrom: '2026-11-01', goal: noGoal, newScripture: null,
  });
}

// 与界面相同的路径：先预览，再确认这份预览。
async function record(services, taskId, date, quantity, reaffirmed = false) {
  const preview = await services.sequences.previewDay(taskId, date, quantity);
  await services.sequences.confirmEdit(preview, reaffirmed);
  return preview;
}

test('reading 2, 3 and 3 chapters of an eight-chapter scripture completes one book', async () => {
  const services = await openServices();
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const last = await record(services, id, '2026-11-03', 3);
  const after = last.impact.after;
  assert.deepEqual({ books: after.totalBooks, progress: after.progressChapters, next: after.nextChapter }, { books: 1, progress: 0, next: 1 });
  assert.deepEqual(last.impact.changedDays.map(day => day.date), ['2026-11-03']);
  assert.equal(last.impact.requiresReaffirmation, false);
  assert.deepEqual(await sequenceRows(services.db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
  assert.equal(await revisionOf(services.db, id), 3);
});

test('a preview writes nothing, so cancelling leaves everything as it was', async () => {
  const services = await openServices();
  const { db } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const before = { rows: await sequenceRows(db, id), revision: await revisionOf(db, id) };
  const preview = await services.sequences.previewDay(id, '2026-11-01', 4);
  assert.equal(preview.impact.requiresReaffirmation, true);
  assert.deepEqual(preview.impact.changedDays.map(day => [day.date, day.oldStart, day.newStart]),
    [['2026-11-01', 1, 1], ['2026-11-02', 3, 5]]);
  assert.deepEqual({ rows: await sequenceRows(db, id), revision: await revisionOf(db, id) }, before);
});

test('an edit that moves later starts needs reaffirmation, then updates their anchors', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-01', 4);
  await assert.rejects(sequences.confirmEdit(preview, false), violation('REAFFIRMATION_REQUIRED'));
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
  assert.equal(await revisionOf(db, id), 3);
  await sequences.confirmEdit(preview, true);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 4, 1, 2), row('2026-11-02', 3, 5, 2), row('2026-11-03', 3, 8, 2)]);
  assert.equal(await revisionOf(db, id), 4);
});

test('adding a whole round to an old day shows the book change without reaffirmation', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-01', 10);
  assert.equal(preview.impact.requiresReaffirmation, false);
  assert.deepEqual(preview.impact.changedDays.map(day => [day.date, day.oldBooksAfter, day.newBooksAfter]),
    [['2026-11-01', 0, 1], ['2026-11-02', 0, 1], ['2026-11-03', 1, 2]]);
  await sequences.confirmEdit(preview, false);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 10, 1, 2), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
});

test('a confirmation saves the edit it previewed, and is refused after another change', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  const first = await sequences.previewDay(id, '2026-11-02', 3);
  const second = await sequences.previewDay(id, '2026-11-02', 5);
  await sequences.confirmEdit(second, false);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 5, 3)]);
  await assert.rejects(sequences.confirmEdit(first, false), violation('STALE_PREVIEW'));
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 5, 3)]);
  assert.equal(await revisionOf(db, id), 2);
});

test('confirming the same content again succeeds and changes nothing', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  const preview = await record(services, id, D, 3);
  await sequences.confirmEdit(preview, false);
  assert.deepEqual(await sequenceRows(db, id), [row(D, 3, 1)]);
  assert.equal(await revisionOf(db, id), 1);
});

test('zero chapters deletes the day; deleting a day that is gone is harmless', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-02', 0);
  assert.equal(preview.impact.requiresReaffirmation, true);
  await sequences.confirmEdit(preview, true);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-03', 3, 3, 2)]);
  const again = await sequences.previewDay(id, '2026-11-02', 0);
  assert.deepEqual(again.impact.changedDays, []);
  await sequences.confirmEdit(preview, true);
  assert.equal(await revisionOf(db, id), 4);
});

test('new days must be real, inside the task window and not in the future', async () => {
  const services = await openServices();
  const { records, sequences, tasks } = services;
  const id = await sequentialTask(services);
  await assert.rejects(sequences.previewDay(id, '2026-11-06', 1), violation('FUTURE_DATE'));
  await assert.rejects(sequences.previewDay(id, '2026-10-31', 1), violation('BEFORE_ACTIVE'));
  await assert.rejects(sequences.previewDay(id, '2026-02-30', 1), violation('INVALID_DATE'));
  await assert.rejects(sequences.previewDay(id, '2026-02-30', 0), violation('INVALID_DATE'));
  await assert.rejects(sequences.previewDay(id, D, 1.5), violation('INVALID_QUANTITY'));
  await assert.rejects(sequences.previewDay(id, D, -1), violation('INVALID_QUANTITY'));
  const pending = await sequences.previewDay(id, '2026-11-04', 1);
  await tasks.archiveTask(id, '2026-11-04');
  await assert.rejects(sequences.confirmEdit(pending, false), violation('AFTER_ARCHIVED'));
  await assert.rejects(sequences.previewDay(id, '2026-11-04', 1), violation('AFTER_ARCHIVED'));
  const counting = await tasks.createTask({
    definition: sequentialDef({ kind: 'COUNT', name: '念佛', unit: '声' }), activeFrom: '2026-11-01', goal: noGoal, newScripture: null,
  });
  await assert.rejects(sequences.previewDay(counting, D, 1), violation('NOT_SEQUENTIAL'));
  await assert.rejects(records.setDailyQuantity({ taskId: id, date: '2026-11-03', expected: null }, 1), violation('SEQUENTIAL_NEEDS_PREVIEW'));
});

test('a day left on "tomorrow" by a later day start can be changed and deleted, but not created', async () => {
  const services = await openServices({ year: 2026, month: 11, day: 6, hour: 4 });
  const { db, sequences, settings } = services;
  const id = await sequentialTask(services);
  const other = await sequentialTask(services);
  await record(services, id, '2026-11-06', 3);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), D);
  await record(services, id, '2026-11-06', 4);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-06', 4, 1, 2)]);
  const removal = await record(services, id, '2026-11-06', 0);
  assert.deepEqual(await sequenceRows(db, id), []);
  await sequences.confirmEdit(removal, false);
  assert.equal(await revisionOf(db, id), 3);
  await assert.rejects(sequences.previewDay(other, '2026-11-06', 1), violation('FUTURE_DATE'));
});

test('saved starts that no longer match the sequence block further edits', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const pending = await sequences.previewDay(id, '2026-11-03', 1);
  // 模拟需要核查的数据（例如来自有问题的备份）：服务自身不会写出与推定不符的锚点。
  await db.run("UPDATE daily_record SET seq_confirmed_start_ordinal = 4 WHERE local_date = '2026-11-02'");
  await assert.rejects(sequences.previewDay(id, '2026-11-03', 1), violation('ANCHOR_CONFLICT'));
  await assert.rejects(sequences.confirmEdit(pending, false), violation('ANCHOR_CONFLICT'));
  assert.equal(await revisionOf(db, id), 2);
});

test('a failure while updating later anchors rolls back the whole confirmation', async () => {
  const services = await openServices();
  const { db, ids, clock, settings } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await services.sequences.previewDay(id, '2026-11-01', 2);
  const failing = new SequenceService(failingAt(db, 'seq_confirmed_start_ordinal = ?', 2), ids, clock, settings);
  await assert.rejects(failing.confirmEdit(preview, true), /INJECTED/);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-02', 3, 1), row('2026-11-03', 3, 4)]);
  assert.equal(await revisionOf(db, id), 2);
});

const baselineOf = async (tasks, id) => {
  const { baselineBooks, baselineProgress } = (await tasks.getTask(id)).task.definition;
  return [baselineBooks, baselineProgress];
};

test('a new baseline previews every saved day and needs reaffirmation when starts move', async () => {
  const services = await openServices();
  const { db, sequences, tasks } = services;
  const id = await sequentialTask(services, { baselineBooks: 5, baselineProgress: 3 });
  const empty = await sequences.previewBaseline(id, { completedBooks: 6, progressChapters: 0 });
  assert.deepEqual(empty.impact.changedDays, []);
  await sequences.confirmEdit(empty, false);
  assert.deepEqual(await baselineOf(tasks, id), [6, 0]);

  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const moved = await sequences.previewBaseline(id, { completedBooks: 6, progressChapters: 2 });
  assert.equal(moved.impact.requiresReaffirmation, true);
  assert.deepEqual(moved.impact.changedDays.map(day => [day.date, day.oldStart, day.newStart]),
    [['2026-11-01', 1, 3], ['2026-11-02', 3, 5]]);
  await assert.rejects(sequences.confirmEdit(moved, false), violation('REAFFIRMATION_REQUIRED'));
  assert.deepEqual(await baselineOf(tasks, id), [6, 0]);
  await sequences.confirmEdit(moved, true);
  assert.deepEqual(await baselineOf(tasks, id), [6, 2]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 3, 2), row('2026-11-02', 3, 5, 2)]);

  const booksOnly = await sequences.previewBaseline(id, { completedBooks: 7, progressChapters: 2 });
  assert.equal(booksOnly.impact.requiresReaffirmation, false);
  assert.deepEqual(booksOnly.impact.changedDays.map(day => [day.date, day.oldBooksAfter, day.newBooksAfter]),
    [['2026-11-01', 6, 7], ['2026-11-02', 6, 7]]);
  await sequences.confirmEdit(booksOnly, false);
  assert.deepEqual(await baselineOf(tasks, id), [7, 2]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 3, 2), row('2026-11-02', 3, 5, 2)]);

  await assert.rejects(sequences.previewBaseline(id, { completedBooks: 7, progressChapters: 8 }), violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  await assert.rejects(sequences.previewBaseline(id, { completedBooks: -1, progressChapters: 0 }), violation('INVALID_BASELINE'));
});

test('day and baseline edits outdate each other, and a failed baseline confirmation rolls back', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, sequences, tasks } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  const day = await sequences.previewDay(id, '2026-11-02', 3);
  const books = await sequences.previewBaseline(id, { completedBooks: 1, progressChapters: 0 });
  await sequences.confirmEdit(books, false);
  await assert.rejects(sequences.confirmEdit(day, false), violation('STALE_PREVIEW'));
  const moved = await sequences.previewBaseline(id, { completedBooks: 1, progressChapters: 3 });
  const failing = new SequenceService(failingAt(db, 'seq_confirmed_start_ordinal = ?', 1), ids, clock, settings);
  await assert.rejects(failing.confirmEdit(moved, true), /INJECTED/);
  assert.deepEqual(await baselineOf(tasks, id), [1, 0]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1)]);
  assert.equal(await revisionOf(db, id), 2);
});

test('fixed chapters, free chapters and other tasks never move a sequential task', async () => {
  const services = await openServices();
  const { db, freeDays, records, scriptures, sequences, tasks } = services;
  const scriptureId = await lotus(services);
  const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters.map(chapter => chapter.id);
  const first = await sequentialTask(services, { scriptureId });
  const second = await sequentialTask(services, { scriptureId });
  const fixed = await tasks.createTask({
    definition: sequentialDef({ kind: 'COUNT', name: '普门品', unit: '次', scriptureId, fixedChapterId: chapters[2] }),
    activeFrom: '2026-11-01', goal: { dailyTarget: 1, subtasks: [] }, newScripture: null,
  });
  await record(services, first, '2026-11-01', 4);
  await record(services, second, '2026-11-01', 4);
  await records.setDailyQuantity({ taskId: fixed, date: '2026-11-01', expected: null }, 30);
  await freeDays.replaceFreeChapterDay(
    { scriptureId, date: '2026-11-01', expected: null }, chapters.map(chapterId => ({ chapterId, repeatCount: 1 })));
  assert.deepEqual(await sequenceRows(db, first), [row('2026-11-01', 4, 1)]);
  assert.deepEqual(await sequenceRows(db, second), [row('2026-11-01', 4, 1)]);
  assert.deepEqual([await revisionOf(db, first), await revisionOf(db, second)], [1, 1]);

  await record(services, first, '2026-11-02', 4);
  const progress = async id => {
    const { before } = (await sequences.previewDay(id, '2026-11-03', 1)).impact;
    return { books: before.totalBooks, progress: before.progressChapters, next: before.nextChapter };
  };
  assert.deepEqual(await progress(first), { books: 1, progress: 0, next: 1 });
  assert.deepEqual(await progress(second), { books: 0, progress: 4, next: 5 });
  assert.deepEqual(await sequenceRows(db, second), [row('2026-11-01', 4, 1)]);
  assert.equal(await revisionOf(db, second), 1);
});

test('confirming an unchanged baseline succeeds without writing, even after other changes', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services, { baselineBooks: 2, baselineProgress: 1 });
  const same = await sequences.previewBaseline(id, { completedBooks: 2, progressChapters: 1 });
  assert.deepEqual(same.impact.changedDays, []);
  await record(services, id, D, 3);
  await sequences.confirmEdit(same, false);
  assert.equal(await revisionOf(db, id), 1);
  assert.deepEqual(await sequenceRows(db, id), [row(D, 3, 2)]);
});
