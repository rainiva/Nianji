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

test('device runner aborts a group when the test process disappears from the device', () => {
  const source = readFileSync(join(root, 'scripts/device-test.ps1'), 'utf8');
  assert.match(source, /^[\x00-\x7F]*$/);
  const watched = source.match(/^function Invoke-WatchedRun\b[\s\S]*?^\}/m)?.[0];
  assert.ok(watched, 'Expected a watched device invocation');
  assert.match(watched, /Start-Job -ArgumentList \$hdc, \$Target, \$TimeoutMs, \$caseArgs -ScriptBlock/);
  assert.match(watched, /param\(\$hdc, \$Target, \$TimeoutMs, \$caseArgs\)/);
  assert.match(watched, /Output = \$output; ExitCode = \$LASTEXITCODE/);
  assert.match(watched, /while \(-not \(Wait-Job -Job \$job -Timeout 10\)\)/);
  assert.doesNotMatch(source, /\bpidof\b/);
  assert.match(watched, /param\(\[string\]\$hdc, \[string\]\$node,/);
  assert.match(watched, /\$psText = & \$hdc -t \$Target shell ps -ef \| Out-String/);
  assert.match(watched, /\$psText \| & \$node \(Join-Path \$PSScriptRoot 'device-runner-alive\.mjs'\)/);
  assert.match(watched, /\$seenAlive = \$false/);
  assert.match(watched, /if \(\$LASTEXITCODE -eq 0\)\s*\{\s*\$seenAlive = \$true\s*\$misses = 0\s*\} else \{\s*\$misses\+\+/);
  assert.match(watched, /\$seenAlive -and \$misses -ge 2/);
  assert.match(watched, /\$started = \[Diagnostics\.Stopwatch\]::StartNew\(\)/);
  assert.match(watched, /-not \$seenAlive -and \$started\.Elapsed\.TotalSeconds -ge 90/);
  assert.match(watched, /Stop-Job -Job \$job\s*Remove-Job -Job \$job -Force/);
  assert.match(watched, /Write-Warning \$output\s*return \[pscustomobject\]@\{ Output = \$output; ExitCode = 1 \}/);
  assert.match(watched, /\$result = Receive-Job -Job \$job\s*Remove-Job -Job \$job\s*return \$result/);
  // Both completion paths return to the same log boundary, including aborted groups.
  const group = source.match(/foreach \(\$caseRun in \$caseRuns\) \{[\s\S]*?^  \}/m)?.[0];
  assert.ok(group);
  assert.match(group, /\$result = Invoke-WatchedRun \$hdc \$node \$Target \$TimeoutMs \$caseArgs \$caseRun/);
  assert.match(group, /\$output = \$result\.Output\s*\$hdcCodes \+= \$result\.ExitCode\s*Write-Host \$output/);
  assert.match(group, /\$outputs \+= "==> aa test invocation`n\$output"/);
  assert.doesNotMatch(group, /\bcontinue\b/);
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
  assert.match(source, /byId\(driver, 'history-day-scroll'\)\)\.scrollToBottom\(FAST_SCROLL\)/);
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

test('device top and bottom positioning always uses FAST_SCROLL', () => {
  const violations = checkDirectory(join(deviceTests, 'test'), (source, file) =>
    [...source.matchAll(/\.scrollTo(?:Top|Bottom)\s*\(([^)]*)\)/g)]
      .filter(call => call[1].trim() !== 'FAST_SCROLL')
      .map(call => `${file}:${source.slice(0, call.index).split('\n').length}`));
  assert.deepEqual(violations, []);
  assert.match(readFileSync(join(root, helpers), 'utf8'), /export const FAST_SCROLL: number = 20000;/);
});

test('device typing overwrites without clearing or forcing clipboard paste', () => {
  const source = readFileSync(join(root, helpers), 'utf8');
  const type = source.match(/^export async function type\([\s\S]*?^\}/m)?.[0];
  assert.ok(type, 'UiHelpers must export type');
  assert.match(type, /await found\.inputText\(text,\s*\{\s*addition:\s*false\s*\}\)/);
  assert.doesNotMatch(type, /clearText/);
  assert.deepEqual(checkDirectory(join(deviceTests, 'test'), (text, file) =>
    /\bpaste\s*:\s*true\b/.test(text) ? [file] : []), []);
});

test('settingsField checks visible bounds before scrollSearch', () => {
  const source = readFileSync(join(deviceTests, 'test/SettingsUi.test.ets'), 'utf8');
  const helper = source.match(/^async function settingsField\([\s\S]*?^\}/m)?.[0];
  assert.ok(helper);
  assert.match(helper, /findComponent\(ON\.id\(id\)\)[\s\S]*getBounds\(\)[\s\S]*scrollSearch\(ON\.id\(id\)\)/);
  assert.match(helper, /rect\.top >= bounds\.top && rect\.bottom <= bounds\.bottom && rect\.bottom > rect\.top/);
});

test('settingsField scrolls only for missing, clipped, empty or stale rows and preserves failure', async () => {
  const source = readFileSync(join(deviceTests, 'test/SettingsUi.test.ets'), 'utf8');
  const helper = source.match(/^async function settingsField\([\s\S]*?^\}/m)[0];
  const fastScroll = Number(readFileSync(join(root, helpers), 'utf8')
    .match(/export const FAST_SCROLL: number = (\d+);/)[1]);
  const field = new Function('byId', 'ON', 'FAST_SCROLL', `${stripTypeScriptTypes(helper)}; return settingsField;`)(
    async (driver, id) => { assert.equal(id, 'settings-list'); return driver.list; }, { id: id => id }, fastScroll);
  for (const [top, bottom, stale, visible] of [
    [10, 90, false, true], [20, 80, false, true], [9, 80, false, false],
    [20, 91, false, false], [20, 20, false, false], [30, 20, false, false],
    [20, 80, true, false], [null, null, false, false]
  ]) {
    let searches = 0;
    const scrolls = [];
    const row = { getBounds: async () => {
      if (stale) throw new Error('stale handle');
      return { top, bottom };
    } };
    const fallback = {};
    const driver = {
      list: {
        getBounds: async () => ({ top: 10, bottom: 90 }),
        scrollToBottom: async speed => { scrolls.push(speed); },
        scrollSearch: async id => { assert.equal(id, 'row'); searches++; return fallback; }
      },
      findComponent: async id => { assert.equal(id, 'row'); return top === null ? null : row; }
    };
    assert.equal(await field(driver, 'row'), visible ? row : fallback);
    assert.equal(searches, visible ? 0 : 1);
    if (stale) assert.ok(scrolls.length <= 1);
    else assert.deepEqual(scrolls, visible ? [] : [fastScroll]);
    driver.list.scrollSearch = async () => null;
    if (!visible) await assert.rejects(field(driver, 'row'), /No settings field row/);
  }
  // 首次只露出半行；滚动后必须重取视口与行，仍不完整时才搜索。
  for (const afterScroll of ['visible', 'clipped', 'stale']) {
    const calls = [];
    let scrolled = false;
    const initial = { getBounds: async () => ({ top: 80, bottom: 100 }) };
    const current = { getBounds: async () => {
      if (afterScroll === 'stale') throw new Error('stale handle');
      return { top: 50, bottom: afterScroll === 'visible' ? 70 : 85 };
    } };
    const fallback = {};
    const driver = {
      list: {
        getBounds: async () => {
          calls.push('bounds');
          return scrolled ? { top: 20, bottom: 80 } : { top: 10, bottom: 90 };
        },
        scrollToBottom: async speed => { calls.push(speed); scrolled = true; },
        scrollSearch: async id => { assert.equal(id, 'row'); calls.push('search'); return fallback; }
      },
      findComponent: async id => {
        assert.equal(id, 'row');
        calls.push('row');
        return scrolled ? current : initial;
      }
    };
    assert.equal(await field(driver, 'row'), afterScroll === 'visible' ? current : fallback);
    assert.deepEqual(calls, ['bounds', 'row', fastScroll, 'bounds', 'row',
      ...(afterScroll === 'visible' ? [] : ['search'])]);
  }
});

function fixedDelayViolations(source, file) {
  const lines = source.split('\n');
  return [...source.matchAll(/\bdelayMs\s*\(\s*(\d+(?:\.\d+)?)\s*\)/g)].flatMap(call => {
    if (Number(call[1]) <= 300) return [];
    const index = source.slice(0, call.index).split('\n').length - 1;
    const before = source.slice(source.lastIndexOf('\n', call.index) + 1, call.index);
    return /\/\/|\/\*/.test(before) || /^\s*(?:\/\/|\/\*|\*)/.test(lines[index - 1] ?? '')
      ? [] : [`${file}:${index + 1}`];
  });
}

test('device delays above 300 ms explain why no observable condition is available', () => {
  assert.deepEqual(checkDirectory(deviceTests, fixedDelayViolations), []);
  const source = readFileSync(join(root, helpers), 'utf8');
  assert.doesNotMatch(source.match(/^export async function openPanel\([\s\S]*?^\}/m)[0], /delayMs/);
});

test('fixed delay guard requires a preceding comment on the same or previous line', () => {
  assert.deepEqual(fixedDelayViolations('await driver.delayMs(301);', 'sample.ets'), ['sample.ets:1']);
  assert.deepEqual(fixedDelayViolations('await driver.delayMs(500); // too late', 'sample.ets'), ['sample.ets:1']);
  assert.deepEqual(fixedDelayViolations('driver.delayMs(100); driver.delayMs(500);', 'sample.ets'), ['sample.ets:1']);
  assert.deepEqual(fixedDelayViolations('driver.delayMs(\n500\n);', 'sample.ets'), ['sample.ets:1']);
  for (const source of ['await driver.delayMs(300);', '// polling\nawait driver.delayMs(500);',
    '/* polling */ await driver.delayMs(500);']) {
    assert.deepEqual(fixedDelayViolations(source, 'sample.ets'), []);
  }
});

test('settled waits for consecutive existing bounds and fails on timeout', async () => {
  const source = readFileSync(join(root, helpers), 'utf8');
  const helper = source.match(/^export async function settled\([\s\S]*?^\}/m);
  assert.ok(helper, 'UiHelpers must export settled');
  const wait = new Function(`${stripTypeScriptTypes(helper[0].replace('export ', ''))}; return settled;`)();
  const a = { left: 0, top: 1, right: 10, bottom: 11 };
  const b = { ...a, top: 2 };
  // 连续三次相同才稳定：两次相同、缺失或变化都要重新计数。
  for (const frames of [[null, a, b, b, b], [a, null, a, a, a], [a, a, b, b, b]]) {
    let polls = 0;
    const driver = {
      findComponent: async () => {
        const rect = frames[polls++];
        return rect === null ? null : { getBounds: async () => rect };
      },
      delayMs: async ms => assert.equal(ms, 100)
    };
    await wait(driver, {}, 3000);
    assert.equal(polls, frames.length);
  }
  await assert.rejects(wait({ findComponent: async () => null, delayMs: async () => {} }, {}, 0), /stable|settle/i);
});

test('backToToday fast path returns only when today has no checked overlay', async () => {
  const source = readFileSync(join(root, helpers), 'utf8');
  const helper = source.match(/^export async function backToToday\([\s\S]*?^\}/m)[0];
  const archive = '起不再出现在今日页，历史与统计保留。';
  const back = new Function('ON', 'MatchPattern', 'KeyCode',
    `${stripTypeScriptTypes(helper.replace('export ', ''))}; return backToToday;`)(
    { id: value => value, text: value => value }, { ENDS_WITH: 1 }, { KEYCODE_BACK: 2 });
  const queried = [];
  await back({ findComponent: async selector => {
    queried.push(selector);
    return selector === 'today-add' ? {} : null;
  } });
  assert.deepEqual(queried, ['today-add', 'today-menu-edit', archive, 'record-close']);
  for (const overlay of ['today-menu-edit', archive, 'record-close']) {
    await assert.rejects(back({
      findComponent: async selector => selector === 'today-add' || selector === overlay ? {} : null,
      triggerKey: async () => { throw new Error('fallback reached'); }
    }), /fallback reached/);
  }
});

test('backToToday recognizes pushed pages before tab destinations and waits for their exit', () => {
  const source = readFileSync(join(root, helpers), 'utf8');
  const helper = source.match(/^export async function backToToday\([\s\S]*?^\}/m)[0];
  assert.match(helper, /for \(let attempt = 0; attempt <= 5; attempt\+\+\) \{\s*let pushedTop: Component \| null = null;/);
  assert.doesNotMatch(helper, /\bnavDepth\b|remaining\.length\s*</);
  const settle = helper.slice(helper.indexOf('while (true)'), helper.indexOf('const destinations:'));
  assert.match(settle, /ON\.id\('record-close'\)[\s\S]*ON\.id\('today-add'\)[\s\S]*const pushed = await driver\.findComponents\(ON\.type\('NavDestination'\)\);/);
  assert.match(settle, /if \(pushed !== null && pushed !== undefined && pushed\.length > 0\) \{\s*pushedTop = pushed\[0\];\s*break;\s*\}/);
  const back = helper.slice(helper.lastIndexOf('if (attempt < 5)'));
  assert.match(back, /await driver\.triggerKey\(KeyCode\.KEYCODE_BACK\);\s*if \(pushedTop !== null\)/);
  assert.match(back, /const until = Date\.now\(\) \+ 2000;\s*while \(Date\.now\(\) < until\) \{\s*try \{\s*await pushedTop\.getBounds\(\);\s*\} catch \{\s*break;\s*\}\s*const remaining = await driver\.findComponents\(ON\.type\('NavDestination'\)\);\s*if \(remaining === null \|\| remaining === undefined \|\| remaining\.length === 0\) break;\s*await driver\.delayMs\(100\);/);
  assert.match(back, /\} else if \(sheetOpen\)/);
});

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
