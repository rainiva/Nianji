import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pagodaFill, sequenceFill, everReached, heapSize, yearLayers, startOfYearFill, HEAP_FULL_DAYS
} from '../entry/src/main/ets/domain/Pagoda.ts';

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ''} ${actual} != ${expected}`);

test('the tower fills by share of the long-term goal and stops at full', () => {
  assert.equal(pagodaFill(0, 100000), 0);
  close(pagodaFill(38260, 100000), 0.3826);
  assert.equal(pagodaFill(100000, 100000), 1);
  assert.equal(pagodaFill(250000, 100000), 1);
  // 目标不超过 30 的同样按比例，不再一单位一圈。
  close(pagodaFill(18, 30), 0.6);
  assert.throws(() => pagodaFill(-1, 10));
  assert.throws(() => pagodaFill(5, 0));
  assert.throws(() => pagodaFill(1.5, 10));
});

test('a sequential reading fills by finished parts plus the share of the part in progress', () => {
  close(sequenceFill(3, 12, 28, 10), (3 + 12 / 28) / 10);
  assert.equal(sequenceFill(0, 0, 28, 10), 0);
  assert.equal(sequenceFill(10, 0, 28, 10), 1);
  assert.equal(sequenceFill(12, 5, 28, 10), 1);
  assert.throws(() => sequenceFill(1, 28, 28, 10));
  assert.throws(() => sequenceFill(1, 0, 28, 0));
});

test('a goal counts as reached if the current one is met or any replaced one was met on its last day', () => {
  assert.equal(everReached(10000, 9999, []), false);
  assert.equal(everReached(10000, 10000, []), true);
  assert.equal(everReached(null, 50000, []), false);
  // 达到 1 万后换成 10 万：以前圆满过，仍算达到。
  assert.equal(everReached(100000, 12000, [{ goal: 10000, totalOnReplacedDay: 10400 }]), true);
  // 还没达到就换掉了：不算。
  assert.equal(everReached(100000, 12000, [{ goal: 20000, totalOnReplacedDay: 11000 }]), false);
  // 替换当天正好达到也算。
  assert.equal(everReached(null, 9000, [{ goal: 9000, totalOnReplacedDay: 9000 }]), true);
  // 按当前记录重算：删掉记录后，替换当天的累计变少，就不再算达到。
  assert.equal(everReached(100000, 9000, [{ goal: 10000, totalOnReplacedDay: 9000 }]), false);
});

test('the sand heap grows fast in the first year, then a little each year, and is full at three years', () => {
  assert.equal(heapSize(0), 0);
  close(heapSize(365), 0.62);
  assert.equal(heapSize(HEAP_FULL_DAYS), 1);
  assert.equal(HEAP_FULL_DAYS, 1095);
  assert.equal(heapSize(2190), 1);
  close(heapSize(30), 0.62 * Math.log(31) / Math.log(366));
  // 第二年添的比第三年多，但这三年每年都在长。
  const year = d => heapSize(d * 365);
  assert.ok(year(2) - year(1) > year(3) - year(2));
  for (let y = 1; y < 3; y++) assert.ok(year(y + 1) > year(y), `year ${y}`);
  assert.equal(year(4), 1);
  let previous = 0;
  for (let d = 0; d <= 4000; d += 7) { const size = heapSize(d); assert.ok(size >= previous, `day ${d}`); previous = size; }
  assert.throws(() => heapSize(-1));
  assert.throws(() => heapSize(1.5));
});

test('year layers stack from the bottom, the amount before using the app first, and add up to the fill', () => {
  const layers = yearLayers(2000, [{ year: 2024, amount: 8000 }, { year: 2025, amount: 14000 }, { year: 2026, amount: 14260 }], 100000);
  assert.deepEqual(layers.map(layer => layer.year), [null, 2024, 2025, 2026]);
  close(layers[0].from, 0); close(layers[0].to, 0.02);
  close(layers[1].from, 0.02); close(layers[1].to, 0.10);
  close(layers[3].to, 0.3826);
  for (let i = 1; i < layers.length; i++) close(layers[i].from, layers[i - 1].to);
  // 没有使用前累计时不出这一层；数为 0 的年份不出层。
  assert.deepEqual(yearLayers(0, [{ year: 2025, amount: 0 }, { year: 2026, amount: 50 }], 100).map(l => l.year), [2026]);
  // 超过目标时按“到满为止”截住，最上一层到 1 为止，之后的年份不出层。
  const over = yearLayers(0, [{ year: 2025, amount: 80 }, { year: 2026, amount: 50 }, { year: 2027, amount: 10 }], 100);
  assert.deepEqual(over.map(l => [l.year, l.from, l.to]), [[2025, 0, 0.8], [2026, 0.8, 1]]);
  assert.deepEqual(yearLayers(0, [], 100), []);
});

test('the start-of-year height is the fill without this year, and stays put when nothing was recorded this year', () => {
  close(startOfYearFill(38260, 14260, 100000), 0.24);
  close(startOfYearFill(38260, 0, 100000), 0.3826);
  assert.equal(startOfYearFill(120000, 30000, 100000), 0.9);
  assert.equal(startOfYearFill(500, 500, 1000), 0);
  assert.throws(() => startOfYearFill(10, 20, 100));
});
