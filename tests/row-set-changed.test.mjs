import test from 'node:test';
import assert from 'node:assert/strict';

const cases = [
  ['first load', [], ['a'], false],
  ['empty first load', [], [], false],
  ['added row', ['a', 'b'], ['a', 'b', 'c'], true],
  ['removed row', ['a', 'b', 'c'], ['a', 'c'], true],
  ['reordered rows', ['a', 'b'], ['b', 'a'], false],
  ['unchanged rows', ['a'], ['a'], false],
  ['same-length replacement', ['a', 'b'], ['a', 'c'], true],
  ['removed last row', ['a'], [], true],
];

for (const [name, oldIds, newIds, expected] of cases) {
  test(`rowSetChanged: ${name}`, async () => {
    const { rowSetChanged } = await import('../entry/src/main/ets/presentation/RowSetChanged.ts');
    assert.equal(rowSetChanged(oldIds, newIds), expected);
  });
}
