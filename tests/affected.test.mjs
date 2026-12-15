import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from '../scripts/impact-git.mjs';
import { loadSources, selectAffected, parseCases, categoryOf, countCases, runGroups, importsOf, parseDiff, jsonSummary, humanSummary, gitChanges } from '../scripts/affected.mjs';
import { NODE_TEXT_SCANS } from '../scripts/impact-map.mjs';

const sources = loadSources();
const main = 'entry/src/main/ets/';
const page = name => `${main}pages/${name}.ets`;
const change = (path, oldText, newText) => ({ path, oldText, newText });
const select = (...changes) => selectAffected(changes, sources);
const parsed = Object.entries(sources).filter(([p]) => /\/test\/.*\.test\.ets$/.test(p))
  .flatMap(([path, text]) => parseCases(text).map(c => ({ ...c, path })));

test('map covers every tracked path and every file-reading node test registers its scan patterns', () => {
  const tracked = git(['ls-files', '-z']).split('\0').filter(Boolean);
  for (const path of tracked) assert.ok(categoryOf(path), path);
  for (const [path, text] of Object.entries(sources).filter(([p]) => /^tests\/[^/]+\.test\.mjs$/.test(p))) {
    if (/\b(?:readFileSync|readdirSync)\s*\(/.test(text)) {
      assert.ok(NODE_TEXT_SCANS[path]?.length, path);
    }
  }
  assert.throws(() => select(change('unknown/new.xyz', '', 'x')), /impact-map\.mjs/);
  const unregisteredPage = select(change(page('new/Unregistered'), '', 'export struct Unregistered {}\n'));
  assert.deepEqual(unregisteredPage.files, [{ path: page('new/Unregistered'), category: 'page' }]);
  assert.equal(unregisteredPage.compile.main, true);
  const unregisteredInfra = select(change(`${main}infrastructure/NewAdapter.ets`, '', 'export class NewAdapter {}\n'));
  assert.deepEqual(unregisteredInfra.files, [{ path: `${main}infrastructure/NewAdapter.ets`, category: 'infra' }]);
  assert.equal(unregisteredInfra.compile.main, true);
});

test('TestAbility registration-only edits do not trigger full; other edits retain foundation full', () => {
  const path = 'entry/src/ohosTest/ets/testability/TestAbility.ets';
  const before = git(['show', `27b7b27~1:${path}`]);
  const after = git(['show', `27b7b27:${path}`]);
  const diff = parseDiff(git(['diff', '-w', '-U0', '27b7b27~1', '27b7b27', '--', path]));
  for (const c of [{ path, oldText: before, newText: after, diff }, change(path, after, before)]) {
    const r = select(c);
    assert.equal(r.full, false);
    assert.deepEqual(r.compile, { main: false, test: true });
    assert.equal(r.tsc, false);
    assert.deepEqual(r.files, [{ path, category: 'device-registration' }]);
  }
  const text = sources[path];
  for (const addition of ['\n', '\n// registration note\n', '\n/* multi-line\n comment */\n']) {
    const r = select(change(path, text, text + addition));
    assert.equal(r.full, false);
    assert.deepEqual(r.compile, { main: false, test: true });
  }
  const reg = "import run from '../test/Database.test';\n  run(this.context);\n";
  assert.equal(select(change(path, reg, reg.replace('Database.test', 'TodayUi.test'))).full, false);
  assert.equal(select(change(path, reg, reg.replaceAll('run', 'renamed'))).full, false);
  assert.equal(select(change(path, '', "import run from '../test/Database.test';\n")).full, false);
  for (const statement of ["console.info('extra');", 'notImported(this.context);',
    'shotsUiTests(otherContext);', "import other from '../test/UiHelpers';",
    'if (enabled) shotsUiTests(this.context);', 'shotsUiTests(this.context); extra();']) {
    const r = select(change(path, text, `${text}\n${statement}\n`));
    assert.equal(r.full, path, statement);
    assert.equal(r.tsc, true);
    assert.deepEqual(r.compile, { main: true, test: true });
  }
  for (const other of ['testrunner/NianjiTestRunner.ets', 'testability/OtherAbility.ets', 'pages/TestHost.ets']) {
    assert.ok(select(change(`entry/src/ohosTest/ets/${other}`, 'before', 'after')).full, other);
  }
  assert.ok(select(change('entry/src/ohosTest/module.json5', '{}', '{"changed":true}')).full);
});

test('tsc, compile.main and compile.test follow the computer-side rules', () => {
  // Pure layers trigger tsc and compile.main; a pure file outside ohosTest transitive closure does not trigger compile.test.
  const feedback = select(change(`${main}presentation/FeedbackLink.ts`, 'export const fake = 1;', 'export const fake = 2;'));
  assert.equal(feedback.tsc, true);
  assert.deepEqual(feedback.compile, { main: true, test: false });
  assert.ok(feedback.nodeTests.includes('tests/feedback-boundary.test.mjs'));

  // A main file transitively imported by ohosTest triggers compile.test.
  const stats = select(change(`${main}domain/Stats.ts`, 'export const fake = 1;', 'export const fake = 2;'));
  assert.equal(stats.tsc, true);
  assert.deepEqual(stats.compile, { main: true, test: true });
  assert.ok(stats.nodeTests.includes('tests/stats-service.test.mjs'));

  // A main file imported by an ohosTest file triggers compile.test (including shared pages with no style exemption).
  const localDate = select(change(`${main}domain/LocalDate.ts`, 'export const a = 1;', 'export const a = 2;'));
  assert.equal(localDate.tsc, true);
  assert.deepEqual(localDate.compile, { main: true, test: true });
  const theme = select(change(page('Theme'), sources[page('Theme')], sources[page('Theme')].replace('FS_NAME: number = 18', 'FS_NAME: number = 17')));
  assert.equal(theme.tsc, false);
  assert.deepEqual(theme.compile, { main: true, test: true });

  // A page not imported by ohosTest compiles main only.
  const todayPage = select(change(page('today/TodayPage'), 'Text(a)', 'Text(b)'));
  assert.equal(todayPage.tsc, false);
  assert.deepEqual(todayPage.compile, { main: true, test: false });

  // An ohosTest change compiles test only.
  const suite = select(change('entry/src/ohosTest/ets/test/TodayUi.test.ets', 'a', 'b'));
  assert.equal(suite.tsc, false);
  assert.deepEqual(suite.compile, { main: false, test: true });

  // A main file imported only in the old ohosTest tree still triggers compile.test.
  const removedImport = selectAffected(
    [change(`${main}domain/Stats.ts`, 'export const a = 1;', 'export const a = 2;'),
      change('entry/src/ohosTest/ets/test/Temp.test.ets', "import { a } from '../../../main/ets/domain/Stats';\n", '')],
    { ...sources, 'entry/src/ohosTest/ets/test/Temp.test.ets': '' }
  );
  assert.equal(removedImport.compile.test, true);

  // An application file imported by ohosTest selects transitive node tests, tsc and both compiles.
  const service = select(change(`${main}application/StatsService.ts`, 'export class StatsService { old() {} }', 'export class StatsService { next() {} }'));
  assert.ok(service.nodeTests.includes('tests/stats-service.test.mjs'));
  assert.equal(service.tsc, true);
  assert.deepEqual(service.compile, { main: true, test: true });

  // Script and config rules.
  const hvigor = select(change('scripts/hvigor.ps1', 'a', 'b'));
  assert.deepEqual(hvigor.compile, { main: true, test: true });
  assert.equal(hvigor.tsc, false);
  assert.ok(hvigor.nodeTests.includes('tests/affected.test.mjs'));
  const checkScript = select(change('scripts/check.ps1', 'a', 'b'));
  assert.equal(checkScript.tsc, true);
  assert.deepEqual(checkScript.compile, { main: true, test: true });
  assert.equal(checkScript.nodeTests.length, Object.keys(sources).filter(p => /^tests\/[^/]+\.test\.mjs$/.test(p)).length);
  const hook = select(change('.githooks/pre-commit', 'a', 'b'));
  assert.equal(hook.tsc, true);
  assert.deepEqual(hook.compile, { main: true, test: true });
  const deviceRunner = select(change('scripts/device-test.ps1', 'a', 'b'));
  assert.deepEqual(deviceRunner.compile, { main: false, test: false });
  assert.ok(deviceRunner.nodeTests.includes('tests/affected.test.mjs'));
  assert.ok(deviceRunner.nodeTests.includes('tests/stale-haps.test.mjs'));
  assert.ok(deviceRunner.nodeTests.includes('tests/device-test-guards.test.mjs'));
});

test('storage foundation is full and docs alone are docs-only', () => {
  const full = select(change(`${main}domain/Schema.ts`, 'a', 'b'));
  assert.equal(full.full, `${main}domain/Schema.ts`);
  assert.equal(full.tsc, true);
  assert.deepEqual(full.compile, { main: true, test: true });
  assert.equal(full.nodeTests.length, Object.keys(sources).filter(p => /^tests\/[^/]+\.test\.mjs$/.test(p)).length);

  const docs = select(change('docs/design/design-principles.md', 'a', 'b'));
  assert.equal(docs.docsOnly, true);
  assert.equal(docs.full, false);
  assert.equal(docs.tsc, false);
  assert.deepEqual(docs.nodeTests, ['tests/docs-maintenance.test.mjs']);
  assert.deepEqual(docs.compile, { main: false, test: false });

  const privacyChange = select(change('docs/privacy-policy.md', 'a', 'b'));
  assert.ok(privacyChange.nodeTests.includes('tests/android-offline-and-assets-guard.test.mjs'));
  assert.ok(privacyChange.nodeTests.includes('tests/docs-maintenance.test.mjs'));

  const androidChange = select(change('android/core-domain/src/main/kotlin/com/app/nianji/domain/NianjiSchemaVersion.kt', 'a', 'b'));
  assert.equal(androidChange.tsc, false);
  assert.deepEqual(androidChange.compile, { main: false, test: false });
  assert.equal(androidChange.files[0].category, 'android');
  assert.ok(androidChange.nodeTests.includes('tests/android-offline-and-assets-guard.test.mjs'));
  assert.ok(androidChange.nodeTests.includes('tests/comment-hygiene-guard.test.mjs'));
  assert.ok(androidChange.nodeTests.includes('tests/architecture-ratchet.test.mjs'));

  // Controlled docs / design tokens registered in NODE_TEXT_SCANS still trigger their guards under -Affected.
  const cssChange = select(change('docs/design/design.css', 'a', 'b'));
  assert.ok(cssChange.nodeTests.includes('tests/design-colors.test.mjs'));
  assert.ok(cssChange.nodeTests.includes('tests/design-tokens.test.mjs'));
  const leaseChange = select(change('EXCEPTIONS.md', 'a', 'b'));
  assert.ok(leaseChange.nodeTests.includes('tests/architecture-ratchet.test.mjs'));
  assert.ok(leaseChange.nodeTests.includes('tests/docs-maintenance.test.mjs'));
});

test('node graph follows dynamic imports, extensionless TS, deleted imports, fixtures, fonts and hook config', () => {
  const path = `${main}domain/Stats.ts`;
  const fixtureSources = { ...sources,
    'tests/graph.test.mjs': "import('./support/graph.mjs');",
    'tests/support/graph.mjs': "import '../../entry/src/main/ets/domain/Stats.ts';",
  };
  const r = selectAffected([change(path, 'export const x = 1', 'export const x = 2')], fixtureSources);
  assert.ok(r.nodeTests.includes('tests/graph.test.mjs'));
  assert.deepEqual(importsOf(`${main}application/StatsService.ts`, "import { x } from '../domain/Stats';", sources), [path]);

  // Fixtures referenced by filename select the consuming node tests.
  const fixture = select(change('tests/fixtures/engine-vectors.json', '{}', '{"a":1}'));
  assert.ok(fixture.nodeTests.includes('tests/daily-rules.test.mjs'));
  assert.ok(fixture.nodeTests.includes('tests/sequential.test.mjs'));

  // Font rawfiles select font-coverage and compile main only.
  const font = select(change('entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf', '', ''));
  assert.ok(font.nodeTests.includes('tests/font-coverage.test.mjs'));
  assert.deepEqual(font.compile, { main: true, test: false });

  // Hook config selects agent-guard only.
  const hookConfig = select(change('.claude/settings.json', '{}', '{"hooks":{}}'));
  assert.equal(hookConfig.files[0].category, 'hook-config');
  assert.deepEqual(hookConfig.nodeTests, ['tests/agent-guard.test.mjs']);

  // register-ets selects every node test.
  const register = select(change('tests/register-ets.mjs', 'a', 'b'));
  assert.equal(register.nodeTests.length, Object.keys(sources).filter(p => /^tests\/[^/]+\.test\.mjs$/.test(p)).length);

  // Tests that use variable dynamic import() are still selected when their targets change.
  assert.ok(select(change(`${main}application/SystemBackup.ts`, 'a', 'b')).nodeTests.includes('tests/system-backup.test.mjs'));
  assert.ok(select(change(`${main}presentation/FontPrefs.ts`, 'a', 'b')).nodeTests.includes('tests/presentation-font-prefs.test.mjs'));
  assert.ok(select(change('entry/src/ohosTest/ets/test/HistoryDates.ts', 'a', 'b')).nodeTests.includes('tests/history-ui-dates.test.mjs'));
});

test('brand originals only reach the lotus seam check; generated Lotus and font manifest have consumers', () => {
  const brand = select(change('品牌/gen_logo.py', 'old', 'new'));
  assert.deepEqual(brand.nodeTests, ['tests/presentation-lotus.test.mjs']);
  assert.deepEqual(brand.compile, { main: false, test: false });
  assert.deepEqual(select(change('品牌/念迹-logo.svg', 'old', 'new')).nodeTests, []);
  const lotus = select(change(`${main}presentation/Lotus.ts`, 'old', 'new'));
  assert.ok(lotus.nodeTests.includes('tests/presentation-lotus.test.mjs'));
  const font = select(change('品牌/字体子集.txt', 'old', 'new'));
  assert.ok(font.nodeTests.includes('tests/font-coverage.test.mjs'));
});

test('countCases and runGroups isolate suites, preserve case order, put ShotsUi last and reject unknown entries', () => {
  assert.equal(countCases('TodayUi,TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared', parsed),
    parsed.filter(c => c.id.startsWith('TodayUi#')).length);
  assert.throws(() => countCases('TodayUi#typo', parsed), /Unknown/);

  const suites = [...new Set(parsed.map(c => c.id.split('#')[0]))];
  assert.deepEqual(runGroups('all', parsed), [...suites.filter(s => s !== 'ShotsUi').sort(), 'ShotsUi']);
  const today = 'TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared';
  assert.ok(parsed.some(c => c.id === today));
  assert.ok(parsed.some(c => c.id === 'ShotsUi#today'));
  assert.deepEqual(runGroups(`ShotsUi#today,${today},StatsUi`, parsed), ['StatsUi', today, 'ShotsUi#today']);
  assert.deepEqual(runGroups(`TodayUi,${today}`, parsed), ['TodayUi']);
  assert.deepEqual(runGroups(`${today},TodayUi`, parsed), ['TodayUi']);
  const pair = parsed.filter(c => c.id.startsWith('TodayUi#')).slice(0, 2).map(c => c.id).reverse();
  assert.equal(pair.length, 2);
  assert.deepEqual(runGroups(` ${pair[0]} , ${pair[1]},${pair[0]} `, parsed), [pair.join(',')]);
  assert.deepEqual(runGroups(' StatsUi ,StatsUi', parsed), ['StatsUi']);
  for (const entry of ['UnknownSuite', 'TodayUi#typo', `TodayUi,TodayUi#typo`, '']) {
    assert.throws(() => runGroups(entry, parsed), /Unknown device case or suite:/);
  }
});

test('runs and count CLI print expected output and reject unknown entries', () => {
  // Match impact-git's file-backed stdio to avoid Windows sandbox pipe restrictions.
  const dir = mkdtempSync(join(tmpdir(), 'nianji-runs-'));
  const output = join(dir, 'stdout'), errors = join(dir, 'stderr');
  const stdout = openSync(output, 'w'), stderr = openSync(errors, 'w');
  try {
    const options = { stdio: ['ignore', stdout, stderr], windowsHide: true };
    execFileSync(process.execPath, ['scripts/affected.mjs', '--runs', 'all'], options);
    assert.equal(readFileSync(output, 'utf8').trimEnd(), runGroups('all', parsed).join('\n'));
    assert.throws(() => execFileSync(process.execPath, ['scripts/affected.mjs', '--runs', 'TodayUi#typo'], options),
      error => error.status === 2 && /Unknown device case or suite: TodayUi#typo/.test(readFileSync(errors, 'utf8')));
    assert.throws(() => execFileSync(process.execPath, ['scripts/affected.mjs', '--count', 'TodayUi#typo'], options),
      error => error.status === 2 && /Unknown device case or suite: TodayUi#typo/.test(readFileSync(errors, 'utf8')));
  } finally {
    closeSync(stdout); closeSync(stderr);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JSON and human summaries omit removed device selection fields and preserve ASCII escaping and encoding', () => {
  const r = select(change('品牌/字体子集.txt', 'old', 'new'));
  const json = jsonSummary(r);
  assert.doesNotMatch(json, /[^\x00-\x7f]/);
  const data = JSON.parse(json);
  assert.deepEqual(Object.keys(data).sort(), ['compile', 'docsOnly', 'files', 'full', 'nodeTests', 'tsc']);
  assert.deepEqual(data.files, [{ path: '品牌/字体子集.txt', category: 'brand' }]);
  const text = humanSummary(r);
  assert.match(text, /变更文件\n  品牌\/字体子集\.txt: brand/);
  assert.match(text, /设备用例：由开发者逐条选定（见 AGENTS\.md 最小充分回归）/);
  assert.match(text, /全量（存储底座）: 否/);
  assert.match(text, /品牌源稿只有 gen_logo\.py/);

  for (const path of ['scripts/affected.mjs', 'scripts/impact-map.mjs', 'scripts/impact-source.mjs', 'scripts/impact-select.mjs', 'scripts/impact-git.mjs', 'scripts/check.ps1', 'scripts/android-gradle.ps1', 'scripts/device-test.ps1', 'tests/affected.test.mjs']) {
    const bytes = readFileSync(path);
    assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], path);
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    assert.ok(decoded.split('\n').length < 800, path);
    if (path.endsWith('.ps1')) assert.ok(bytes.every(b => b < 128), path);
  }
});

test('files outside source classification carry no line ranges even when Git diffs them as text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-gitchanges-'));
  try {
    const run = args => git(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], dir);
    run(['init', '-q']);
    writeFileSync(join(dir, 'gen.py'), 'a = 1\n');
    writeFileSync(join(dir, 'View.ts'), 'export const a = 1;\n');
    run(['add', '.']);
    run(['commit', '-q', '-m', 'base']);
    writeFileSync(join(dir, 'gen.py'), 'a = 2\nb = 3\n');
    writeFileSync(join(dir, 'View.ts'), 'export const a = 2;\n');
    const changes = gitChanges('HEAD', dir);
    assert.deepEqual(changes.find(c => c.path === 'gen.py'), { path: 'gen.py', oldText: '', newText: '', diff: { removed: [], added: [] } });
    const view = changes.find(c => c.path === 'View.ts').diff;
    assert.deepEqual([view.removed, view.added], [[1], [1]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('gitChanges preserves whitespace-only edits inside strings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-gitspace-'));
  try {
    const run = args => git(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], dir);
    run(['init', '-q']);
    writeFileSync(join(dir, 'View.ts'), 'export const label = "7/28 品";\n');
    run(['add', '.']);
    run(['commit', '-q', '-m', 'base']);
    writeFileSync(join(dir, 'View.ts'), 'export const label = "7 / 28 品";\n');
    const changes = gitChanges('HEAD', dir);
    const view = changes.find(c => c.path === 'View.ts');
    assert.ok(view, 'whitespace-only edit inside string must be detected');
    assert.deepEqual([view.diff.removed, view.diff.added], [[1], [1]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('live Git input includes untracked additions and returns zero-context line ranges', () => {
  const changes = gitChanges();
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
  for (const path of untracked) assert.ok(changes.some(c => c.path === path), path);
  for (const c of changes) {
    assert.ok(c.diff.added.every(n => n > 0 && n <= c.newText.split('\n').length));
    assert.ok(c.diff.removed.every(n => n > 0 && n <= c.oldText.split('\n').length));
  }
  assert.throws(() => gitChanges('not-a-valid-revision-for-impact-tests'), /git rev-parse failed/);
});

test('PowerShell entry points preserve runner filters, count override and shared check blocks', () => {
  const device = readFileSync('scripts/device-test.ps1', 'utf8');
  assert.match(device, /\$caseRuns = @\(\$runs \| Where-Object \{ \$_ \}\)/);
  assert.match(device, /@\('-s', 'class', \$caseRun\)/);
  assert.match(device, /--count \$filter/);
  assert.match(device, /PSBoundParameters\.ContainsKey\('Expected'\)/);
  assert.doesNotMatch(device, /Expected\s*=\s*45/);
  assert.match(device, /\$Cases\.Split\(','\)/);
  assert.match(device, /\^ShotsUi\(\?:#\|\$\)/);
  assert.match(device, /file recv '\/data\/app\/el2\/100\/base\/com\.app\.nianji\/cache\/shots\/' \$shots/);
  assert.ok(device.indexOf('file recv') > device.indexOf("throw 'Device tests did not all pass'"));
  assert.match(device, /Remove-Item -LiteralPath \$shots -Recurse -Force/);
  assert.doesNotMatch(device, /shell\s+rm/);

  const check = readFileSync('scripts/check.ps1', 'utf8');
  assert.equal([...check.matchAll(/& \$node \$tsc --noEmit/g)].length, 1);
  assert.match(check, /\$nodeTests\s*=\s*@\(if \(\$Affected\)/);
  assert.match(check, /\$nodeTests\.Count -gt 0/);
  const hook = readFileSync('.githooks/pre-commit', 'utf8');
  assert.match(hook, /check\.ps1 -Commit/);
  assert.doesNotMatch(hook, /check\.ps1 -Quick/);
  assert.match(check, /\[switch\]\$Commit/);
  assert.match(check, /if \(\$Commit\) \{ \$Base = 'HEAD' \}/);
  assert.ok(check.indexOf('& $node $tsc --noEmit') < check.indexOf("-Task 'default@PackageHap'"));
  assert.ok(check.indexOf("-Task 'ohosTest@PackageHap'") < check.indexOf('==> Full storage foundation:'));
  assert.doesNotMatch(check, /deviceCommand|deviceCases|screenshots|nearFull/);
  assert.match(check, /if \(\$Commit\)\s*\{\s*& \$runHost\s*& \$runCompile\s*\}/);
  assert.match(check, /\$compileMain = if \(\$Affected -or \$Commit\) \{ \$plan.compile.main \} else \{ -not \$Quick \}/);
});
