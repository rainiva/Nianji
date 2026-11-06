import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circleUnit, dailyCircles, subtaskCircles, sequentialCircles, longGoalCircles
} from '../entry/src/main/ets/domain/CountCircles.ts';

const seg = (circles, filled, lastCircle = null) => ({ circles, filled, lastCircle });

test('the unit divides the target evenly into five to ten circles when it can', () => {
  const even = [[7, 1], [10, 1], [20, 2], [49, 7], [108, 12], [320, 32], [500, 50], [3000, 300], [30000, 3000], [100000, 10000]];
  for (const [target, unit] of even) assert.equal(circleUnit(target), unit, `target ${target}`);
});

test('otherwise the unit is the smallest 1/2/3/5 x 10^k that keeps at most ten circles', () => {
  const nice = [[1, 1], [3, 1], [11, 2], [13, 2], [22, 3], [31, 5], [33, 5], [47, 5]];
  for (const [target, unit] of nice) assert.equal(circleUnit(target), unit, `target ${target}`);
  assert.throws(() => circleUnit(0));
  assert.throws(() => circleUnit(2.5));
});

test('daily circles fill by actual quantity and never exceed the target', () => {
  assert.deepEqual(dailyCircles(500, 320), { unit: 50, segments: [seg(10, 6.4)], overflow: 0 });
  assert.deepEqual(dailyCircles(500, null), { unit: 50, segments: [seg(10, 0)], overflow: 0 });
  assert.deepEqual(dailyCircles(3000, 3400), { unit: 300, segments: [seg(10, 10)], overflow: 400 });
  assert.deepEqual(dailyCircles(49, 21), { unit: 7, segments: [seg(7, 3)], overflow: 0 });
  assert.deepEqual(dailyCircles(108, 108), { unit: 12, segments: [seg(9, 9)], overflow: 0 });
  assert.deepEqual(dailyCircles(1, 1), { unit: 1, segments: [seg(1, 1)], overflow: 0 });
  const large = dailyCircles(30000, 19600);
  assert.deepEqual([large.unit, large.segments[0].circles, large.segments[0].lastCircle], [3000, 10, null]);
  assert.ok(Math.abs(large.segments[0].filled - 19600 / 3000) < 1e-9);
});

test('when the target does not divide evenly the last circle stands for the remainder', () => {
  assert.deepEqual(dailyCircles(13, 7), { unit: 2, segments: [seg(7, 3.5, 1)], overflow: 0 });
  assert.deepEqual(dailyCircles(13, 12).segments, [seg(7, 6, 1)]);
  assert.deepEqual(dailyCircles(13, 13).segments, [seg(7, 7, 1)]);
  assert.deepEqual(dailyCircles(22, 22).segments, [seg(8, 8, 1)]);
  assert.deepEqual(dailyCircles(47, null).segments, [seg(10, 0, 2)]);
});

test('subtask circles share a unit that divides every part', () => {
  assert.deepEqual(subtaskCircles([21, 28], [21, null]), { unit: 7, segments: [seg(3, 3), seg(4, 0)], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, null]), { unit: 50, segments: [seg(4, 4), seg(6, 0)], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, 120]).segments, [seg(4, 4), seg(6, 2.4)]);
  assert.deepEqual(subtaskCircles([150, 300], [150, null]).segments, [seg(3, 3), seg(6, 0)]);
  assert.equal(subtaskCircles([200, 300], [400, 300]).overflow, 200);
  assert.equal(subtaskCircles([200, 300], [null, null]).overflow, 0);
});

test('subtasks keep the five-circle floor and otherwise coarsen a 1/2/3/5 unit until the circles fit', () => {
  assert.deepEqual(subtaskCircles([7, 7], [7, null]), { unit: 2, segments: [seg(4, 4, 1), seg(4, 0, 1)], overflow: 0 });
  const many = subtaskCircles([14, 14, 14, 14, 14, 15, 15], [null, null, null, null, null, null, null]);
  assert.equal(many.unit, 20);
  assert.deepEqual(many.segments.map(s => [s.circles, s.lastCircle]), [[1, 14], [1, 14], [1, 14], [1, 14], [1, 14], [1, 15], [1, 15]]);
  assert.deepEqual(subtaskCircles([13], [7]), dailyCircles(13, 7));
  assert.throws(() => subtaskCircles([200], [null, null]));
});

test('the largest goals are converted at once', () => {
  const started = Date.now();
  const largest = dailyCircles(Number.MAX_SAFE_INTEGER, null);
  assert.equal(largest.unit, 1e15);
  assert.equal(largest.segments[0].circles, 10);
  assert.equal(subtaskCircles([Number.MAX_SAFE_INTEGER - 1, 1], [null, null]).segments.length, 2);
  assert.ok(Date.now() - started < 50, 'converting must not scan divisors');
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
