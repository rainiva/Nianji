// 2026-11-07 真机确认：组件内查询会阻塞主线程；保存须等表单退场后再操作今日列表。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
const deviceTests = join(root, 'entry/src/ohosTest/ets');
const helpers = 'entry/src/ohosTest/ets/test/UiHelpers.ets';

test('UI seeds guard every entry before accessing live services and use no storage bypass', () => {
  const source = readFileSync(join(deviceTests, 'test/Seed.ets'), 'utf8');
  const functions = [...source.matchAll(/^export async function (\w+)\([\s\S]*?^\}/gm)];
  assert.ok(functions.length >= 8, 'Expected explicit seed and refresh entries');
  for (const [body, name] of functions) {
    assert.match(body, /\{\s*requireTestDatabase\(\);/, `${name} must guard as its first statement`);
  }
  const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1]);
  assert.deepEqual(imports.filter(path => path.includes('/main/')),
    ['../../../main/ets/infrastructure/AppServices']);
  assert.doesNotMatch(source, /Repository|SqlPort|RdbDatabase/);
});

test('every UI seed refuses an unverified database before accessing services or changing signals', async () => {
  const source = readFileSync(join(deviceTests, 'test/Seed.ets'), 'utf8');
  const names = [...source.matchAll(/^export async function (\w+)\(/gm)].map(match => match[1]);
  const signals = { dataVersion: 0 };
  let serviceCalls = 0;
  const code = stripTypeScriptTypes(source.replace(/^import[^;]+;\s*/gm, '').replace(/^export /gm, ''));
  const entries = new Function('requireTestDatabase', 'appServices', 'appSignals',
    `${code}; return [${names.join(',')}];`)(
    () => { throw new Error('unverified database'); },
    () => { serviceCalls++; throw new Error('service accessed before guard'); }, signals);
  for (const entry of entries) await assert.rejects(entry(), /unverified database/);
  assert.equal(serviceCalls, 0);
  assert.equal(signals.dataVersion, 0);
});

test('device runner runs each suite group from affected.mjs --runs in its own invocation', () => {
  const source = readFileSync(join(root, 'scripts/device-test.ps1'), 'utf8');
  assert.doesNotMatch(source, /function Get-CaseRuns\b/);
  assert.match(source, /\$runs = & \$node \(Join-Path \$PSScriptRoot 'affected\.mjs'\) --runs \$filter/);
  assert.match(source, /if \(\$LASTEXITCODE -ne 0\) \{ throw 'Device run grouping failed' \}/);
  assert.match(source, /foreach \(\$caseRun in \$caseRuns\)/);
  assert.match(source, /\$caseRuns = @\(\$runs \| Where-Object \{ \$_ \}\)/);
  assert.match(source, /\$caseArgs = @\('-s', 'class', \$caseRun\)/);
  assert.doesNotMatch(source, /if \(\$caseRun\)/);
  assert.doesNotMatch(source, /@\('-s', 'class', \$Cases\)/);
  assert.match(source, /aa test[^\r\n]*@caseArgs/);
});

test('recordedDays reads both Text with Spans and wrapping child Texts', async () => {
  const source = readFileSync(join(deviceTests, 'test/StatsUi.test.ets'), 'utf8');
  const helper = source.match(/^async function recordedDays\([\s\S]*?^\}/m)[0];
  const readDays = new Function('byId', 'ON', `${stripTypeScriptTypes(helper)}; return recordedDays;`)(
    driver => driver.parent, { type: () => ({ within: () => ({}) }), id: id => id });
  for (const [line, children, expected] of [
    ['记录 1,234 天 · 累计 9,999 声', null, 1234], ['记录 0 天', null, 0],
    ['', ['记录 ', '2,345', ' 天'], 2345], ['', ['记录 ', '0', ' 天'], 0]
  ]) {
    const driver = {
      parent: { getText: async () => line },
      findComponents: async () => children?.map(text => ({ getText: async () => text })) ?? null
    };
    assert.equal(await readDays(driver), expected);
  }
  await assert.rejects(readDays({ parent: { getText: async () => '' }, findComponents: async () => null }),
    /No recorded-day number in stats-days/);
});

test('large-font history lookup starts from the bottom of its own scroll container', () => {
  const source = readFileSync(join(deviceTests, 'test/AccessUi.test.ets'), 'utf8');
  assert.match(source, /byId\(driver, 'history-day-scroll'\)\)\.scrollToBottom\(\)/);
  assert.match(source, /reachable\(driver, taskSelector\('history-row-', name\), 'history-day-scroll', true\)/);
  assert.match(readFileSync(join(root, 'entry/src/main/ets/pages/history/HistoryPage.ets'), 'utf8'),
    /\.id\('history-day-scroll'\)/);
});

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
