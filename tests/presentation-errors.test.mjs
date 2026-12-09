import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, quickUndoFailure, retryable } from '../entry/src/main/ets/presentation/Errors.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { DAY_START_HOUR_MAX } from '../entry/src/main/ets/domain/LocalDate.ts';

const rule = code => new RuleViolation(code, 'internal message');

test('scripture deletion explains referenced and missing scriptures', () => {
  assert.equal(errorMessage(rule('SCRIPTURE_REFERENCED'), 'SCRIPTURE'), '这部经典已被日课引用，不能删除');
  assert.equal(errorMessage(rule('SCRIPTURE_NOT_FOUND'), 'SCRIPTURE'), '这部经典已不存在，返回列表可看到最新内容');
});

test('settings validation has specific messages without leaking other contexts', () => {
  assert.equal(errorMessage(rule('INVALID_COLOR_MODE'), 'SETTINGS'), '外观选项无效，设置没有改动');
  assert.equal(errorMessage(rule('INVALID_DAY_START_HOUR'), 'SETTINGS'), `日界时间只能选 0 点到 ${DAY_START_HOUR_MAX} 点的整点`);
});

test('settings write failures say the settings are unchanged and allow retrying', () => {
  for (const error of [new Error('disk'), rule('UNKNOWN_CODE'), rule('EMPTY_NAME'), rule('SCRIPTURE_NOT_FOUND')]) {
    const message = errorMessage(error, 'SETTINGS');
    assert.equal(message, '没有保存成功，设置没有改动。请重试');
    assert.doesNotMatch(message, /日课|经典|记录/);
  }
});

test('baseline editing preserves the sequence preview guidance in the edit context', () => {
  for (const code of ['STALE_PREVIEW', 'ANCHOR_CONFLICT', 'REAFFIRMATION_REQUIRED']) {
    assert.equal(errorMessage(rule(code), 'TASK_EDIT'), errorMessage(rule(code), 'RECORD'), code);
    assert.equal(retryable(rule(code), 'TASK_EDIT'), false, code);
  }
});

test('editing has its own unchanged-data fallback and specific rule messages', () => {
  for (const error of [new Error('disk'), rule('UNKNOWN_CODE')]) {
    assert.equal(errorMessage(error, 'TASK_EDIT'), '没有保存成功，日课没有改动');
    assert.equal(retryable(error, 'TASK_EDIT'), true);
  }
  const cases = [
    ['HAS_RECORDS', '这项日课已有记录，归档后才能删除，原记录没有改动'],
    ['RECORDS_INCOMPATIBLE', '新目标生效那天已有的分项记录对不上新的子任务，原记录没有改动。请先改那天的记录，或换一个生效日'],
    ['AFTER_ARCHIVED', '开始日期不能晚于归档日，原记录没有改动'],
    ['RECORDS_AFTER_ARCHIVE', '归档日须晚于最后一条记录，原记录没有改动'],
    ['RECORDS_BEFORE_ACTIVE', '开始日期不能晚于第一条记录，原记录没有改动'],
    ['TASK_LIST_CHANGED', '日课列表刚在别处改过，已重新载入，原记录没有改动。请再调整一次'],
  ];
  for (const [code, text] of cases) {
    assert.equal(errorMessage(rule(code), 'TASK_EDIT'), text);
    assert.equal(retryable(rule(code), 'TASK_EDIT'), false);
  }
  assert.equal(errorMessage(rule('EMPTY_NAME'), 'TASK_EDIT'), '请填写名称，原记录没有改动');
});

test('quantity and goal errors explain the single-day limit', () => {
  assert.equal(errorMessage(rule('INVALID_QUANTITY'), 'RECORD'), '数量须是 1 到 1,000,000 之间的整数，原记录没有改动');
  assert.equal(errorMessage(rule('INVALID_GOAL'), 'TASK'), '每日目标须是不超过 1,000,000 的正整数；设了子任务时，各子项须有名称、目标是正整数，且合计等于每日目标');
});

test('record errors say what went wrong, that the record is unchanged, and what to do', () => {
  assert.equal(errorMessage(rule('STALE_RECORD'), 'RECORD'), '这条记录刚在别处更新过，原记录没有改动。请关闭面板重新打开核对');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'RECORD'), '不能记录未来的日期，原记录没有改动');
  assert.equal(errorMessage(rule('UNKNOWN_SUBTASK'), 'RECORD'), '这天的子任务设置已经变了，原记录没有改动。请关闭面板重新打开');
});

test('task errors name the field problem, including a start date in the future', () => {
  assert.equal(errorMessage(rule('EMPTY_NAME'), 'TASK'), '请填写名称');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'TASK'), '开始日期不能晚于今天');
});

