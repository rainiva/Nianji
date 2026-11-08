import test from 'node:test';
import assert from 'node:assert/strict';
import { barStates } from '../entry/src/main/ets/presentation/BarStates.ts';

test('short content keeps both bars flat', () => {
  assert.deepEqual(barStates(0, true), { headerGlass: false, tabGlass: false });
});

test('each bar follows the content beneath its own edge', () => {
  assert.deepEqual(barStates(0, false), { headerGlass: false, tabGlass: true });
  assert.deepEqual(barStates(1, false), { headerGlass: true, tabGlass: true });
  assert.deepEqual(barStates(100, true), { headerGlass: true, tabGlass: false });
});

test('top overscroll is treated as zero', () => {
  assert.deepEqual(barStates(-20, true), barStates(0, true));
  assert.deepEqual(barStates(-20, false), barStates(0, false));
});
