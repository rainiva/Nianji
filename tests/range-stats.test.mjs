import test from 'node:test';
import assert from 'node:assert/strict';

import { reachedGoalInRange, taskReachedMilestoneInRange } from '../entry/src/main/ets/domain/RangeStats.ts';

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
