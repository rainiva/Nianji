import test from 'node:test';
import assert from 'node:assert/strict';
import * as sequential from '../entry/src/main/ets/domain/Sequential.ts';
import { readFileSync } from 'node:fs';
import {
  projectSequential, compareHistory, chapterVisitCounts, findAnchorConflicts, bookCompletions
} from '../entry/src/main/ets/domain/Sequential.ts';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/engine-vectors.json', import.meta.url), 'utf8'));
const zero = { completedBooks: 0, progressChapters: 0 };
const days = counts => counts.map((quantity, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, quantity }));

test('local day reach matches full projection for starts, wraparound and many books', () => {
  assert.equal(typeof sequential.projectSequentialDay, 'function');
  for (const count of [1, 2, 8, 28, 1000]) {
    for (const chapter of [1, Math.ceil(count / 2), count]) {
      for (const book of [1, 6]) {
        for (const quantity of [1, count, count + 1, count * 3 + 7]) {
          const reach = sequential.projectSequentialDay(count, { book, chapter }, quantity);
          const full = projectSequential(count, { completedBooks: book - 1, progressChapters: chapter - 1 },
            [{ date: '2026-11-10', quantity }]).days[0];
          for (const key of ['quantity', 'startChapter', 'booksCompletedOnDay', 'booksAfterDay', 'progressAfterDay', 'nextChapterAfterDay']) {
            assert.equal(reach[key], full[key], `${count}/${book}/${chapter}/${quantity}/${key}`);
          }
          assert.equal(reach.endChapter, full.chapterPreview.at(-1));
          assert.equal(reach.endBook, book + Math.floor((chapter + quantity - 2) / count));
        }
      }
    }
  }
});

for (const c of vectors.sequentialCases) {
  test(`golden ${c.id}`, () => {
    const g = c.given;
    const r = projectSequential(g.chapterCount, { completedBooks: g.baselineBooks, progressChapters: g.baselineProgress }, days(g.dailyCounts));
    assert.deepEqual(
      { completeBooks: r.totalBooks, progressChapters: r.progressChapters, nextChapter: r.nextChapter, newBooks: r.newBooksDuringApp },
      c.expected
    );
  });
}

test('history correction previews later days and requires reaffirmation', () => {
  const h = vectors.historyImpactCase;
  const baseline = { completedBooks: h.baselineBooks, progressChapters: h.baselineProgress };
  const strip = list => list.map(({ date, quantity }) => ({ date, quantity }));
  const impact = compareHistory(h.chapterCount, { baseline, days: strip(h.before) }, { baseline, days: strip(h.after) }, h.change.date);
  assert.equal(impact.before.totalBooks, h.expected.completeBooksBefore);
  assert.equal(impact.after.totalBooks, h.expected.completeBooksAfter);
  assert.equal(impact.changedDays.length, h.expected.changedDays);
  assert.equal(impact.requiresReaffirmation, h.expected.needsExplicitConfirmation);
  assert.deepEqual(impact.after.days.map(d => d.chapterPreview), h.after.map(d => d.inferredChapters));
});

test('adding a whole round to an old day shows the book change without reaffirmation', () => {
  const before = days([2, 2]);
  const after = [{ date: '2026-11-01', quantity: 10 }, { date: '2026-11-02', quantity: 2 }];
  const impact = compareHistory(8, { baseline: zero, days: before }, { baseline: zero, days: after }, '2026-11-01');
  assert.equal(impact.requiresReaffirmation, false);
  const later = impact.changedDays.find(d => d.date === '2026-11-02');
  assert.equal(later.startChanged, false);
  assert.equal(later.oldBooksAfter, 0);
  assert.equal(later.newBooksAfter, 1);
});

test('changing the baseline previews every existing day', () => {
  const recorded = days([2, 1]);
  const impact = compareHistory(
    8,
    { baseline: { completedBooks: 0, progressChapters: 3 }, days: recorded },
    { baseline: { completedBooks: 0, progressChapters: 4 }, days: recorded },
    null
  );
  assert.equal(impact.requiresReaffirmation, true);
  assert.deepEqual(impact.changedDays.map(d => [d.date, d.oldStart, d.newStart]), [
    ['2026-11-01', 4, 5],
    ['2026-11-02', 6, 7],
  ]);
});

test('editing only the latest day needs no reaffirmation', () => {
  const impact = compareHistory(8, { baseline: zero, days: days([2, 2]) }, { baseline: zero, days: days([2, 5]) }, '2026-11-02');
  assert.equal(impact.requiresReaffirmation, false);
});

test('deleting an old day reaffirms the shifted later days', () => {
  const impact = compareHistory(8, { baseline: zero, days: days([2, 2]) }, { baseline: zero, days: [{ date: '2026-11-02', quantity: 2 }] }, '2026-11-01');
  assert.equal(impact.requiresReaffirmation, true);
});

test('chapter previews include every chapter across complete rounds', () => {
  for (const quantity of [20, 28]) {
    const projection = projectSequential(8, { completedBooks: 0, progressChapters: 6 }, days([quantity]));
    const expected = [7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2,
      3, 4, 5, 6, 7, 8, 1, 2].slice(0, quantity);
    assert.deepEqual(projection.days[0].chapterPreview, expected);
    assert.equal('previewTruncated' in projection.days[0], false);
  }
});

test('chapter visits count whole rounds and the remainder', () => {
  const projection = projectSequential(8, zero, [{ date: '2026-11-05', quantity: 20 }]);
  assert.deepEqual(chapterVisitCounts(8, projection), [3, 3, 3, 3, 2, 2, 2, 2]);
});

test('anchor conflicts are reported against the current projection', () => {
  const projection = projectSequential(8, zero, days([2, 1]));
  const conflicts = findAnchorConflicts(projection, [
    { date: '2026-11-01', quantity: 2, confirmedStart: 1 },
    { date: '2026-11-02', quantity: 1, confirmedStart: 4 },
  ]);
  assert.deepEqual(conflicts, [{ date: '2026-11-02', confirmedStart: 4, projectedStart: 3 }]);
});

test('invalid input is rejected', () => {
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-02', quantity: 1 }, { date: '2026-11-02', quantity: 2 }]));
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-02-30', quantity: 1 }]));
  assert.throws(() => projectSequential(8, { completedBooks: 0, progressChapters: 8 }, []));
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-05', quantity: 0 }]));
  assert.throws(() => projectSequential(0, zero, []));
  assert.throws(() => compareHistory(8, { baseline: zero, days: [] }, { baseline: zero, days: [] }, '2026/11/04'));
});

test('each completed book is dated by the day its last chapter was read', () => {
  const projection = projectSequential(8, { completedBooks: 2, progressChapters: 6 }, [
    { date: '2026-11-01', quantity: 4 }, { date: '2026-11-02', quantity: 3 }, { date: '2026-11-03', quantity: 16 },
  ]);
  assert.deepEqual(bookCompletions(projection), [
    { book: 3, date: '2026-11-01' }, { book: 4, date: '2026-11-03' }, { book: 5, date: '2026-11-03' },
  ]);
  assert.deepEqual(bookCompletions(projectSequential(8, { completedBooks: 0, progressChapters: 0 }, [])), []);
});
