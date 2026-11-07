import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOTUS_PETALS, LOTUS_SPAN, petalPoints, lotusPaths } from '../entry/src/main/ets/presentation/LotusLayout.ts';

// 设计稿每瓣的局部路径经平移、旋转后，与设计坐标系中的绝对点比较。
function designPetals() {
  const html = readFileSync(new URL('../docs/design/stats.html', import.meta.url), 'utf8');
  const start = html.indexOf('<svg class="lotus"');
  const svg = html.slice(start, html.indexOf('</svg>', start));
  const petals = [];
  for (const m of svg.matchAll(/d="([^"]+)" transform="translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)"/g)) {
    const nums = m[1].match(/-?[\d.]+/g).map(Number);
    const [tx, ty, deg] = [Number(m[2]), Number(m[3]), Number(m[4]) * Math.PI / 180];
    const points = [];
    for (let k = 0; k < nums.length; k += 2) {
      points.push([tx + nums[k] * Math.cos(deg) - nums[k + 1] * Math.sin(deg), ty + nums[k] * Math.sin(deg) + nums[k + 1] * Math.cos(deg)]);
    }
    petals.push(points);
  }
  return petals;
}

test('the 108 petals follow the design within rounding', () => {
  const design = designPetals();
  assert.equal(design.length, LOTUS_PETALS);
  assert.equal(LOTUS_SPAN, 264);
  design.forEach((points, i) => {
    const ours = petalPoints(i);
    assert.equal(ours.length, points.length);
    points.forEach((p, k) => assert.ok(Math.hypot(p[0] - ours[k].x, p[1] - ours[k].y) < 0.25, `petal ${i} point ${k}`));
  });
});

test('filled petals start from the centre and the paths are absolute pixel coordinates', () => {
  const paths = lotusPaths(2, 264);
  assert.equal((paths.filled.match(/M/g) ?? []).length, 2);
  assert.equal((paths.empty.match(/M/g) ?? []).length, 106);
  const first = petalPoints(0)[0];
  assert.ok(paths.filled.startsWith(`M${(first.x + 132).toFixed(2)} ${(first.y + 132).toFixed(2)} C`));
  assert.ok(/^[MCZ0-9. -]+$/.test(paths.filled + paths.empty));
  const none = lotusPaths(0, 180);
  assert.equal(none.filled, '');
  assert.equal((none.empty.match(/M/g) ?? []).length, 108);
  const all = lotusPaths(108, 180);
  assert.equal(all.empty, '');
  assert.throws(() => lotusPaths(109, 180));
});
