import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COUNT_UNIT, FIXED_DEFAULTS, UNIT_CHOICES, buildFixedTask, kindHint, buildNewTask, buildSequenceTask,
  duplicateNameHint, largeNumberHint, startDateText, subtaskSumHint, subtaskSumState, targetHint, taskErrorField
} from '../entry/src/main/ets/presentation/TaskForm.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { errorMessage } from '../entry/src/main/ets/presentation/Errors.ts';
import { openServices } from './support/fixture.mjs';

const form = (changes = {}) => ({
  name: '念佛', unit: '声', dailyTarget: '500', longGoal: '', baseline: '', activeFrom: '2026-11-05', subtasks: [], ...changes,
});
const rows = (...pairs) => pairs.map(([name, target]) => ({ key: null, name, target }));

test('daily targets above the record limit show a field error and no circle hint', () => {
  for (const target of ['1000001', '5000000']) {
    assert.deepEqual(buildNewTask(form({ dailyTarget: target })), {
      task: null, errors: [{ field: 'dailyTarget', message: '每日目标不能超过 1,000,000' }],
    });
    assert.equal(targetHint(target, '声', []), null);
  }
  assert.equal(buildNewTask(form({ dailyTarget: '1000000' })).task.goal.dailyTarget, 1000000);
  assert.notEqual(targetHint('1000000', '声', []), null);
});

test('the unit shortcuts are the four common units and count tasks default to 声', () => {
  assert.deepEqual(UNIT_CHOICES, ['声', '遍', '部', '次']);
  assert.equal(DEFAULT_COUNT_UNIT, '声');
});

test('a filled form becomes the new task the service expects', () => {
  assert.deepEqual(buildNewTask(form()), {
    task: {
      definition: {
        kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
      },
      activeFrom: '2026-11-05', goal: { dailyTarget: 500, subtasks: [] }, newScripture: null,
    },
    errors: [],
  });
  const full = buildNewTask(form({
    longGoal: '1000000', baseline: '12000', subtasks: rows(['早课', '200'], ['', ''], ['晚课', '300']),
  }));
  assert.equal(full.task.definition.longGoal, 1000000);
  assert.equal(full.task.definition.baselineQuantity, 12000);
  assert.deepEqual(full.task.goal, { dailyTarget: 500, subtasks: [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }] });
  assert.equal(buildNewTask(form({ dailyTarget: '' })).task.goal.dailyTarget, null);
});

test('numbers that are not whole numbers are pointed out on their field', () => {
  assert.deepEqual(buildNewTask(form({ dailyTarget: 'abc' })), { task: null, errors: [{ field: 'dailyTarget', message: '请填写整数' }] });
  assert.deepEqual(buildNewTask(form({ baseline: '-1', longGoal: '1.5' })).errors, [
    { field: 'longGoal', message: '请填写整数' }, { field: 'baseline', message: '请填写整数' },
  ]);
  assert.deepEqual(buildNewTask(form({ subtasks: rows(['早课', '']) })).errors, [{ field: 'subtasks', message: '子项目标请填写整数' }]);
});

test('the subtask line checks the sum and three-state tone against the daily goal as the user types', () => {
  assert.deepEqual(subtaskSumState('500', rows(['早课', '200'], ['晚课', '250'])), { text: '子项合计 450，还差 50', tone: 'UNDER' });
  assert.deepEqual(subtaskSumState('500', rows(['早课', '300'], ['晚课', '300'])), { text: '子项合计 600，多了 100', tone: 'OVER' });
  assert.deepEqual(subtaskSumState('500', rows(['早课', '200'], ['晚课', '300'])), { text: '子项合计 500，与每日目标一致', tone: 'MATCH' });
  assert.deepEqual(subtaskSumState('', rows(['早课', '200'])), { text: '设子项须先填每日目标', tone: 'MISSING_TARGET' });
  assert.equal(subtaskSumState('500', rows(['', ''])), null);
  assert.equal(subtaskSumHint('500', rows(['早课', '200'], ['晚课', '250'])), '子项合计 450，还差 50');
  assert.equal(subtaskSumHint('', rows(['早课', '200'])), '设子项须先填每日目标');
  assert.equal(subtaskSumHint('500', rows(['', ''])), null);
});

