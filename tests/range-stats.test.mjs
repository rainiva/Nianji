import test from 'node:test';
import assert from 'node:assert/strict';

import { reachedGoalInRange, taskReachedMilestoneInRange } from '../entry/src/main/ets/domain/RangeStats.ts';
import { addDays } from '../entry/src/main/ets/domain/LocalDate.ts';
import { runDeterministicSimulation } from './sim/engine.mjs';

test('reachedGoalInRange detects crossing current long goal inside [from, to]', () => {
  const totals = new Map([
    ['2026-04-30', 90],
    ['2026-05-15', 105],
    ['2026-05-31', 120],
  ]);
  const totalThrough = (date) => {
    let best = 0;
    for (const [d, v] of totals) if (d <= date) best = v;
    return best;
  };
  assert.equal(reachedGoalInRange('2026-05-01', '2026-05-31', { goal: 100, replacedOn: null }, totalThrough), true);
  // Already met before from -> false
  assert.equal(reachedGoalInRange('2026-06-01', '2026-06-30', { goal: 100, replacedOn: null }, totalThrough), false);
  // Not yet met by to -> false
  assert.equal(reachedGoalInRange('2026-04-01', '2026-04-30', { goal: 100, replacedOn: null }, totalThrough), false);
});

test('reachedGoalInRange ignores goals already met by baseline before from', () => {
  const totalThrough = () => 1000;
  assert.equal(reachedGoalInRange('2026-05-01', '2026-05-31', { goal: 500, replacedOn: null }, totalThrough), false);
});

test('reachedGoalInRange caps replaced old goal evaluation at min(to, replacedOn)', () => {
  // Goal 100 replaced on 2026-05-10; reached 90 on 05-09, 120 on 05-20 (after replaced)
  const totalThrough = (date) => (date >= '2026-05-20' ? 120 : date >= '2026-05-09' ? 90 : 50);
  assert.equal(
    reachedGoalInRange('2026-05-01', '2026-05-31', { goal: 100, replacedOn: '2026-05-10' }, totalThrough),
    false
  );
  // If reached 100 on 2026-05-10 (on replacedOn) -> true
  const totalReachedOnReplace = (date) => (date >= '2026-05-10' ? 100 : 50);
  assert.equal(
    reachedGoalInRange('2026-05-01', '2026-05-31', { goal: 100, replacedOn: '2026-05-10' }, totalReachedOnReplace),
    true
  );
  // If replaced before from -> false
  assert.equal(
    reachedGoalInRange('2026-05-11', '2026-05-31', { goal: 100, replacedOn: '2026-05-10' }, totalReachedOnReplace),
    false
  );
});

test('taskReachedMilestoneInRange checks multiple candidates and returns single boolean', () => {
  const totalThrough = (date) => (date >= '2026-05-20' ? 200 : date >= '2026-05-05' ? 100 : 80);
  assert.equal(
    taskReachedMilestoneInRange(
      '2026-05-01',
      '2026-05-31',
      [
        { goal: 100, replacedOn: '2026-05-10' },
        { goal: 200, replacedOn: null },
      ],
      totalThrough
    ),
    true
  );
});

test('PBT: reachedGoalInRange matches naive first-hit-day oracle and fires at most once across disjoint partitions', () => {
  runDeterministicSimulation(0xA46E0001, ({ rng, trace }) => {
    const origin = '2026-01-01';
    const horizon = 32;
    let exactBeforeBoundaryHits = 0;
    let singleDayHitCount = 0;

    const naiveReachedInRange = (from, to, cand, baseline, prefix) => {
      if (baseline >= cand.goal) return false;
      for (let i = 0; i < horizon; i++) {
        const d = addDays(origin, i);
        if (cand.replacedOn !== null && d > cand.replacedOn) return false;
        if (prefix[i + 1] >= cand.goal) return d >= from && d <= to;
      }
      return false;
    };

    for (let trial = 1; trial <= 120; trial++) {
      const baseline = rng.int(0, 60);
      const dailyAdds = Array.from({ length: horizon }, () => (rng.chance(0.55) ? 0 : rng.int(1, 25)));
      const prefix = [baseline];
      for (let i = 0; i < horizon; i++) prefix.push(prefix[i] + dailyAdds[i]);

      const totalThrough = date => {
        if (date < origin) return baseline;
        for (let i = horizon - 1; i >= 0; i--) {
          if (addDays(origin, i) <= date) return prefix[i + 1];
        }
        return baseline;
      };

      const fromOff = rng.int(0, horizon - 1);
      const toOff = rng.chance(0.2) ? fromOff : rng.int(fromOff, horizon - 1);
      const from = addDays(origin, fromOff);
      const to = addDays(origin, toOff);

      const maxTotal = prefix[horizon];
      const beforeFromVal = prefix[fromOff];
      let goal;
      if (beforeFromVal >= 1 && rng.chance(0.25)) {
        goal = beforeFromVal;
        exactBeforeBoundaryHits += 1;
      } else if (fromOff === toOff && prefix[fromOff + 1] > beforeFromVal) {
        goal = prefix[fromOff + 1];
      } else if (rng.chance(0.35)) {
        goal = Math.max(1, rng.pick(prefix));
      } else {
        goal = rng.int(1, Math.max(2, maxTotal + 20));
      }
      const replacedOn = rng.chance(0.5) ? null : addDays(origin, rng.int(-2, horizon + 2));
      const candidate = { goal, replacedOn };

      const expected = naiveReachedInRange(from, to, candidate, baseline, prefix);
      if (fromOff === toOff && expected) singleDayHitCount += 1;
      trace.record(trial, 'range-goal', `goal=${goal} repl=${replacedOn ?? 'null'} [${from},${to}] exp=${expected}`);
      assert.equal(reachedGoalInRange(from, to, candidate, totalThrough), expected);

      const cut1 = rng.int(1, horizon - 2);
      const cut2 = rng.int(cut1 + 1, horizon - 1);
      const slices = [
        [addDays(origin, 0), addDays(origin, cut1 - 1)],
        [addDays(origin, cut1), addDays(origin, cut2 - 1)],
        [addDays(origin, cut2), addDays(origin, horizon - 1)],
      ];
      const hits = slices.filter(([a, b]) => reachedGoalInRange(a, b, candidate, totalThrough)).length;
      const wholeHit = reachedGoalInRange(addDays(origin, 0), addDays(origin, horizon - 1), candidate, totalThrough);
      assert.ok(hits <= 1);
      assert.equal(hits === 1, wholeHit);

      const others = Array.from({ length: rng.int(0, 3) }, () => ({
        goal: rng.int(1, Math.max(2, maxTotal + 20)),
        replacedOn: rng.chance(0.5) ? null : addDays(origin, rng.int(0, horizon - 1)),
      }));
      const candidates = [candidate, ...others];
      const expectedAny = candidates.some(c => naiveReachedInRange(from, to, c, baseline, prefix));
      assert.equal(taskReachedMilestoneInRange(from, to, candidates, totalThrough), expectedAny);
      assert.equal(taskReachedMilestoneInRange(from, to, candidates.slice().reverse(), totalThrough), expectedAny);
    }

    assert.ok(exactBeforeBoundaryHits >= 10, `non-vacuous guard: exactBeforeBoundaryHits=${exactBeforeBoundaryHits}`);
    assert.ok(singleDayHitCount >= 5, `non-vacuous guard: singleDayHitCount=${singleDayHitCount}`);
  });
});
