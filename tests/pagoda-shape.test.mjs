import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pagodaDrawing, detailCrop, isTowerPart, sandPieces, sandSurface, layerBands, sandGrains, PAGODA_VIEW_WIDTH, PAGODA_VIEW_HEIGHT
} from '../entry/src/main/ets/presentation/PagodaShape.ts';

const tower = (fill, gold = false) => ({ kind: 'PAGODA', fill, gold });
const heap = fill => ({ kind: 'HEAP', fill, gold: false });
const numbers = commands => (commands.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
const parts = drawing => drawing.pieces.map(piece => piece.part);
const px = (y, height) => (y - 66) * height / PAGODA_VIEW_HEIGHT;

// 拆出每条命令的终点；A 命令另查半径为正。
function points(commands) {
  const result = [];
  for (const m of commands.matchAll(/([MLQCAZ])([^MLQCAZ]*)/g)) {
    const values = numbers(m[2]);
    if (m[1] === 'A') {
      for (let i = 0; i < values.length; i += 7) {
        assert.ok(values[i] > 0 && values[i + 1] > 0, `arc radius ${commands}`);
        result.push([values[i + 5], values[i + 6]]);
      }
    } else {
      for (let i = 0; i + 1 < values.length; i += 2) result.push([values[i], values[i + 1]]);
    }
  }
  return result;
}

test('the same input always draws the same paths', () => {
  assert.deepEqual(pagodaDrawing(tower(0.42), 300, true), pagodaDrawing(tower(0.42), 300, true));
  assert.deepEqual(pagodaDrawing(heap(0.3), 56, false), pagodaDrawing(heap(0.3), 56, false));
});

test('every piece stays inside the viewport', () => {
  const inputs = [tower(0), tower(0.5), tower(1, true), heap(0.01), heap(1)];
  for (const height of [56, 600]) {
    for (const input of inputs) {
      const d = pagodaDrawing(input, height, true);
      assert.ok(Math.abs(d.width - PAGODA_VIEW_WIDTH * height / PAGODA_VIEW_HEIGHT) < 1e-9);
      assert.equal(d.height, height);
      for (const piece of d.pieces) {
        for (const [x, y] of points(piece.commands)) {
          assert.ok(x >= -0.01 && x <= d.width + 0.01 && y >= -0.01 && y <= d.height + 0.01,
            `${input.kind} ${piece.part} (${x}, ${y}) outside ${d.width}×${d.height}`);
        }
      }
    }
  }
});

test('a gold tower differs from an unfinished one only in colour', () => {
  const plain = pagodaDrawing(tower(1, false), 300, true);
  const gold = pagodaDrawing(tower(1, true), 300, true);
  assert.deepEqual(gold.pieces.map(p => [p.part, p.commands, p.seam]), plain.pieces.map(p => [p.part, p.commands, p.seam]));
  const inkOf = (d, part) => d.pieces.filter(p => p.part === part).map(p => p.ink);
  for (const part of ['BASE', 'BODY', 'EAVE', 'SPIRE', 'PEARL', 'RING']) {
    assert.ok(inkOf(plain, part).every(ink => ink === 'EMPTY'), part);
    assert.ok(inkOf(gold, part).every(ink => ink === 'GOLD'), part);
  }
  assert.deepEqual(inkOf(gold, 'PETAL'), ['SAGE', 'SAGE', 'SAGE', 'SAGE']);
  // 中瓣位置只留一圈缝切出两侧的月牙，本身填纸色，不再是淡绿背光。
  assert.deepEqual(inkOf(gold, 'GLOW'), ['PAPER']);
  assert.deepEqual(inkOf(plain, 'GLOW'), ['PAPER']);
  assert.ok(plain.pieces.find(p => p.part === 'GLOW').seam > 0);
});

test('a sand heap grows with its size, has no tower and is never gold', () => {
  const widths = [0.1, 0.4, 0.7, 1].map(fill => {
    const piece = pagodaDrawing(heap(fill), 300, true).pieces.find(p => p.part === 'HEAP');
    assert.equal(piece.ink, 'SAND');
    const xs = points(piece.commands).map(point => point[0]);
    return Math.max(...xs) - Math.min(...xs);
  });
  for (let i = 1; i < widths.length; i++) assert.ok(widths[i] > widths[i - 1], `${widths}`);
  // 视口高 780px 时一单位即一像素：满堆底宽为碗口底宽（480）的 1.3 倍；碗口不随沙堆放大，不切掉低瓣。
  const fullPieces = pagodaDrawing(heap(1), 780, true).pieces;
  const span = part => { const xs = points(fullPieces.find(p => p.part === part).commands).map(point => point[0]); return Math.max(...xs) - Math.min(...xs); };
  assert.ok(Math.abs(span('HEAP') - 624) < 0.5, `heap ${span('HEAP')}`);
  assert.ok(Math.abs(span('BOWL') - 540) < 0.5, `bowl ${span('BOWL')}`);
  const empty = parts(pagodaDrawing(heap(0), 300, true));
  assert.ok(!empty.includes('HEAP') && !empty.includes('BOWL'));
  const full = pagodaDrawing(heap(1), 300, true);
  for (const part of ['BASE', 'BODY', 'EAVE', 'SPIRE', 'PEARL', 'RING', 'DOOR']) assert.ok(!parts(full).includes(part), part);
  assert.ok(full.pieces.every(p => p.ink !== 'GOLD'));
});

test('paths are pre-scaled to pixels', () => {
  for (const input of [tower(0.5), heap(0.6)]) {
    const small = pagodaDrawing(input, 300, true), big = pagodaDrawing(input, 600, true);
    small.pieces.forEach((piece, i) => {
      const a = numbers(piece.commands), b = numbers(big.pieces[i].commands);
      assert.equal(a.length, b.length);
      // A 命令的两个标志位不随尺寸变（0 与 1），其余数值翻倍。
      a.forEach((value, j) => assert.ok(Math.abs(b[j] - 2 * value) < 0.02 || (value === b[j] && (value === 0 || value === 1)), `${piece.part} ${value} → ${b[j]}`));
      assert.ok(Math.abs(big.pieces[i].seam - 2 * piece.seam) < 1e-9);
    });
  }
});

test('the list mark leaves out rings and the door', () => {
  assert.ok(!parts(pagodaDrawing(tower(0.5), 56, false)).some(part => part === 'RING' || part === 'DOOR'));
  const detail = parts(pagodaDrawing(tower(0.5), 300, true));
  assert.equal(detail.filter(part => part === 'RING').length, 2);
  assert.equal(detail.filter(part => part === 'DOOR').length, 1);
});

test('the sand surface runs from the base to the top of the tower body', () => {
  close(pagodaDrawing(tower(0), 300, false).sandTop, px(772, 300));
  close(pagodaDrawing(tower(1), 300, false).sandTop, px(346, 300));
  close(pagodaDrawing(tower(0.5), 300, false).sandTop, px(559, 300));
  assert.equal(pagodaDrawing(heap(0.5), 300, false).sandTop, 300);
});

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

test('pieces are drawn back to front: petals, glow, tower, spire', () => {
  const order = parts(pagodaDrawing(tower(0.5), 300, true));
  assert.deepEqual(order.slice(0, 5), ['PETAL', 'PETAL', 'PETAL', 'PETAL', 'GLOW']);
  const lastTower = Math.max(...order.map((part, i) => isTowerPart(part) ? i : -1));
  assert.ok(lastTower < order.indexOf('SPIRE') && order.indexOf('SPIRE') < order.indexOf('PEARL'));
  assert.deepEqual(['BASE', 'BODY', 'EAVE', 'SPIRE', 'GLOW', 'HEAP'].map(isTowerPart), [true, true, true, false, false, false]);
  const heapOrder = parts(pagodaDrawing(heap(0.5), 300, true));
  assert.deepEqual(heapOrder, ['PETAL', 'PETAL', 'PETAL', 'PETAL', 'BOWL', 'GLOW', 'HEAP']);
});

test('list sand is the tower body cut off at the sand surface, in straight lines only', () => {
  assert.deepEqual(sandPieces(tower(0), 300), []);
  assert.deepEqual(sandPieces(tower(1, true), 300), []);
  assert.deepEqual(sandPieces(heap(0.5), 300), []);
  const full = sandPieces(tower(1), 300);
  assert.equal(full.length, 11);
  assert.ok(full.every(p => isTowerPart(p.part) && p.ink === 'SAND' && p.seam === 0 && !/[QCA]/.test(p.commands)));
  for (const fill of [0.05, 0.37, 0.5, 0.93]) {
    const top = pagodaDrawing(tower(fill), 300, false).sandTop;
    const pieces = sandPieces(tower(fill), 300);
    assert.ok(pieces.length > 0 && pieces.length <= 11);
    for (const piece of pieces) {
      for (const [, y] of points(piece.commands)) assert.ok(y >= top - 0.01 && y <= px(772, 300) + 0.01, `${fill} ${piece.part} ${y}`);
    }
  }
  // 沙越高，盖到的塔身片越多。
  assert.ok(sandPieces(tower(0.2), 300).length < sandPieces(tower(0.8), 300).length);
});

test('the detail sand surface bulges up in the middle, except when empty or full', () => {
  const half = sandSurface(tower(0.5), 300);
  const ys = points(half).map(point => point[1]);
  assert.ok(Math.min(...ys) < pagodaDrawing(tower(0.5), 300, true).sandTop - 1);
  assert.ok(Math.max(...ys) <= 300.01);
  // 路径数值取两位小数。
  const full = points(sandSurface(tower(1), 300)).map(point => point[1]);
  assert.ok(Math.abs(Math.min(...full) - px(346, 300)) < 0.01);
  const none = points(sandSurface(tower(0), 300)).map(point => point[1]);
  assert.ok(Math.abs(Math.min(...none) - px(772, 300)) < 0.01);
});

test('year bands mark every other year from the bottom of the tower', () => {
  const layers = [{ year: null, from: 0, to: 0.1 }, { year: 2024, from: 0.1, to: 0.3 }, { year: 2025, from: 0.3, to: 0.35 },
    { year: 2026, from: 0.35, to: 0.5 }];
  const bands = layerBands(layers, 300);
  assert.equal(bands.length, 2);
  close(bands[0].bottom, px(772 - 426 * 0.1, 300));
  close(bands[0].top, px(772 - 426 * 0.3, 300));
  close(bands[1].bottom, px(772 - 426 * 0.35, 300));
  close(bands[1].top, px(772 - 426 * 0.5, 300));
  assert.deepEqual(layerBands([], 300), []);
});

test('sand grains are fixed per task, small, faint and denser towards the bottom', () => {
  const a = sandGrains('task-a', tower(1), 300), b = sandGrains('task-b', tower(1), 300);
  assert.deepEqual(a, sandGrains('task-a', tower(1), 300));
  assert.notDeepEqual(a, b);
  // 填多少只露出多少：颗粒位置与填充比例无关。
  assert.deepEqual(sandGrains('task-a', tower(0.3), 300), a);
  const scale = 300 / PAGODA_VIEW_HEIGHT;
  let lower = 0, upper = 0;
  const middle = px((772 + 346) / 2, 300);
  for (const grain of a) {
    assert.ok(grain.points.length >= 6 && grain.points.length <= 10 && grain.points.length % 2 === 0);
    assert.ok(grain.alpha >= 0.07 && grain.alpha <= 0.24);
    const xs = grain.points.filter((_, i) => i % 2 === 0), ys = grain.points.filter((_, i) => i % 2 === 1);
    const cx = xs.reduce((s, v) => s + v, 0) / xs.length, cy = ys.reduce((s, v) => s + v, 0) / ys.length;
    for (let i = 0; i < xs.length; i++) assert.ok(Math.hypot(xs[i] - cx, ys[i] - cy) <= 3.6 * scale * 1.5 + 0.01);
    assert.ok(cx >= px(0, 300) && cx <= 684 * scale && cy >= px(346, 300) - 4 && cy <= px(772, 300) + 0.01);
    if (cy > middle) lower++; else upper++;
  }
  assert.ok(lower > upper * 1.3, `${lower} vs ${upper}`);
  assert.ok(a.some(g => g.light) && a.some(g => !g.light));
  const heapGrains = sandGrains('task-a', heap(0.5), 300);
  assert.ok(heapGrains.length > 0);
  assert.deepEqual(sandGrains('task-a', heap(0), 300), []);
});

test('a fill outside 0..1 or an empty size is refused', () => {
  for (const fill of [-0.1, NaN, 1.2]) assert.throws(() => pagodaDrawing(tower(fill), 300, true));
  assert.throws(() => pagodaDrawing(tower(0.5), 0, true));
});

// 详情页沙堆裁掉塔刹那段空白：裁掉的只有背光顶以上的空白，塔不裁。
test('the detail heap crops the empty top down to just above the glow; the tower is not cropped', () => {
  assert.equal(detailCrop('PAGODA'), 0);
  const crop = detailCrop('HEAP');
  assert.ok(crop > 0.15 && crop < 0.3, `crop ${crop}`);
  const height = 600;
  const top = Math.min(...pagodaDrawing(heap(1), height, true).pieces.flatMap(piece => points(piece.commands).map(([, y]) => y)));
  assert.ok(top >= crop * height, `heap drawing starts at ${top}, crop at ${crop * height}`);
  assert.ok(top - crop * height < 0.02 * height, 'only empty space is cropped');
});

// ForEach 只在键变化时重画：键里没有形状，进页动画与重读后的新沙面不会画出来（列表停在动画第一帧）。
test('the list mark redraws a piece whenever its shape, color or seam changes', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../entry/src/main/ets/pages/stats/PagodaMark.ets', import.meta.url), 'utf8');
  const keys = [...source.matchAll(/ForEach\(this\.pieces,[\s\S]*?\},\s*\(piece: PagodaPiece, index: number\): string => (`[^`]*`)\)/g)]
    .map(match => match[1]);
  assert.equal(keys.length, 1);
  for (const field of ['piece.commands', 'piece.ink', 'piece.seam']) assert.ok(keys[0].includes(field), `key lacks ${field}`);
  const piecesOnly = (sandOne, sandTwo) => sandPieces(tower(sandOne), 196).map(p => p.commands).join() !== sandPieces(tower(sandTwo), 196).map(p => p.commands).join();
  // 同一组部位在不同沙面下形状不同，所以键必须随形状变。
  assert.ok(piecesOnly(0.05, 0.13));
});

// 详情画布按 px 绘制；Path2D 不写单位时默认按 vp，沙粒会被放大约三倍落到画布外、全被裁掉。
test('every Path2D on the detail canvas is built in px', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../entry/src/main/ets/pages/stats/PagodaCanvas.ets', import.meta.url), 'utf8');
  const made = [...source.matchAll(/new Path2D\(([^)]*)\)/g)].map(match => match[1]);
  assert.ok(made.length >= 2);
  for (const args of made) assert.match(args, /LengthMetricsUnit\.PX/, `new Path2D(${args})`);
});

// 两层塔基是一整片阶梯形：各层分开垫缝时，上层的纸色缝会咬掉下层两肩，金塔与空塔露出切口而沙塔没有。
test('the two-tier base is one stepped piece, so its seam only rings the outside', () => {
  for (const input of [tower(0), tower(1, true)]) {
    const bases = pagodaDrawing(input, 300, true).pieces.filter(piece => piece.part === 'BASE');
    assert.equal(bases.length, 1);
    assert.equal(points(bases[0].commands).length, 8, 'stepped outline has eight corners');
  }
  const sand = sandPieces(tower(0.02), 300).filter(piece => piece.part === 'BASE');
  assert.equal(sand.length, 1);
});