test('large numbers show readable Chinese unit hints starting at 10,000', () => {
  assert.equal(largeNumberHint('', '声'), null);
  assert.equal(largeNumberHint('9999', '声'), null);
  assert.equal(largeNumberHint('abc', '声'), null);
  assert.equal(largeNumberHint('10000', '声'), '1 万声');
  assert.equal(largeNumberHint('12500', '声'), '1.25 万声');
  assert.equal(largeNumberHint('100000', '声'), '10 万声');
  assert.equal(largeNumberHint('100000000', '声'), '1 亿声');
  assert.equal(largeNumberHint('100000', ''), '10 万');
});

test('the daily goal line shows how the goal turns into circles', () => {
  assert.equal(targetHint('49', '遍', []), '49 遍 · 7 圈，每圈 7 遍');
  assert.equal(targetHint('13', '遍', []), '13 遍 · 7 圈，每圈 2 遍，末圈 1 遍');
  assert.equal(targetHint('30000', '声', []), '30,000 声 · 10 圈，每圈 3,000 声');
  assert.equal(targetHint('49', '遍', rows(['早课', '21'], ['晚课', '28'])), '49 遍 · 7 圈，每圈 7 遍');
  assert.equal(targetHint('14', '遍', rows(['早课', '7'], ['晚课', '7'])), '14 遍 · 8 圈，每圈 2 遍');
  assert.equal(targetHint('49', '遍', rows(['早课', '21'], ['晚课', '21'])), '49 遍 · 7 圈，每圈 7 遍', 'parts that do not add up yet use the daily goal');
  assert.equal(targetHint('49', '', []), '49  · 7 圈，每圈 7');
  assert.equal(targetHint('2', '遍', []), '2 遍 · 2 圈，每圈 1 遍');
  for (const empty of ['', '0', '1', 'abc']) assert.equal(targetHint(empty, '遍', []), null, empty);
});

test('the daily goal hint includes a grouped reading and trims the unit', () => {
  assert.equal(targetHint('20000', '声', []), '20,000 声 · 10 圈，每圈 2,000 声');
  assert.equal(targetHint('20000', ' 声 ', []), '20,000 声 · 10 圈，每圈 2,000 声');
});

test('a duplicate name is allowed but pointed out concisely', () => {
  assert.equal(duplicateNameHint(' 念佛 ', ['念佛', '拜佛']), '已有同名日课，仍可保存');
  assert.equal(duplicateNameHint('经行', ['念佛']), null);
  assert.equal(duplicateNameHint('  ', ['念佛']), null);
});

test('the start date reads as a day, marked when it is today', () => {
  assert.equal(startDateText('2026-11-06', '2026-11-06'), '11月6日（今天）');
  assert.equal(startDateText('2026-10-01', '2026-11-06'), '10月1日');
});

test('the service decides the business rules and its errors land on the right field', async () => {
  const { tasks } = await openServices();
  await tasks.createTask(buildNewTask(form({ subtasks: rows(['早课', '200'], ['晚课', '300']) })).task);
  assert.equal((await tasks.listTasks()).length, 1);
  const cases = [
    [form({ dailyTarget: '0' }), 'dailyTarget'],
    [form({ subtasks: rows(['早课', '200'], ['晚课', '250']) }), 'subtasks'],
    [form({ name: '  ' }), 'name'],
    [form({ unit: '' }), 'unit'],
    [form({ activeFrom: '2026-11-06' }), 'activeFrom'],
  ];
  for (const [input, field] of cases) {
    const error = await tasks.createTask(buildNewTask(input).task).then(() => null, failure => failure);
    assert.ok(error, field);
    assert.equal(taskErrorField(error, input.subtasks.length > 0), field);
    assert.notEqual(errorMessage(error, 'TASK'), '没有保存成功，日课没有建立。请重试', field);
  }
  assert.equal(taskErrorField(new Error('disk'), false), null);
});

const sequenceForm = (changes = {}) => ({
  name: '法华经', scriptureId: 's1', chapterCount: 28, dailyTarget: '2', longGoal: '', baselineBooks: '', baselineProgress: '',
  segmentUnit: '品', activeFrom: '2026-11-07', ...changes,
});

