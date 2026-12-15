import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVERY_DAY_SCHEDULE,
  validateScheduleSpec,
  parseScheduleSpec,
  serializeScheduleSpec,
  sameScheduleSpec,
  scheduleOn,
  scheduleChangeEffects,
  rebaseScheduleVersions,
  isScheduledOn,
  isPausedOn,
  checkPauseInput,
  validatePauseSpans,
} from '../entry/src/main/ets/domain/Schedule.ts';
import { MAX_DAILY_NOTE_LENGTH, normalizeDailyNote } from '../entry/src/main/ets/domain/DailyNote.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { addDays } from '../entry/src/main/ets/domain/LocalDate.ts';
import { runDeterministicSimulation } from './sim/engine.mjs';

const violates = code => err => err instanceof RuleViolation && err.code === code;

test('validateScheduleSpec normalizes weekdays, deduplicates/sorts and collapses 7 days to EVERY_DAY', () => {
  assert.deepEqual(validateScheduleSpec({ kind: 'EVERY_DAY' }), EVERY_DAY_SCHEDULE);
  assert.deepEqual(validateScheduleSpec({ kind: 'WEEKLY', weekdays: [7, 6, 7, 1] }), { kind: 'WEEKLY', weekdays: [1, 6, 7] });
  assert.deepEqual(validateScheduleSpec({ kind: 'WEEKLY', weekdays: [1, 2, 3, 4, 5, 6, 7] }), EVERY_DAY_SCHEDULE);
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_FIRST_FIFTEENTH' }), { kind: 'LUNAR_FIRST_FIFTEENTH' });
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_TEN_FAST' }), { kind: 'LUNAR_TEN_FAST' });
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_CUSTOM', lunarDays: [30, 1, 15, 1] }), { kind: 'LUNAR_CUSTOM', lunarDays: [1, 15, 30] });

  for (const bad of [
    { kind: 'WEEKLY', weekdays: [] },
    { kind: 'WEEKLY', weekdays: [0] },
    { kind: 'WEEKLY', weekdays: [8] },
    { kind: 'WEEKLY', weekdays: [1.5] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [0] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [31] },
    { kind: 'UNKNOWN' },
  ]) {
    assert.throws(() => validateScheduleSpec(bad), violates('INVALID_SCHEDULE'));
  }

  const spec = validateScheduleSpec({ kind: 'LUNAR_CUSTOM', lunarDays: [15, 1] });
  assert.deepEqual(parseScheduleSpec(serializeScheduleSpec(spec)), spec);
  assert.equal(sameScheduleSpec(spec, { kind: 'LUNAR_CUSTOM', lunarDays: [1, 15] }), true);
  assert.equal(sameScheduleSpec(spec, EVERY_DAY_SCHEDULE), false);
  assert.throws(() => parseScheduleSpec('{bad'), violates('INVALID_SCHEDULE'));
});

test('isScheduledOn handles EVERY_DAY, WEEKLY, lunar 1/15, ten-fast, custom lunar small-month 30->29 and leap month', () => {
  const noLunar = () => { throw new Error('lunar should not be called for solar schedules'); };
  assert.equal(isScheduledOn(EVERY_DAY_SCHEDULE, '2026-12-09', noLunar), true);
  // 2026-12-09 is Wednesday (3), 2026-12-12 is Saturday (6), 2026-12-13 is Sunday (7)
  const weekend = { kind: 'WEEKLY', weekdays: [6, 7] };
  assert.equal(isScheduledOn(weekend, '2026-12-09', noLunar), false);
  assert.equal(isScheduledOn(weekend, '2026-12-12', noLunar), true);
  assert.equal(isScheduledOn(weekend, '2026-12-13', noLunar), true);

  const big30 = () => ({ month: 1, day: 30, leap: false, smallMonth: false });
  const small29 = () => ({ month: 2, day: 29, leap: false, smallMonth: true });
  const big29 = () => ({ month: 1, day: 29, leap: false, smallMonth: false });
  const leap15 = () => ({ month: 6, day: 15, leap: true, smallMonth: false });
  const small27 = () => ({ month: 2, day: 27, leap: false, smallMonth: true });
  const big27 = () => ({ month: 1, day: 27, leap: false, smallMonth: false });

  assert.equal(isScheduledOn({ kind: 'LUNAR_FIRST_FIFTEENTH' }, '2026-12-09', leap15), true);
  assert.equal(isScheduledOn({ kind: 'LUNAR_FIRST_FIFTEENTH' }, '2026-12-09', big29), false);

  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', small27), true);
  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', big27), false);
  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', leap15), true);

  const custom30 = { kind: 'LUNAR_CUSTOM', lunarDays: [30] };
  assert.equal(isScheduledOn(custom30, '2026-12-09', big30), true);
  assert.equal(isScheduledOn(custom30, '2026-12-09', small29), true);
  assert.equal(isScheduledOn(custom30, '2026-12-09', big29), false);
  assert.equal(isScheduledOn({ kind: 'LUNAR_CUSTOM', lunarDays: [15] }, '2026-12-09', leap15), true);
});

