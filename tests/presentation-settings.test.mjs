import test from 'node:test';
import assert from 'node:assert/strict';
import * as settingsView from '../entry/src/main/ets/presentation/SettingsView.ts';
import {
  appearanceSwitches, nextColorMode, dayStartLabel, dayStartExplanation, DAY_START_NOTE, taskSummary, scriptureSummary
} from '../entry/src/main/ets/presentation/SettingsView.ts';

test('the two appearance switches show the saved mode and are never both on', () => {
  assert.deepEqual(appearanceSwitches('SYSTEM'), { dark: false, darkEnabled: false, followSystem: true });
  assert.deepEqual(appearanceSwitches('DARK'), { dark: true, darkEnabled: true, followSystem: false });
  assert.deepEqual(appearanceSwitches('LIGHT'), { dark: false, darkEnabled: true, followSystem: false });
});

test('dark mode can only be turned on after following the system is turned off', () => {
  assert.equal(nextColorMode('SYSTEM', 'DARK', true), 'SYSTEM'); // 置灰时忽略
  assert.equal(nextColorMode('SYSTEM', 'FOLLOW_SYSTEM', false), 'LIGHT');
  assert.equal(nextColorMode('LIGHT', 'DARK', true), 'DARK');
  assert.equal(nextColorMode('DARK', 'DARK', false), 'LIGHT');
  assert.equal(nextColorMode('LIGHT', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('DARK', 'FOLLOW_SYSTEM', true), 'SYSTEM');
});

test('a switch event that matches the current state changes nothing', () => {
  // 开关被程序改动时若也回调，不得连锁改成别的状态。
  assert.equal(nextColorMode('DARK', 'FOLLOW_SYSTEM', false), 'DARK');
  assert.equal(nextColorMode('SYSTEM', 'DARK', false), 'SYSTEM');
  assert.equal(nextColorMode('DARK', 'DARK', true), 'DARK');
  assert.equal(nextColorMode('SYSTEM', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('LIGHT', 'DARK', false), 'LIGHT');
  assert.equal(nextColorMode('LIGHT', 'FOLLOW_SYSTEM', false), 'LIGHT');
});

test('day start hours read as clock times with an example of what they mean', () => {
  assert.equal(dayStartLabel(0), '0 点（午夜）');
  assert.equal(dayStartLabel(3), '凌晨 3 点');
  assert.equal(dayStartExplanation(3), '一天从凌晨 3 点开始算。凌晨 2:30 记的数仍算在前一天。');
  assert.equal(dayStartExplanation(1), '一天从凌晨 1 点开始算。凌晨 0:30 记的数仍算在前一天。');
  assert.equal(dayStartExplanation(0), '一天从午夜开始算。过了 0 点即算新的一天。');
  assert.equal(DAY_START_NOTE, '只影响之后的新记录，已有记录的日期不变。');
});

test('day start examples are available without splitting the full explanation', () => {
  assert.equal(typeof settingsView.dayStartExample, 'function');
  for (let hour = 0; hour <= 6; hour++) {
    const example = hour === 0 ? '过了 0 点即算新的一天' : `凌晨 ${hour - 1}:30 记的数仍算在前一天`;
    assert.equal(settingsView.dayStartExample(hour), example);
    const introduction = hour === 0 ? '一天从午夜开始算。' : `一天从凌晨 ${hour} 点开始算。`;
    assert.equal(dayStartExplanation(hour), `${introduction}${example}。`);
  }
});

test('settings rows summarise tasks and scriptures', () => {
  assert.equal(taskSummary(6, 1), '6 项 · 归档 1');
  assert.equal(taskSummary(4, 0), '4 项');
  assert.equal(taskSummary(0, 2), '0 项 · 归档 2');
  assert.equal(taskSummary(0, 0), '还没有日课');
  assert.equal(scriptureSummary(3), '3 部');
  assert.equal(scriptureSummary(0), '还没有经典');
});