test('a sequential form becomes a sequential task on its scripture', () => {
  assert.deepEqual(buildSequenceTask(sequenceForm({ longGoal: '10', baselineBooks: '5', baselineProgress: '7' })), {
    task: {
      definition: { kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: 's1', fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 5, baselineProgress: 7, longGoal: 10 },
      activeFrom: '2026-11-07', goal: { dailyTarget: 2, subtasks: [] }, newScripture: null,
    },
    errors: [],
  });
});

test('a sequential form needs a scripture and a progress inside the round', () => {
  assert.deepEqual(buildSequenceTask(sequenceForm({ scriptureId: null })).errors, [{ field: 'scripture', message: '请选择经典' }]);
  assert.deepEqual(buildSequenceTask(sequenceForm({ baselineProgress: '28' })).errors,
    [{ field: 'baseline', message: '这一轮已读的须少于 28 品' }]);
});

test('a fixed-chapter form defaults to one a day and keeps the chapter', () => {
  assert.deepEqual(FIXED_DEFAULTS, { unit: '遍', dailyTarget: '1' });
  const result = buildFixedTask(form({ name: '普门品', unit: '遍', dailyTarget: '1' }), 's1', 'c25');
  assert.deepEqual([result.task.definition.scriptureId, result.task.definition.fixedChapterId, result.task.goal.dailyTarget],
    ['s1', 'c25', 1]);
  assert.deepEqual(buildFixedTask(form(), null, null).errors, [{ field: 'scripture', message: '请选择经典与品' }]);
});

test('sequence fields parse optional whole numbers and point out invalid input', () => {
  const empty = buildSequenceTask(sequenceForm({ dailyTarget: '' })).task;
  assert.deepEqual([empty.goal.dailyTarget, empty.definition.longGoal, empty.definition.baselineBooks, empty.definition.baselineProgress],
    [null, null, 0, 0]);
  for (const [changes, errors] of [
    [{ dailyTarget: 'abc' }, [{ field: 'dailyTarget', message: '请填写整数' }]],
    [{ dailyTarget: '1000001' }, [{ field: 'dailyTarget', message: '每日目标不能超过 1,000,000' }]],
    [{ longGoal: '1.5' }, [{ field: 'longGoal', message: '请填写整数' }]],
    [{ baselineBooks: '-1' }, [{ field: 'baseline', message: '请填写整数' }]],
    [{ baselineProgress: '1.5' }, [{ field: 'baseline', message: '请填写整数' }]],
  ]) assert.deepEqual(buildSequenceTask(sequenceForm(changes)), { task: null, errors });
  assert.equal(buildSequenceTask(sequenceForm({ dailyTarget: '1000000', baselineProgress: '27' })).task.goal.dailyTarget, 1000000);
});

test('fixed forms require both bindings and preserve ordinary field errors', () => {
  for (const [scriptureId, chapterId] of [['s1', null], [null, 'c25']]) {
    assert.deepEqual(buildFixedTask(form(), scriptureId, chapterId), {
      task: null, errors: [{ field: 'scripture', message: '请选择经典与品' }],
    });
  }
  assert.deepEqual(buildFixedTask(form({ dailyTarget: 'abc' }), 's1', 'c25'), {
    task: null, errors: [{ field: 'dailyTarget', message: '请填写整数' }],
  });
});

test('scripture and sequence service errors land on the associated field', () => {
  for (const code of ['MISSING_SCRIPTURE', 'INCOMPLETE_FIXED_CHAPTER', 'SCRIPTURE_NOT_FOUND', 'CHAPTER_NOT_FOUND']) {
    assert.equal(taskErrorField(new RuleViolation(code, code), false), 'scripture', code);
    assert.equal(taskErrorField(new RuleViolation(code, code), true), 'scripture', code);
  }
  assert.equal(taskErrorField(new RuleViolation('BASELINE_PROGRESS_OUT_OF_RANGE', 'range'), false), 'baseline');
});

// 新建日课切到顺序通读或固定品时，切换下方一行说明；普通日课不加（2026-11-22 用户选定）。
test('the kind switch explains sequential reading and fixed chapters, not plain tasks', () => {
  assert.equal(kindHint('COUNT'), null);
  assert.equal(kindHint('SEQUENTIAL'), '按顺序往下读，自动累计部数');
  assert.equal(kindHint('FIXED'), '固定读某一品，不计入顺序通读');
});