test('scheduleOn, scheduleChangeEffects and rebaseScheduleVersions protect implicit EVERY_DAY history', () => {
  assert.deepEqual(scheduleOn([], '2026-12-09'), EVERY_DAY_SCHEDULE);
  const w1 = { effectiveFrom: '2026-12-05', spec: { kind: 'WEEKLY', weekdays: [6, 7] } };
  const w2 = { effectiveFrom: '2026-12-10', spec: { kind: 'LUNAR_TEN_FAST' } };
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-04'), EVERY_DAY_SCHEDULE);
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-05'), w1.spec);
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-10'), w2.spec);

  assert.deepEqual(scheduleChangeEffects([w1, w2], '2026-12-05'), { overwrite: true, dropped: ['2026-12-10'] });
  assert.deepEqual(scheduleChangeEffects([w1, w2], '2026-12-08'), { overwrite: false, dropped: ['2026-12-10'] });

  // Empty versions stay empty
  assert.deepEqual(rebaseScheduleVersions([], '2026-12-01', '2026-11-20'), { dropped: [], moved: null });
  // Created with explicit version on activeFrom (2026-12-05), moving activeFrom earlier shifts first version
  assert.deepEqual(rebaseScheduleVersions([w1, w2], '2026-12-05', '2026-12-01'), { dropped: [], moved: { from: '2026-12-05', to: '2026-12-01' } });
  // Legacy task activeFrom=2026-12-01 (implicit EVERY_DAY), later changed on 2026-12-10: moving activeFrom earlier MUST NOT move 2026-12-10!
  assert.deepEqual(rebaseScheduleVersions([w2], '2026-12-01', '2026-11-20'), { dropped: [], moved: null });
  // Moving activeFrom later to 2026-12-12 drops earlier versions and moves the effective version (2026-12-10) to 2026-12-12
  assert.deepEqual(rebaseScheduleVersions([w1, w2], '2026-12-05', '2026-12-12'), { dropped: ['2026-12-05'], moved: { from: '2026-12-10', to: '2026-12-12' } });
  // Moving activeFrom later when still in implicit EVERY_DAY zone drops nothing and moves nothing
  assert.deepEqual(rebaseScheduleVersions([w2], '2026-12-01', '2026-12-05'), { dropped: [], moved: null });
});

test('pause span rules handle multiple history spans, half-open intervals, adjacent spans and overlap detection', () => {
  const spans = [
    { startDate: '2026-11-01', resumeDate: '2026-11-05' },
    { startDate: '2026-11-05', resumeDate: '2026-11-08' },
    { startDate: '2026-12-09', resumeDate: null },
  ];
  validatePauseSpans(spans);
  assert.equal(isPausedOn(spans, '2026-10-31'), false);
  assert.equal(isPausedOn(spans, '2026-11-01'), true);
  assert.equal(isPausedOn(spans, '2026-11-04'), true);
  assert.equal(isPausedOn(spans, '2026-11-05'), true);
  assert.equal(isPausedOn(spans, '2026-11-08'), false);
  assert.equal(isPausedOn(spans, '2026-12-09'), true);
  assert.equal(isPausedOn(spans, '2027-01-01'), true);

  checkPauseInput('2026-12-09', null, '2026-12-09');
  checkPauseInput('2026-12-09', '2026-12-10', '2026-12-09');
  assert.throws(() => checkPauseInput('2026-12-08', null, '2026-12-09'), violates('PAST_PAUSE_START'));
  assert.throws(() => checkPauseInput('2026-12-09', '2026-12-09', '2026-12-09'), violates('INVALID_PAUSE_RANGE'));
  assert.throws(() => checkPauseInput('2026-12-09', '2026-12-08', '2026-12-09'), violates('INVALID_PAUSE_RANGE'));
  assert.throws(() => checkPauseInput('2026-02-30', null, '2026-12-09'), violates('INVALID_DATE'));

  // Overlap and multiple open-ended spans rejected
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: '2026-11-06' },
    { startDate: '2026-11-05', resumeDate: '2026-11-10' },
  ]), violates('PAUSE_OVERLAP'));
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: null },
    { startDate: '2026-12-01', resumeDate: null },
  ]), violates('PAUSE_OVERLAP'));
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: null },
    { startDate: '2026-11-10', resumeDate: '2026-11-12' },
  ]), violates('PAUSE_OVERLAP'));
});

