import test from 'node:test';
import assert from 'node:assert/strict';
import * as sequential from '../entry/src/main/ets/domain/Sequential.ts';
import { readFileSync } from 'node:fs';
import {
  projectSequential, compareHistory, chapterVisitCounts, findAnchorConflicts, bookCompletions
} from '../entry/src/main/ets/domain/Sequential.ts';
import { addDays } from '../entry/src/main/ets/domain/LocalDate.ts';
import { runDeterministicSimulation } from './sim/engine.mjs';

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
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-02', quantity: 1 }, { date: '2026-11-02', quantity: 2 }]), /Invalid or duplicate local date/);
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-02-30', quantity: 1 }]), /Invalid or duplicate local date/);
  assert.throws(() => projectSequential(8, { completedBooks: 0, progressChapters: 8 }, []), /Invalid baseline progress/);
  assert.throws(() => projectSequential(8, { completedBooks: -1, progressChapters: 0 }, []), /baseline\.completedBooks/);
  assert.throws(() => projectSequential(8, { completedBooks: 1.5, progressChapters: 0 }, []), /baseline\.completedBooks/);
  assert.throws(() => projectSequential(8, { completedBooks: 0, progressChapters: -1 }, []), /baseline\.progressChapters/);
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-05', quantity: 0 }]), /Daily chapter quantity/);
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-05', quantity: 1.5 }]), /Daily chapter quantity/);
  assert.throws(() => projectSequential(8, zero, [{ date: '2026-11-05', quantity: 1000001 }]), /Daily chapter quantity/);
  assert.throws(() => projectSequential(0, zero, []), /Invalid chapterCount/);
  assert.throws(() => projectSequential(1.5, zero, []), /Invalid chapterCount/);
  assert.throws(() => projectSequential(1001, zero, []), /Invalid chapterCount/);
  assert.throws(() => compareHistory(8, { baseline: zero, days: [] }, { baseline: zero, days: [] }, '2026/11/04'), /Invalid edited date/);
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

