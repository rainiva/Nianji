import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, retryable } from '../entry/src/main/ets/presentation/Errors.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const rule = code => new RuleViolation(code, 'internal message');

test('quantity and goal errors explain the single-day limit', () => {
  assert.equal(errorMessage(rule('INVALID_QUANTITY'), 'RECORD'), '数量须是 1 到 1,000,000 之间的整数，原记录未改动');
  assert.equal(errorMessage(rule('INVALID_GOAL'), 'TASK'), '每日目标须是不超过 1,000,000 的正整数；设了子任务时，各子项须有名称、目标是正整数，且合计等于每日目标');
});

test('record errors say what went wrong, that the record is unchanged, and what to do', () => {
  assert.equal(errorMessage(rule('STALE_RECORD'), 'RECORD'), '这条记录刚在别处更新过，原记录未改动。请关闭面板重新打开核对');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'RECORD'), '不能记录未来的日期，原记录未改动');
  assert.equal(errorMessage(rule('UNKNOWN_SUBTASK'), 'RECORD'), '这天的子任务设置已经变了，原记录未改动。请关闭面板重新打开');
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
  assert.equal(errorMessage(rule('SOMETHING_NEW'), 'RECORD'), '没有保存成功，原记录未改动');
  assert.equal(errorMessage(new Error('disk I/O error'), 'TASK'), '没有保存成功，日课没有建立。请重试');
  assert.equal(errorMessage(new Error('disk I/O error'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
  assert.equal(errorMessage(rule('STALE_RECORD'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
});