test('normalizeDailyNote trims, treats empty as null, and counts Unicode code points up to 100', () => {
  assert.equal(MAX_DAILY_NOTE_LENGTH, 100);
  assert.equal(normalizeDailyNote(''), null);
  assert.equal(normalizeDailyNote('   \n\t  '), null);
  assert.equal(normalizeDailyNote('  愿以此功德  '), '愿以此功德');
  const exact100 = '佛'.repeat(100);
  assert.equal(normalizeDailyNote(` ${exact100} `), exact100);
  assert.throws(() => normalizeDailyNote('佛'.repeat(101)), violates('NOTE_TOO_LONG'));
  // 100 emoji code points (200 UTF-16 code units) must be accepted; 101 rejected
  const emoji100 = '🙏'.repeat(100);
  assert.equal(normalizeDailyNote(emoji100), emoji100);
  assert.throws(() => normalizeDailyNote('🙏'.repeat(101)), violates('NOTE_TOO_LONG'));
});

function shuffleWith(rng, list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomScheduleSpec(rng) {
  const kind = rng.pick(['EVERY_DAY', 'WEEKLY', 'LUNAR_FIRST_FIFTEENTH', 'LUNAR_TEN_FAST', 'LUNAR_CUSTOM']);
  if (kind === 'WEEKLY') {
    if (rng.chance(0.3)) {
      const extras = Array.from({ length: rng.int(0, 3) }, () => rng.int(1, 7));
      return { kind, weekdays: shuffleWith(rng, [1, 2, 3, 4, 5, 6, 7, ...extras]) };
    }
    const count = rng.int(1, 6);
    return { kind, weekdays: Array.from({ length: count }, () => rng.int(1, 7)) };
  }
  if (kind === 'LUNAR_CUSTOM') {
    const count = rng.int(1, 10);
    return { kind, lunarDays: Array.from({ length: count }, () => rng.int(1, 30)) };
  }
  return { kind };
}

function applyRebase(versions, rebase) {
  const dropped = new Set(rebase.dropped);
  return versions
    .filter(v => !dropped.has(v.effectiveFrom))
    .map(v => (rebase.moved !== null && v.effectiveFrom === rebase.moved.from
      ? { effectiveFrom: rebase.moved.to, spec: v.spec }
      : v));
}

function naiveScheduleLookup(versions, date) {
  const sortedDesc = versions.slice().sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const hit = sortedDesc.find(v => v.effectiveFrom <= date);
  return hit ? hit.spec : EVERY_DAY_SCHEDULE;
}

test('PBT: schedule normalization is idempotent, preserves content, round-trips JSON, and collapses full week', () => {
  runDeterministicSimulation(0x5C4ED001, ({ rng, trace }) => {
    let fullWeekHits = 0;
    let partialWeekHits = 0;
    let lunarCustomHits = 0;

    for (let trial = 1; trial <= 120; trial++) {
      const raw = randomScheduleSpec(rng);
      trace.record(trial, 'spec', raw.kind);

      const norm = validateScheduleSpec(raw);
      assert.deepEqual(validateScheduleSpec(norm), norm);
      assert.deepEqual(parseScheduleSpec(serializeScheduleSpec(raw)), norm);
      assert.equal(sameScheduleSpec(raw, norm), true);

      if (raw.kind === 'WEEKLY') {
        const expectedDays = Array.from(new Set(raw.weekdays)).sort((a, b) => a - b);
        const noisy = { kind: 'WEEKLY', weekdays: shuffleWith(rng, [...raw.weekdays, raw.weekdays[0]]) };
        assert.equal(sameScheduleSpec(raw, noisy), true);
        if (expectedDays.length === 7) {
          assert.deepEqual(norm, EVERY_DAY_SCHEDULE);
          fullWeekHits += 1;
        } else {
          assert.equal(norm.kind, 'WEEKLY');
          assert.deepEqual(norm.weekdays, expectedDays);
          partialWeekHits += 1;
        }
      } else if (raw.kind === 'LUNAR_CUSTOM') {
        const expectedDays = Array.from(new Set(raw.lunarDays)).sort((a, b) => a - b);
        const noisy = { kind: 'LUNAR_CUSTOM', lunarDays: shuffleWith(rng, [...raw.lunarDays, raw.lunarDays[0]]) };
        assert.equal(sameScheduleSpec(raw, noisy), true);
        assert.equal(norm.kind, 'LUNAR_CUSTOM');
        assert.deepEqual(norm.lunarDays, expectedDays);
        lunarCustomHits += 1;
      } else {
        assert.equal(norm.kind, raw.kind);
      }
    }

    assert.ok(fullWeekHits >= 5, `non-vacuous guard: fullWeekHits=${fullWeekHits}`);
    assert.ok(partialWeekHits >= 10, `non-vacuous guard: partialWeekHits=${partialWeekHits}`);
    assert.ok(lunarCustomHits >= 10, `non-vacuous guard: lunarCustomHits=${lunarCustomHits}`);
  });
});

test('PBT: scheduleOn and rebaseScheduleVersions preserve active history, shift explicit first, and guard implicit zone', () => {
  runDeterministicSimulation(0x5C4ED002, ({ rng, trace }) => {
    const origin = '2026-01-01';
    let laterHits = 0;
    let sameHits = 0;
    let earlierExplicitHits = 0;
    let earlierImplicitHits = 0;

    for (let trial = 1; trial <= 120; trial++) {
      const oldOffset = rng.int(6, 25);
      const mode = rng.pick(['later', 'earlier', 'same']);
      const newOffset = mode === 'same'
        ? oldOffset
        : mode === 'earlier'
          ? rng.int(0, oldOffset - 1)
          : rng.int(oldOffset + 1, 35);
      const oldActiveFrom = addDays(origin, oldOffset);
      const newActiveFrom = addDays(origin, newOffset);

      const versionOffsets = new Set();
      if (rng.chance(0.55)) versionOffsets.add(oldOffset);
      const extraCount = rng.int(0, 4);
      for (let i = 0; i < extraCount; i++) {
        versionOffsets.add(rng.int(oldOffset + 1, 40));
      }
      const versions = Array.from(versionOffsets)
        .sort((a, b) => a - b)
        .map(off => ({ effectiveFrom: addDays(origin, off), spec: validateScheduleSpec(randomScheduleSpec(rng)) }));
      const shuffled = shuffleWith(rng, versions);
      trace.record(trial, 'rebase', `old=${oldActiveFrom} new=${newActiveFrom} vers=${versions.length}`);

      const rebase = rebaseScheduleVersions(shuffled, oldActiveFrom, newActiveFrom);
      const rebased = applyRebase(versions, rebase);

      const retainedStart = oldActiveFrom > newActiveFrom ? oldActiveFrom : newActiveFrom;
      for (let off = 0; off <= 45; off++) {
        const day = addDays(origin, off);
        const expectedOrig = naiveScheduleLookup(versions, day);
        assert.deepEqual(scheduleOn(shuffled, day), expectedOrig);
        assert.deepEqual(scheduleOn(versions, day), expectedOrig);
        if (day >= retainedStart) {
          assert.equal(sameScheduleSpec(naiveScheduleLookup(rebased, day), expectedOrig), true);
        }
      }

      if (newActiveFrom === oldActiveFrom) {
        assert.deepEqual(rebase, { dropped: [], moved: null });
        sameHits += 1;
      } else if (newActiveFrom > oldActiveFrom) {
        assert.equal(rebased.every(v => v.effectiveFrom >= newActiveFrom), true);
        assert.equal(sameScheduleSpec(naiveScheduleLookup(rebased, newActiveFrom), naiveScheduleLookup(versions, newActiveFrom)), true);
        laterHits += 1;
      } else if (versions.length > 0 && versions[0].effectiveFrom <= oldActiveFrom) {
        assert.deepEqual(rebase, { dropped: [], moved: { from: versions[0].effectiveFrom, to: newActiveFrom } });
        for (let off = newOffset; off < oldOffset; off++) {
          assert.equal(sameScheduleSpec(naiveScheduleLookup(rebased, addDays(origin, off)), versions[0].spec), true);
        }
        earlierExplicitHits += 1;
      } else if (versions.length > 0) {
        assert.deepEqual(rebase, { dropped: [], moved: null });
        for (let off = newOffset; off < oldOffset; off++) {
          assert.equal(sameScheduleSpec(naiveScheduleLookup(rebased, addDays(origin, off)), EVERY_DAY_SCHEDULE), true);
        }
        earlierImplicitHits += 1;
      }
    }

    assert.ok(laterHits >= 20, `non-vacuous guard: laterHits=${laterHits}`);
    assert.ok(sameHits >= 20, `non-vacuous guard: sameHits=${sameHits}`);
    assert.ok(earlierExplicitHits >= 10, `non-vacuous guard: earlierExplicitHits=${earlierExplicitHits}`);
    assert.ok(earlierImplicitHits >= 10, `non-vacuous guard: earlierImplicitHits=${earlierImplicitHits}`);
  });
});

test('PBT: validatePauseSpans and isPausedOn match naive day-by-day coverage including adjacent half-open spans', () => {
  runDeterministicSimulation(0x5C4ED003, ({ rng, trace }) => {
    const origin = '2026-03-01';
    const horizon = 50;
    let overlapHits = 0;
    let multiNonOverlapHits = 0;
    let adjacentHits = 0;

    for (let trial = 1; trial <= 120; trial++) {
      const spans = [];
      if (trial % 2 === 0) {
        // Construct guaranteed valid multi-span sequences with deliberate adjacent half-open seams.
        const count = rng.int(2, 4);
        let cursor = rng.int(0, 8);
        for (let i = 0; i < count && cursor < horizon - 2; i++) {
          const isLast = i === count - 1;
          const openEnded = isLast && rng.chance(0.35);
          if (openEnded) {
            spans.push({ startDate: addDays(origin, cursor), resumeDate: null });
            break;
          }
          const endOff = Math.min(horizon, cursor + rng.int(1, 8));
          spans.push({ startDate: addDays(origin, cursor), resumeDate: addDays(origin, endOff) });
          const adjacent = rng.chance(0.55);
          if (adjacent && i + 1 < count && endOff < horizon - 2) adjacentHits += 1;
          cursor = adjacent ? endOff : endOff + rng.int(1, 4);
        }
      } else {
        const spanCount = rng.int(0, 6);
        for (let i = 0; i < spanCount; i++) {
          const startOff = rng.int(0, horizon - 2);
          const openEnded = rng.chance(0.25);
          const endOff = openEnded ? null : rng.int(startOff + 1, horizon);
          spans.push({
            startDate: addDays(origin, startOff),
            resumeDate: endOff === null ? null : addDays(origin, endOff),
          });
        }
      }

      const dayCounts = Array.from({ length: horizon + 2 }, () => 0);
      for (const span of spans) {
        for (let off = 0; off < dayCounts.length; off++) {
          const day = addDays(origin, off);
          if (span.startDate <= day && (span.resumeDate === null || day < span.resumeDate)) {
            dayCounts[off] += 1;
          }
        }
      }
      const hasOverlap = dayCounts.some(c => c > 1);
      const shuffled = shuffleWith(rng, spans);
      trace.record(trial, 'pauses', `spans=${spans.length} overlap=${hasOverlap}`);

      if (hasOverlap) {
        overlapHits += 1;
        assert.throws(() => validatePauseSpans(spans), violates('PAUSE_OVERLAP'));
        assert.throws(() => validatePauseSpans(shuffled), violates('PAUSE_OVERLAP'));
      } else {
        if (spans.length >= 2) multiNonOverlapHits += 1;
        validatePauseSpans(spans);
        validatePauseSpans(shuffled);
        for (let off = 0; off < dayCounts.length; off++) {
          const day = addDays(origin, off);
          assert.equal(isPausedOn(spans, day), dayCounts[off] === 1);
          assert.equal(isPausedOn(shuffled, day), dayCounts[off] === 1);
        }
      }
    }

    assert.ok(overlapHits >= 20, `non-vacuous guard: overlapHits=${overlapHits}`);
    assert.ok(multiNonOverlapHits >= 40, `non-vacuous guard: multiNonOverlapHits=${multiNonOverlapHits}`);
    assert.ok(adjacentHits >= 20, `non-vacuous guard: adjacentHits=${adjacentHits}`);
  });
});
