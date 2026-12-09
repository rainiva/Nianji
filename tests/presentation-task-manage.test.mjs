import test from 'node:test';
import assert from 'node:assert/strict';
import { manageModel, moveItem, reorderedIds } from '../entry/src/main/ets/presentation/TaskManage.ts';
import * as taskManage from '../entry/src/main/ets/presentation/TaskManage.ts';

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
      { taskId: 'a', name: '日课a', note: '普通日课 · 遍 · 11月1日开始', canUnarchive: false },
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

test('active rows distinguish same names by kind, unit and start date', () => {
  const count = task('count', 0);
  count.definition.name = '念佛';
  count.definition.unit = '声';
  count.activeFrom = '2026-11-05';
  const sequence = task('sequence', 1);
  sequence.definition = { ...sequence.definition, name: '念佛', kind: 'SEQUENTIAL', unit: null, scriptureId: 's1' };
  sequence.activeFrom = '2026-11-06';
  const fixed = task('fixed', 2);
  fixed.definition = { ...fixed.definition, name: '念佛', scriptureId: 's1', fixedChapterId: 'c1' };
  assert.deepEqual(manageModel([count, sequence, fixed], today).active.map(row => row.note), [
    '普通日课 · 声 · 11月5日开始', '顺序通读 · 11月6日开始', '固定品 · 遍 · 11月1日开始',
  ]);
});

test('active rows surface daily targets and fixed scripture source from today view while preserving archive notes', () => {
  const countSmall = { ...task('c1', 0), activeFrom: '2026-11-05', definition: { ...task('c1', 0).definition, name: '念佛号', unit: '声' } };
  const countLarge = { ...task('c2', 1), activeFrom: '2026-11-05', definition: { ...task('c2', 1).definition, name: '念佛号', unit: '声' } };
  const countOpen = { ...task('c3', 2), activeFrom: '2026-11-05', definition: { ...task('c3', 2).definition, name: '念佛', unit: '声' } };
  const seqGoal = { ...task('s1', 3), activeFrom: '2026-11-06', definition: { ...task('s1', 3).definition, name: '法华经', kind: 'SEQUENTIAL', unit: null, scriptureId: 'sc1' } };
  const seqOpen = { ...task('s2', 4), activeFrom: '2026-11-06', definition: { ...task('s2', 4).definition, name: '地藏经', kind: 'SEQUENTIAL', unit: null, scriptureId: 'sc2' } };
  const fixedGoal = { ...task('f1', 5), activeFrom: '2026-11-01', definition: { ...task('f1', 5).definition, name: '序品', unit: '遍', scriptureId: 'sc1', fixedChapterId: 'ch1' } };
  const fixedOpen = { ...task('f2', 6), activeFrom: '2026-11-01', definition: { ...task('f2', 6).definition, name: '普门品', unit: '遍', scriptureId: 'sc1', fixedChapterId: 'ch25' } };
  const scheduled = { ...task('b1', 7, '2026-11-08'), activeFrom: '2026-11-01', definition: { ...task('b1', 7).definition, name: '将归档', unit: '遍' } };
  const dayTask = (taskId, unit, target, fixedChapter = null) => ({
    taskId, name: '', kind: 'COUNT', unit, archived: false, target, subtasks: [], mode: null, actual: null,
    status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter, sequence: null,
  });
  const lotus = { scriptureTitle: '妙法莲华经', segmentUnit: '品', ordinal: 1, title: '序品' };
  const rows = manageModel(
    [countSmall, countLarge, countOpen, seqGoal, seqOpen, fixedGoal, fixedOpen, scheduled],
    today,
    [
      dayTask('c1', '声', 1000),
      dayTask('c2', '声', 10000),
      dayTask('c3', '声', null),
      dayTask('s1', '品', 2),
      dayTask('s2', '卷', null),
      dayTask('f1', '遍', 1, lotus),
      dayTask('f2', '遍', null, lotus),
      dayTask('b1', '遍', 108),
    ],
  ).active;
  assert.deepEqual(rows.map(row => row.note), [
    '每日 1,000 声 · 11月5日开始',
    '每日 10,000 声 · 11月5日开始',
    '普通日课 · 声 · 11月5日开始',
    '顺序通读 · 每日 2 品 · 11月6日开始',
    '顺序通读 · 11月6日开始',
    '妙法莲华经 · 每日 1 遍 · 11月1日开始',
    '妙法莲华经 · 遍 · 11月1日开始',
    '11月8日起归档',
  ]);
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

test('today reorder replaces only visible slots in sort order without mutating inputs', () => {
  const future = { ...task('f', 1), activeFrom: '2026-11-08' };
  const input = [task('c', 4), future, task('a', 0), task('x', 3, today), task('b', 2)];
  const before = structuredClone(input);
  const order = ['c', 'a', 'b'];
  assert.equal(typeof taskManage.todayReorder, 'function');
  assert.deepEqual(taskManage.todayReorder(input, order, today), ['c', 'f', 'a', 'x', 'b']);
  assert.deepEqual(input, before);
  assert.deepEqual(order, ['c', 'a', 'b']);
});

test('today reorder uses inclusive start and exclusive archive boundaries', () => {
  const startsToday = { ...task('a', 0), activeFrom: today };
  const archivesTomorrow = task('b', 2, '2026-11-08');
  const hidden = task('x', 1, today);
  assert.deepEqual(taskManage.todayReorder([archivesTomorrow, hidden, startsToday], ['b', 'a'], today),
    ['b', 'x', 'a']);
  assert.deepEqual(taskManage.todayReorder([], [], today), []);
  assert.deepEqual(taskManage.todayReorder([hidden], [], today), ['x']);
  assert.deepEqual(taskManage.todayReorder([startsToday], ['a'], today), ['a']);
});

test('today reorder rejects missing, duplicate, extra and invisible ids', () => {
  const input = [task('a', 0), task('b', 1), task('x', 2, today)];
  const before = structuredClone(input);
  for (const order of [['a'], ['a', 'a'], ['a', 'b', 'foreign'], ['a', 'foreign'], ['a', 'x'], []]) {
    const orderBefore = order.slice();
    assert.throws(() => taskManage.todayReorder(input, order, today),
      { name: 'Error', message: 'Today order does not match today tasks' });
    assert.deepEqual(order, orderBefore);
  }
  assert.deepEqual(input, before);
});

test('today reorder keeps off-plan collapsed tasks in place when visibleIds restricts draggable slots', () => {
  const input = [task('p1', 0), task('off', 1), task('p2', 2), task('arch', 3, today)];
  assert.deepEqual(taskManage.todayReorder(input, ['p2', 'p1'], today, ['p1', 'p2']),
    ['p2', 'off', 'p1', 'arch']);
});
