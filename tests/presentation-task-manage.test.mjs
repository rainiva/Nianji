import test from 'node:test';
import assert from 'node:assert/strict';
import { manageModel, moveItem, reorderedIds } from '../entry/src/main/ets/presentation/TaskManage.ts';

const today = '2026-11-07';
function task(id, sortOrder, archivedFrom = null) {
  return { id, sortOrder, archivedFrom, activeFrom: '2026-11-01', definition: {
    kind: 'COUNT', name: `日课${id}`, unit: '遍', scriptureId: null, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
  } };
}
const tasks = () => [task('c', 4, '2026-11-05'), task('b', 2, '2026-11-08'),
  task('d', 3, today), task('a', 1)];

test('management sorts tasks and separates effective archives from scheduled archives', () => {
  const input = tasks();
  const before = structuredClone(input);
  assert.deepEqual(manageModel(input, today), {
    active: [
      { taskId: 'a', name: '日课a', note: '', canUnarchive: false },
      { taskId: 'b', name: '日课b', note: '11月8日起归档', canUnarchive: true },
    ],
    archived: [
      { taskId: 'd', name: '日课d', note: '11月7日起', canUnarchive: true },
      { taskId: 'c', name: '日课c', note: '11月5日起', canUnarchive: true },
    ],
  });
  assert.deepEqual(input, before);
  assert.deepEqual(manageModel([], today), { active: [], archived: [] });
});

test('moving a row returns the requested order without changing its input', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(moveItem(ids, 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(ids, 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(ids, 1, 1), ids);
  assert.deepEqual(ids, ['a', 'b', 'c']);
});

test('reordering keeps every task with archived tasks following in their original sort order', () => {
  const input = tasks();
  const before = structuredClone(input);
  const activeOrder = ['b', 'a'];
  const ids = reorderedIds(input, activeOrder, today);
  assert.deepEqual(ids, ['b', 'a', 'd', 'c']);
  assert.deepEqual(ids.slice().sort(), input.map(item => item.id).sort());
  assert.deepEqual(input, before);
  assert.deepEqual(activeOrder, ['b', 'a']);
  assert.deepEqual(reorderedIds([], [], today), []);
});