test('only failures that are not a rule refusal offer a retry', () => {
  assert.equal(retryable(new Error('disk I/O error')), true);
  assert.equal(retryable(rule('STALE_RECORD')), false);
});

test('unexpected failures fall back to a safe general message', () => {
  assert.equal(errorMessage(rule('SOMETHING_NEW'), 'RECORD'), '没有保存成功，原记录没有改动');
  assert.equal(errorMessage(new Error('disk I/O error'), 'TASK'), '没有保存成功，日课没有建立。请重试');
  assert.equal(errorMessage(new Error('disk I/O error'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
  assert.equal(errorMessage(rule('STALE_RECORD'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
});

test('scripture and sequence errors say what to do', () => {
  const v = code => new RuleViolation(code, code);
  assert.equal(errorMessage(v('STALE_PREVIEW'), 'RECORD'), '这条记录刚在别处更新过，请重新查看影响');
  assert.equal(errorMessage(v('ANCHOR_CONFLICT'), 'RECORD'), '这部经的顺序记录前后对不上，暂时不能修改');
  assert.equal(errorMessage(v('SCRIPTURE_LOCKED'), 'SCRIPTURE'), '这部经已有日课或记录引用，分段单位与段数不能再改，只能改名称');
  assert.equal(errorMessage(v('EMPTY_TITLE'), 'SCRIPTURE'), '请填写名称');
  assert.equal(errorMessage(v('MISSING_SCRIPTURE'), 'TASK'), '请选择经典');
});

test('every added sequence and scripture message is selected by context', () => {
  const cases = [
    ['RECORD', 'REAFFIRMATION_REQUIRED', '这次修改会改变之后的品目，请先查看影响'],
    ['TASK', 'INCOMPLETE_FIXED_CHAPTER', '请选择经典与品'],
    ['TASK', 'BASELINE_PROGRESS_OUT_OF_RANGE', '这一轮已读的须少于总段数'],
    ['TASK', 'SCRIPTURE_NOT_FOUND', '这部经典已不存在，请重新选择'],
    ['TASK', 'CHAPTER_NOT_FOUND', '这一品已不存在，请重新选择'],
    ['SCRIPTURE', 'EMPTY_UNIT', '请填写分段单位'],
    ['SCRIPTURE', 'INVALID_CHAPTER_COUNT', '段数须是 1 到 1,000 之间的整数'],
    ['SCRIPTURE', 'EMPTY_CHAPTER_TITLE', '段名不能为空'],
  ];
  for (const [context, code, message] of cases) assert.equal(errorMessage(rule(code), context), message, code);
  assert.equal(errorMessage(rule('EMPTY_UNIT'), 'TASK'), '请填写单位');
});

test('scripture failures use their own safe fallback', () => {
  const fallback = '没有保存成功，经典没有改动。请重试';
  assert.equal(errorMessage(new Error('disk'), 'SCRIPTURE'), fallback);
  assert.equal(errorMessage(rule('UNKNOWN_CODE'), 'SCRIPTURE'), fallback);
  assert.equal(errorMessage(rule('STALE_PREVIEW'), 'SCRIPTURE'), fallback);
});

test('an undo refused because the record changed meanwhile says nothing was undone', () => {
  assert.equal(quickUndoFailure(rule('STALE_RECORD')), '这条记录刚在别处改过，没有撤销，今日页已刷新');
  assert.notEqual(quickUndoFailure(new Error('disk')), quickUndoFailure(rule('STALE_RECORD')));
});

test('v1.1 schedule, pause and note errors map to clear context messages', () => {
  assert.equal(errorMessage(rule('INVALID_SCHEDULE'), 'TASK'), '重复周期至少选择一天');
  assert.equal(errorMessage(rule('PAST_PAUSE_START'), 'TASK_EDIT'), '暂停开始日期不能早于今天，日课没有改动');
  assert.equal(errorMessage(rule('INVALID_PAUSE_RANGE'), 'TASK_EDIT'), '恢复日期须晚于开始暂停日期，日课没有改动');
  assert.equal(errorMessage(rule('PAUSE_OVERLAP'), 'TASK_EDIT'), '暂停日期与已有暂停记录重叠，日课没有改动');
  assert.equal(errorMessage(rule('TASK_ARCHIVED'), 'TASK_EDIT'), '已归档日课只能修改名称，原记录没有改动');
  assert.equal(errorMessage(rule('NOTE_TOO_LONG'), 'NOTE'), '回向与备注最多 100 字，原内容没有改动');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'NOTE'), '不能给未来的日期写回向与备注，原内容没有改动');
});
