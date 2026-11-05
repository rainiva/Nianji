import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circleUnit, dailyCircles, subtaskCircles, sequentialCircles, longGoalCircles
} from '../entry/src/main/ets/domain/CountCircles.ts';

test('the unit is the smallest 1/2/3/5 x 10^k that keeps at most ten circles', () => {
  const cases = [[1, 1], [7, 1], [10, 1], [11, 2], [20, 2], [31, 5], [320, 50], [500, 50], [30000, 3000], [100000, 10000]];
  for (const [target, unit] of cases) assert.equal(circleUnit(target), unit, `target ${target}`);
  assert.throws(() => circleUnit(0));
  assert.throws(() => circleUnit(2.5));
});

test('daily circles fill by actual quantity and never exceed the target', () => {
  assert.deepEqual(dailyCircles(500, 320), { unit: 50, segments: [{ circles: 10, filled: 6.4 }], overflow: 0 });
  assert.deepEqual(dailyCircles(500, null), { unit: 50, segments: [{ circles: 10, filled: 0 }], overflow: 0 });
  assert.deepEqual(dailyCircles(500, 700), { unit: 50, segments: [{ circles: 10, filled: 10 }], overflow: 200 });
  assert.deepEqual(dailyCircles(1, 1), { unit: 1, segments: [{ circles: 1, filled: 1 }], overflow: 0 });
});

test('a short last circle fills completely when the target is reached', () => {
  assert.deepEqual(dailyCircles(320, 310).segments, [{ circles: 7, filled: 6.5 }]);
  assert.deepEqual(dailyCircles(320, 320).segments, [{ circles: 7, filled: 7 }]);
  const large = dailyCircles(30000, 19600);
  assert.equal(large.unit, 3000);
  assert.equal(large.segments[0].circles, 10);
  assert.ok(Math.abs(large.segments[0].filled - 19600 / 3000) < 1e-9);
});

test('subtasks split the circles into segments by their own targets', () => {
  assert.deepEqual(subtaskCircles([200, 300], [200, null]),
    { unit: 50, segments: [{ circles: 4, filled: 4 }, { circles: 6, filled: 0 }], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, 120]).segments,
    [{ circles: 4, filled: 4 }, { circles: 6, filled: 2.4 }]);
  assert.equal(subtaskCircles([200, 300], [400, 300]).overflow, 200);
  assert.equal(subtaskCircles([200, 300], [null, null]).overflow, 0);
});

test('many small subtasks coarsen the unit until the circles fit', () => {
  const result = subtaskCircles([14, 14, 14, 14, 14, 15, 15], [null, null, null, null, null, null, null]);
  assert.equal(result.unit, 20);
  assert.deepEqual(result.segments.map(s => s.circles), [1, 1, 1, 1, 1, 1, 1]);
  assert.throws(() => subtaskCircles([200], [null, null]));
});

test('sequential circles show every chapter up to thirty, otherwise the current ten', () => {
  assert.deepEqual(sequentialCircles(28, 7), { firstOrdinal: 1, circles: 28, filled: 7 });
  assert.deepEqual(sequentialCircles(30, 29), { firstOrdinal: 1, circles: 30, filled: 29 });
  assert.deepEqual(sequentialCircles(80, 37), { firstOrdinal: 31, circles: 10, filled: 7 });
  assert.deepEqual(sequentialCircles(85, 84), { firstOrdinal: 81, circles: 5, filled: 4 });
  assert.throws(() => sequentialCircles(8, 8));
});

test('long goals use a row up to thirty units, otherwise the 108-circle lotus', () => {
  assert.deepEqual(longGoalCircles(186400, 1000000), { circles: 108, filled: 20, reached: false });
  assert.deepEqual(longGoalCircles(1000000, 1000000), { circles: 108, filled: 108, reached: true });
  assert.deepEqual(longGoalCircles(0, 31), { circles: 108, filled: 0, reached: false });
  assert.deepEqual(longGoalCircles(3, 10), { circles: 10, filled: 3, reached: false });
  assert.deepEqual(longGoalCircles(12, 10), { circles: 10, filled: 10, reached: true });
});
