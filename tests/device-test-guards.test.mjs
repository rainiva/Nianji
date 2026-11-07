// 2026-11-07 真机确认：组件内查询会阻塞主线程；保存须等表单退场后再操作今日列表。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const deviceTests = join(root, 'entry/src/ohosTest/ets');
const helpers = 'entry/src/ohosTest/ets/test/UiHelpers.ets';

function withinComponentViolations(source, file) {
  return source.split('\n').flatMap((line, index) =>
    line.includes('withinComponent') ? [`${file}:${index + 1}`] : []);
}

function taskSaveViolations(source, file) {
  // Top-level function closing braces follow the existing device helper style.
  const saveTask = file === helpers
    ? /export\s+async\s+function\s+saveTask\s*\([^)]*\)[^{]*\{[\s\S]*?^\}/m.exec(source)
    : null;
  return [...source.matchAll(/\bbyId\s*\(\s*driver\s*,\s*(['"])task-save\1\s*\)/g)]
    .filter(match => !saveTask || match.index < saveTask.index ||
      match.index >= saveTask.index + saveTask[0].length)
    .map(match => `${file}:${source.slice(0, match.index).split('\n').length}`);
}

function checkDirectory(directory, checker) {
  const violations = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) violations.push(...checkDirectory(file, checker));
    else if (entry.name.endsWith('.ets')) {
      violations.push(...checker(readFileSync(file, 'utf8'), relative(root, file).replaceAll('\\', '/')));
    }
  }
  return violations;
}

test('device tests avoid unsupported withinComponent queries', () => {
  assert.deepEqual(checkDirectory(deviceTests, withinComponentViolations), [],
    'withinComponent blocks the app main thread until the watchdog kills it');
});

test('device suites save tasks through saveTask(driver)', () => {
  assert.deepEqual(checkDirectory(deviceTests, taskSaveViolations), [],
    'Use saveTask(driver) to wait for the create page to close before touching the today list');
});

test('the withinComponent guard reports an unsupported query', () => {
  assert.deepEqual(withinComponentViolations('\nON.id("row").withinComponent(ON.id("list"));', 'sample.ets'),
    ['sample.ets:2']);
  assert.deepEqual(withinComponentViolations('ON.id("row");', 'sample.ets'), []);
});

test('the task save guard reports a direct save outside UiHelpers.saveTask', () => {
  for (const call of ["byId(driver, 'task-save')", 'byId ( driver , "task-save" )',
    "byId(\n  driver,\n  'task-save'\n)"]) {
    const source = `\nawait (await ${call}).click();`;
    assert.deepEqual(taskSaveViolations(source, 'sample.ets'), ['sample.ets:2']);
    assert.deepEqual(taskSaveViolations(source, helpers), [`${helpers}:2`]);
    const allowed = `export async function saveTask(driver: Driver): Promise<void> {${source}\n}`;
    assert.deepEqual(taskSaveViolations(allowed, helpers), []);
    assert.deepEqual(taskSaveViolations(allowed, 'sample.ets'), ['sample.ets:2']);
  }
  assert.deepEqual(taskSaveViolations('await saveTask(driver);', 'sample.ets'), []);
});