function shuffleWith(rng, list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stepByStepSequentialOracle(chapterCount, baseline, rawDays) {
  const sorted = rawDays.slice().sort((a, b) => a.date.localeCompare(b.date));
  let books = baseline.completedBooks;
  let chapter = baseline.progressChapters + 1;
  const visits = Array.from({ length: chapterCount }, () => 0);
  const completions = [];
  const daysOut = [];

  for (const day of sorted) {
    const startChapter = chapter;
    const preview = [];
    let gained = 0;
    let endBook = books + 1;
    for (let step = 0; step < day.quantity; step++) {
      endBook = books + 1;
      preview.push(chapter);
      visits[chapter - 1] += 1;
      if (chapter === chapterCount) {
        books += 1;
        gained += 1;
        completions.push({ book: books, date: day.date });
        chapter = 1;
      } else {
        chapter += 1;
      }
    }
    daysOut.push({
      date: day.date,
      startChapter,
      endBook,
      preview,
      booksCompletedOnDay: gained,
      booksAfterDay: books,
      progressAfterDay: chapter - 1,
      nextChapterAfterDay: chapter,
    });
  }

  return {
    totalBooks: books,
    newBooksDuringApp: books - baseline.completedBooks,
    progressChapters: chapter - 1,
    nextChapter: chapter,
    visits,
    completions,
    daysOut,
  };
}

function randomSequentialCase(rng) {
  const chapterCount = rng.pick([1, 2, 3, 7, 8, 12, 28, rng.int(1, 60)]);
  const baseline = {
    completedBooks: rng.int(0, 20),
    progressChapters: rng.int(0, chapterCount - 1),
  };
  const dayCount = rng.int(0, 12);
  const pickedDates = [];
  let cursor = '2026-01-01';
  for (let i = 0; i < dayCount; i++) {
    cursor = addDays(cursor, rng.int(1, 7));
    pickedDates.push(cursor);
  }
  const rawDays = shuffleWith(rng, pickedDates).map(date => ({
    date,
    quantity: rng.int(1, chapterCount * 3 + 5),
  }));
  return { chapterCount, baseline, rawDays };
}

test('PBT: projectSequential obeys conservation, permutation invariance, and step-by-step oracle equivalence', () => {
  runDeterministicSimulation(0x5E01A001, ({ rng, trace }) => {
    for (let trial = 1; trial <= 120; trial++) {
      const { chapterCount, baseline, rawDays } = randomSequentialCase(rng);
      trace.record(trial, 'project', `ch=${chapterCount} base=${baseline.completedBooks}:${baseline.progressChapters} days=${rawDays.length}`);

      const proj = projectSequential(chapterCount, baseline, rawDays);
      const oracle = stepByStepSequentialOracle(chapterCount, baseline, rawDays);

      assert.equal(proj.totalBooks, oracle.totalBooks);
      assert.equal(proj.newBooksDuringApp, oracle.newBooksDuringApp);
      assert.equal(proj.progressChapters, oracle.progressChapters);
      assert.equal(proj.nextChapter, oracle.nextChapter);
      assert.equal(proj.days.length, oracle.daysOut.length);

      const totalQty = rawDays.reduce((sum, d) => sum + d.quantity, 0);
      assert.equal(
        baseline.completedBooks * chapterCount + baseline.progressChapters + totalQty,
        proj.totalBooks * chapterCount + proj.progressChapters,
      );

      let prevBooks = baseline.completedBooks;
      for (let i = 0; i < proj.days.length; i++) {
        const d = proj.days[i];
        const o = oracle.daysOut[i];
        assert.equal(d.startChapter, o.startChapter);
        assert.deepEqual(d.chapterPreview, o.preview);
        assert.equal(d.booksCompletedOnDay, o.booksCompletedOnDay);
        assert.equal(d.booksAfterDay, o.booksAfterDay);
        assert.equal(d.progressAfterDay, o.progressAfterDay);
        assert.equal(d.nextChapterAfterDay, o.nextChapterAfterDay);

        const reach = sequential.projectSequentialDay(chapterCount, { book: prevBooks + 1, chapter: d.startChapter }, d.quantity);
        assert.equal(reach.endChapter, d.chapterPreview.at(-1));
        assert.equal(reach.endBook, o.endBook);
        assert.equal(reach.booksCompletedOnDay, d.booksCompletedOnDay);
        assert.equal(reach.booksAfterDay, d.booksAfterDay);
        assert.equal(reach.progressAfterDay, d.progressAfterDay);
        assert.equal(reach.nextChapterAfterDay, d.nextChapterAfterDay);
        prevBooks = d.booksAfterDay;
      }

      const visits = chapterVisitCounts(chapterCount, proj);
      assert.deepEqual(visits, oracle.visits);
      assert.equal(visits.reduce((a, b) => a + b, 0), totalQty);
      assert.deepEqual(bookCompletions(proj), oracle.completions);

      const reshuffled = projectSequential(chapterCount, baseline, shuffleWith(rng, rawDays));
      assert.deepEqual(reshuffled, proj);

      const anchored = proj.days.map(d => ({ date: d.date, quantity: d.quantity, confirmedStart: d.startChapter }));
      assert.deepEqual(findAnchorConflicts(proj, anchored), []);
      if (chapterCount > 1 && anchored.length > 0) {
        const pick = rng.int(0, anchored.length - 1);
        const badStart = (anchored[pick].confirmedStart % chapterCount) + 1;
        anchored[pick] = { ...anchored[pick], confirmedStart: badStart };
        assert.deepEqual(findAnchorConflicts(proj, anchored), [{
          date: anchored[pick].date,
          confirmedStart: badStart,
          projectedStart: proj.days[pick].startChapter,
        }]);
      }
    }
  });
});

test('PBT: compareHistory obeys identity, symmetry, full-round invariance, and add/delete/baseline reaffirmation', () => {
  runDeterministicSimulation(0x5E01A002, ({ rng, trace }) => {
    let deleteReaffirmHits = 0;
    let insertReaffirmHits = 0;
    let baselineReaffirmHits = 0;

    for (let trial = 1; trial <= 100; trial++) {
      const { chapterCount, baseline, rawDays } = randomSequentialCase(rng);
      if (rawDays.length === 0) continue;
      const sorted = rawDays.slice().sort((a, b) => a.date.localeCompare(b.date));
      const orig = { baseline, days: sorted };
      const idx = rng.int(0, sorted.length - 1);
      const editedDate = sorted[idx].date;
      trace.record(trial, 'compare', `ch=${chapterCount} days=${sorted.length} idx=${idx}`);

      const same = compareHistory(chapterCount, orig, orig, editedDate);
      assert.deepEqual(same.changedDays, []);
      assert.equal(same.requiresReaffirmation, false);

      const rounds = rng.int(1, 3);
      const plusRounds = {
        baseline,
        days: sorted.map((d, i) => (i === idx ? { ...d, quantity: d.quantity + rounds * chapterCount } : d)),
      };
      const roundImpact = compareHistory(chapterCount, orig, plusRounds, editedDate);
      assert.equal(roundImpact.requiresReaffirmation, false);
      assert.equal(roundImpact.after.totalBooks, roundImpact.before.totalBooks + rounds);
      assert.equal(roundImpact.after.progressChapters, roundImpact.before.progressChapters);
      assert.deepEqual(roundImpact.changedDays.map(c => c.date), sorted.slice(idx).map(d => d.date));
      for (const c of roundImpact.changedDays) {
        assert.equal(c.startChanged, false);
        assert.equal(c.newBooksAfter, c.oldBooksAfter + rounds);
      }

      const newQty = rng.int(1, chapterCount * 2 + 4);
      const edited = {
        baseline,
        days: sorted.map((d, i) => (i === idx ? { ...d, quantity: newQty } : d)),
      };
      const fwd = compareHistory(chapterCount, orig, edited, editedDate);
      const rev = compareHistory(chapterCount, edited, orig, editedDate);
      assert.equal(fwd.requiresReaffirmation, rev.requiresReaffirmation);
      assert.deepEqual(fwd.before, rev.after);
      assert.deepEqual(fwd.after, rev.before);
      assert.deepEqual(fwd.changedDays.map(c => c.date), rev.changedDays.map(c => c.date));

      const delta = newQty - sorted[idx].quantity;
      const isLastDay = idx === sorted.length - 1;
      const expectedReaffirm = !isLastDay && (delta % chapterCount !== 0);
      assert.equal(fwd.requiresReaffirmation, expectedReaffirm);

      const withoutIdx = { baseline, days: sorted.filter((_, i) => i !== idx) };
      const delImpact = compareHistory(chapterCount, orig, withoutIdx, editedDate);
      const expectedDelReaffirm = !isLastDay && (sorted[idx].quantity % chapterCount !== 0);
      assert.equal(delImpact.requiresReaffirmation, expectedDelReaffirm);
      if (expectedDelReaffirm) deleteReaffirmHits += 1;
      const insImpact = compareHistory(chapterCount, withoutIdx, orig, editedDate);
      assert.equal(insImpact.requiresReaffirmation, expectedDelReaffirm);
      if (expectedDelReaffirm) insertReaffirmHits += 1;

      if (chapterCount > 1) {
        const shiftedProgress = (baseline.progressChapters + 1) % chapterCount;
        const baseChanged = { baseline: { ...baseline, progressChapters: shiftedProgress }, days: sorted };
        const baseImpact = compareHistory(chapterCount, orig, baseChanged, null);
        assert.equal(baseImpact.requiresReaffirmation, true);
        assert.deepEqual(baseImpact.changedDays.map(c => c.date), sorted.map(d => d.date));
        assert.equal(baseImpact.changedDays.every(c => c.startChanged), true);
        baselineReaffirmHits += 1;
      }
    }

    assert.ok(deleteReaffirmHits >= 10, `non-vacuous guard: deleteReaffirmHits=${deleteReaffirmHits}`);
    assert.ok(insertReaffirmHits >= 10, `non-vacuous guard: insertReaffirmHits=${insertReaffirmHits}`);
    assert.ok(baselineReaffirmHits >= 20, `non-vacuous guard: baselineReaffirmHits=${baselineReaffirmHits}`);
  });
});
