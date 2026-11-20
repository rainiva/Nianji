import test from 'node:test';
import assert from 'node:assert/strict';
import { pagodaDrawing, isTowerPart, PAGODA_VIEW_WIDTH, PAGODA_VIEW_HEIGHT } from '../entry/src/main/ets/presentation/PagodaShape.ts';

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
  assert.deepEqual(inkOf(gold, 'GLOW'), ['GLOW']);
});

test('a sand heap grows with its size, has no tower and is never gold', () => {
  const widths = [0.1, 0.4, 0.7, 1].map(fill => {
    const piece = pagodaDrawing(heap(fill), 300, true).pieces.find(p => p.part === 'HEAP');
    assert.equal(piece.ink, 'SAND');
    const xs = points(piece.commands).map(point => point[0]);
    return Math.max(...xs) - Math.min(...xs);
  });
  for (let i = 1; i < widths.length; i++) assert.ok(widths[i] > widths[i - 1], `${widths}`);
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

test('a fill outside 0..1 or an empty size is refused', () => {
  for (const fill of [-0.1, NaN, 1.2]) assert.throws(() => pagodaDrawing(tower(fill), 300, true));
  assert.throws(() => pagodaDrawing(tower(0.5), 0, true));
});
