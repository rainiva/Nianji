import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from '../scripts/impact-git.mjs';
import { loadSources, selectAffected, classifyPage, parseCases, categoryOf, deviceEntries, countCases, importsOf, changedSymbols, layoutLines, jsonSummary, gitChanges } from '../scripts/affected.mjs';
import { CASES, SCREENS, SHOT_CASES, SHARED_PAGE_FILES, INFRA, NODE_TEXT_SCANS, NEAR_FULL_RATIO } from '../scripts/impact-map.mjs';
import { symbolKinds, parseDiff } from '../scripts/impact-source.mjs';

const sources = loadSources();
const main = 'entry/src/main/ets/';
const page = name => `${main}pages/${name}.ets`;
const change = (path, oldText, newText) => ({ path, oldText, newText });
const select = (...changes) => selectAffected(changes, sources);
const ids = result => result.deviceCases.map(c => c.id);
const parsed = Object.entries(sources).filter(([p]) => /\/test\/.*\.test\.ets$/.test(p))
  .flatMap(([path, text]) => parseCases(text).map(c => ({ ...c, path })));

test('map covers tracked paths, exact device cases, screens and existing service/infra paths', () => {
  const tracked = git(['ls-files', '-z']).split('\0').filter(Boolean);
  for (const path of tracked) assert.ok(categoryOf(path), path);
  assert.equal(parsed.length, 55 + Object.keys(SCREENS).length);
  assert.deepEqual(CASES.map(c => c.id).sort(), parsed.map(c => c.id).sort());
  for (const c of CASES) {
    assert.equal(c.check, c.id.startsWith('ShotsUi#') ? 'shot' : c.id.startsWith('AccessUi#') ? 'layout' : /^(ArkDataVerification|ServicesOnArkData)#/.test(c.id) ? 'storage' : 'functional');
    for (const s of c.screens) assert.ok(SCREENS[s], `${c.id}: ${s}`);
    for (const p of c.services ?? []) assert.ok(existsSync(p), p);
  }
  for (const [p, entries] of Object.entries(INFRA)) { assert.ok(existsSync(p), p); countCases(entries.join(','), parsed); }
  for (const paths of Object.values(SCREENS)) for (const path of paths) assert.ok(existsSync(path), path);
  for (const path of tracked.filter(p => p.startsWith(`${main}pages/`) && !SHARED_PAGE_FILES.includes(p))) {
    assert.ok(Object.values(SCREENS).some(files => files.includes(path)), path);
  }
  for (const [path, text] of Object.entries(sources).filter(([p]) => /^tests\/[^/]+\.test\.mjs$/.test(p))) {
    if (/\b(?:readFileSync|readdirSync)\s*\(/.test(text)) {
      assert.ok(NODE_TEXT_SCANS[path]?.length, path);
    }
  }
});

test('every screen has exactly one shot case and every shot belongs to one screen', () => {
  const shots = CASES.filter(c => c.check === 'shot');
  assert.equal(shots.length, Object.keys(SCREENS).length);
  for (const screen of Object.keys(SCREENS)) {
    assert.equal(shots.filter(c => c.screens.includes(screen)).length, 1, screen);
  }
  for (const c of shots) {
    assert.deepEqual(c.screens.length, 1, c.id);
    assert.ok(SCREENS[c.screens[0]], c.id);
    assert.equal(c.id, `ShotsUi#${c.screens[0].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())}`);
    assert.equal(SHOT_CASES[c.screens[0]], c.id);
  }
});

test('shots are isolated from foundation, infrastructure, helpers and other suites', () => {
  for (const path of [`${main}domain/Schema.ts`, `${main}infrastructure/FontSignal.ets`,
    'entry/src/ohosTest/ets/test/UiHelpers.ets', 'entry/src/ohosTest/ets/test/TodayUi.test.ets']) {
    const text = sources[path];
    const r = select(change(path, text, `${text}\nconsole.info('changed');`));
    assert.deepEqual(r.shotCases, [], path);
    assert.ok(r.deviceCases.every(c => !c.id.startsWith('ShotsUi#')), path);
  }
  const full = select(change(`${main}domain/Schema.ts`, 'a', 'b'));
  assert.equal(full.nearFull, true, 'shot cases must not dilute the functional denominator');
});

test('ShotsUi edits select changed bodies or the entire suite for hook changes', () => {
  const path = 'entry/src/ohosTest/ets/test/ShotsUi.test.ets';
  const text = sources[path];
  assert.ok(text);
  const one = select(change(path, text, text.replace("'today', 'today-list'", "'today', 'today-add'")));
  assert.deepEqual(one.shotCases.map(c => c.id), ['ShotsUi#today']);
  assert.deepEqual(one.deviceCases, []);
  const whole = select(change(path, text, text.replace('setFontSizeScale(1)', 'setFontSizeScale(1.0)')));
  assert.equal(whole.shotCases.length, Object.keys(SCREENS).length);
  assert.equal(whole.nearFull, false);
});

test('TestAbility registration-only commit selects ShotsUi without foundation full', () => {
  const path = 'entry/src/ohosTest/ets/testability/TestAbility.ets';
  const before = git(['show', `27b7b27~1:${path}`]);
  const after = git(['show', `27b7b27:${path}`]);
  const diff = parseDiff(git(['diff', '-w', '-U0', '27b7b27~1', '27b7b27', '--', path]));
  for (const c of [{ path, oldText: before, newText: after, diff }, change(path, after, before)]) {
    const r = select(c);
    assert.equal(r.full, false);
    assert.deepEqual(r.compile, { main: false, test: true });
    assert.equal(r.tsc, false);
    assert.deepEqual(ids(r), []);
    assert.deepEqual(deviceEntries(r.shotCases.map(c => c.id)), ['ShotsUi']);
    assert.deepEqual(r.screenshots, []);
  }
});

test('TestAbility resolves registration bindings in old/new text and describe names', () => {
  const path = 'entry/src/ohosTest/ets/testability/TestAbility.ets';
  const before = "import run from '../test/Database.test';\n  run(this.context);\n";
  const after = before.replace('Database.test', 'TodayUi.test');
  const r = select(change(path, before, after));
  assert.equal(r.full, false);
  assert.deepEqual(deviceEntries(ids(r)), ['ArkDataVerification', 'TodayUi']);
  assert.deepEqual(r.shotCases, []);
  const renamed = select(change(path, before, before.replaceAll('run', 'renamed')));
  assert.equal(renamed.full, false);
  assert.deepEqual(deviceEntries(ids(renamed)), ['ArkDataVerification']);
  const removedCall = select(change(path, before, before.replace('  run(this.context);\n', '')));
  assert.deepEqual(deviceEntries(ids(removedCall)), ['ArkDataVerification']);
  const unused = select(change(path, '', "import run from '../test/Database.test';\n"));
  assert.equal(unused.full, false);
  assert.deepEqual(ids(unused), []);
});

test('TestAbility ignores blank/comments but non-registration code retains full', () => {
  const path = 'entry/src/ohosTest/ets/testability/TestAbility.ets';
  const text = sources[path];
  for (const addition of ['\n', '\n// registration note\n', '\n/* multi-line\n comment */\n']) {
    const r = select(change(path, text, text + addition));
    assert.equal(r.full, false);
    assert.deepEqual(ids(r), []);
    assert.deepEqual(r.shotCases, []);
  }
  for (const statement of ["console.info('extra');", 'notImported(this.context);',
    'shotsUiTests(otherContext);', "import other from '../test/UiHelpers';",
    'if (enabled) shotsUiTests(this.context);', 'shotsUiTests(this.context); extra();']) {
    const r = select(change(path, text, `${text}\n${statement}\n`));
    assert.equal(r.full, path, statement);
    assert.equal(r.deviceCases.length, CASES.filter(c => c.check !== 'shot').length);
    assert.deepEqual(r.shotCases, []);
  }
  for (const other of ['testrunner/NianjiTestRunner.ets', 'testability/OtherAbility.ets', 'pages/TestHost.ets']) {
    assert.ok(select(change(`entry/src/ohosTest/ets/${other}`, 'before', 'after')).full, other);
  }
  assert.ok(select(change('entry/src/ohosTest/module.json5', '{}', '{"changed":true}')).full);
});

test('near-full ratio counts functional cases only, at the threshold boundary', () => {
  const functional = CASES.filter(c => c.check !== 'shot');
  const cases = functional.slice(0, Math.ceil(functional.length * NEAR_FULL_RATIO));
  const suites = [...new Set(cases.map(c => c.id.split('#')[0]))];
  const changes = suites.map(suite => {
    const path = parsed.find(c => c.id.startsWith(`${suite}#`)).path;
    const body = cases.filter(c => c.id.startsWith(`${suite}#`)).map(c =>
      `  it('${c.id.split('#')[1]}', 0, () => { oldCall(); });`).join('\n');
    const text = `describe('${suite}', () => {\n${body}\n});`;
    return change(path, text, text.replaceAll('oldCall()', 'newCall()'));
  });
  const r = select(...changes);
  assert.equal(r.deviceCases.length, cases.length);
  assert.deepEqual(r.shotCases, []);
  assert.equal(r.nearFull, true);
});

test('Theme numeric constant changes take screenshots only', () => {
  const path = page('Theme');
  const r = select(change(path, sources[path], sources[path].replace('FS_NAME: number = 18', 'FS_NAME: number = 17')));
  assert.deepEqual(ids(r), []);
  const users = Object.entries(sources).filter(([p, t]) => p.startsWith(`${main}pages/`) && p !== path && /\bFS_NAME\b/.test(t));
  const screens = Object.entries(SCREENS).filter(([, files]) => users.some(([p]) => files.includes(p))).map(([s]) => s);
  assert.deepEqual(r.screenshots, screens.sort());
  assert.deepEqual(r.shotCases.map(c => c.id).sort(), CASES.filter(c => c.check === 'shot' && screens.includes(c.screens[0])).map(c => c.id).sort());
  assert.ok(r.shotCases.every(c => c.reasons.some(reason => reason.startsWith('截图核对: '))));
  assert.deepEqual(r.shotCases[0].reasons, [`截图核对: ${path}: #FS_NAME (style)`]);
  assert.deepEqual(r.compile, { main: true, test: true });
  const summary = JSON.parse(jsonSummary(r));
  assert.ok(summary.deviceCommand.includes('ShotsUi#'));
  assert.deepEqual(summary.shotCases, r.shotCases);
  assert.equal(r.tsc, false);
  assert.equal(r.full, false);
});

test('new shared numeric export leaves large-font width users selecting only layout cases', () => {
  const theme = page('Theme'), sheet = page('today/FreeSheet');
  const beforeTheme = 'export const MIN_TOUCH: number = 48;\n';
  const beforeSheet = "import { MIN_TOUCH } from '../Theme';\nText(x).width(MIN_TOUCH)\n";
  const afterSheet = "import { MIN_TOUCH, NEW } from '../Theme';\nText(x).width(stackedAt(x) ? NEW : MIN_TOUCH)\n";
  const screens = Object.entries(SCREENS).filter(([, files]) => files.includes(sheet)).map(([s]) => s).sort();
  const expected = CASES.filter(c => c.check === 'layout' && c.screens.some(s => screens.includes(s))).map(c => c.id).sort();
  assert.ok(expected.length > 0);
  for (const comment of ['', ' // large-font stepper']) {
    const afterTheme = `${beforeTheme}export const NEW: number = 56;${comment}\n`;
    const fixture = { ...sources, [theme]: afterTheme, [sheet]: afterSheet };
    const r = selectAffected([change(theme, beforeTheme, afterTheme), change(sheet, beforeSheet, afterSheet)], fixture);
    assert.deepEqual(ids(r), expected);
    assert.equal(r.files.find(f => f.path === theme).kind, 'style');
    assert.equal(r.files.find(f => f.path === sheet).kind, 'layout');
    assert.deepEqual(r.screenshots, screens);
    const constantOnly = selectAffected([change(theme, beforeTheme, afterTheme)], fixture);
    assert.deepEqual(ids(constantOnly), []);
  }
});

test('new shared exported function still selects functional cases through its page users', () => {
  const theme = page('Theme'), sheet = page('today/FreeSheet');
  const beforeTheme = 'export const MIN_TOUCH: number = 48;\n';
  const afterTheme = `${beforeTheme}export function newWidth(): number { return 56; }\n`;
  const sheetText = "import { newWidth } from '../Theme';\nText(x).width(newWidth())\n";
  const screens = Object.entries(SCREENS).filter(([, files]) => files.includes(sheet)).map(([s]) => s).sort();
  const expected = CASES.filter(c => c.check !== 'shot' && c.screens.some(s => screens.includes(s))).map(c => c.id).sort();
  assert.ok(expected.some(id => CASES.find(c => c.id === id).check === 'functional'));
  const r = selectAffected([change(theme, beforeTheme, afterTheme)], { ...sources, [theme]: afterTheme, [sheet]: sheetText });
  assert.equal(r.files[0].kind, 'structural');
  assert.deepEqual(ids(r), expected);
  assert.deepEqual(r.screenshots, screens);
});

test('style replacement, comments and pure added ids are device neutral', () => {
  const r = select(change(page('today/TaskRow'), 'Text(name).fontSize(FS_NAME)', 'Text(name).fontSize(FS_VALUE)'));
  assert.equal(r.files[0].kind, 'style');
  assert.deepEqual(ids(r), []);
  assert.equal(classifyPage('// old\nText(x)', '// new\nText(x)\n.id(\'new\')'), 'neutral');
  assert.equal(classifyPage('Text(x)', "Text(x).id('new')"), 'neutral');
  assert.equal(classifyPage('Text(x).fontSize(18).onClick(old)', 'Text(x).fontSize(17).onClick(next)'), 'structural');
});

test('stacked branch wrapper selects only layout cases on stats-list, else is structural', () => {
  const before = 'Column() {\nText(value)\n}';
  const after = 'Column() {\nif (stackedAt(this.textScale.fontScale)) {\nColumn() { Text(value) }\n} else {\nText(value)\n}\n}';
  const r = select(change(page('stats/StatsPage'), before, after));
  assert.equal(r.files[0].kind, 'layout');
  assert.deepEqual(ids(r), CASES.filter(c => c.check === 'layout' && c.screens.includes('stats-list')).map(c => c.id).sort());
  assert.equal(classifyPage(after, after.replace('Text(value)\n}', 'Text(other)\n}')), 'structural');
  assert.equal(classifyPage('Text(x)', 'Text(x)\n// if (stackedAt(x)) {\n// fake\n// }'), 'neutral');
});

test('structural task-manage impact follows screen map', () => {
  const r = select(change(page('task/TaskManagePage'), 'save(old)', 'save(next)'));
  assert.deepEqual(ids(r), CASES.filter(c => c.check !== 'shot' && c.screens.includes('task-manage')).map(c => c.id).sort());
});

test('removed ids reach referencing suites beyond the page screens', () => {
  const r = select(change(page('settings/AboutPage'), "Text(x).id('record-input')", 'Text(x)'));
  assert.ok(ids(r).includes('TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared'));
});

test('application selects matching storage cases and transitive node importers; domain stays on host', () => {
  const r = select(change(`${main}application/StatsService.ts`, 'export class StatsService { old() {} }', 'export class StatsService { next() {} }'));
  assert.ok(ids(r).includes('ServicesOnArkData#statsOverviewCountsDaysTotalsAndChapterSources'));
  assert.ok(r.deviceCases.every(c => c.id.startsWith('ServicesOnArkData#')));
  assert.ok(r.nodeTests.includes('tests/stats-service.test.mjs'));
  assert.equal(r.tsc, true);
  const domain = select(change(`${main}domain/Stats.ts`, 'export const fake = 1;', 'export const fake = 2;'));
  assert.deepEqual(ids(domain), []);
  assert.ok(domain.nodeTests.includes('tests/stats-service.test.mjs'));
});

test('storage foundation is full and docs alone are docs-only', () => {
  const full = select(change(`${main}domain/Schema.ts`, 'a', 'b'));
  assert.equal(full.deviceCases.length, parsed.length - Object.keys(SCREENS).length);
  assert.ok(full.full);
  assert.equal(full.nearFull, true);
  const docs = select(change('docs/work.md', 'a', 'b'));
  assert.equal(docs.docsOnly, true);
  assert.deepEqual(docs.nodeTests, ['tests/docs-maintenance.test.mjs']);
  assert.deepEqual(docs.compile, { main: false, test: false });
  assert.throws(() => select(change('unknown/new.xyz', '', 'x')), /impact-map\.mjs/);
  assert.throws(() => select(change(page('new/Unregistered'), '', 'Text(x)')), /SCREENS/);
});

test('suite body is case precise; helper/import/hook changes select whole suite', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const text = sources[path];
  const one = select(change(path, text, text.replace("'700'", "'701'")));
  assert.deepEqual(ids(one), ['TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared']);
  const whole = select(change(path, text, text.replace('return rect.bottom - rect.top;', 'return rect.bottom - rect.top + 1;')));
  assert.deepEqual(deviceEntries(ids(whole), CASES), ['TodayUi']);
  assert.equal(countCases('TodayUi,TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared', parsed), 4);
  assert.throws(() => countCases('TodayUi#typo', parsed), /Unknown/);
});

test('device run groups isolate suites, preserve case order and put ShotsUi last', async () => {
  const { runGroups } = await import('../scripts/affected.mjs');
  assert.equal(typeof runGroups, 'function');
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

test('runs CLI prints the same suite groups as the selection API and rejects unknown entries', async () => {
  const { runGroups } = await import('../scripts/affected.mjs');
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
  } finally {
    closeSync(stdout); closeSync(stderr);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('helper references outside bodies select a suite; inside bodies select cases', () => {
  const path = 'entry/src/ohosTest/ets/test/UiHelpers.ets';
  const oldText = sources[path];
  const r = select(change(path, oldText, oldText.replace("await settled(driver, ON.id('record-close'), 4500);", "await settled(driver, ON.id('record-close'), 4501);")));
  assert.ok(ids(r).includes('TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared'));
  assert.ok(!ids(r).includes('TodayUi#fixedChapterTaskDefaultsToItsChapterAndRecordsTheGoal'));
  assert.ok(ids(r).filter(id => id.startsWith('HistoryUi#')).length === 5);
});

test('device-suite ignores blank/comment-only changes between cases but keeps real suite statements', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const text = sources[path];
  const boundary = text.indexOf("    it('subtaskTaskRecordsOnePartThenEveryPartByItsGoal'");
  assert.ok(boundary > 0);
  const insert = addition => text.slice(0, boundary) + addition + text.slice(boundary);
  for (const addition of ['\n', '    // suite explanation\n', '    /* explanation\n     * continued\n     */\n']) {
    assert.deepEqual(ids(select(change(path, text, insert(addition)))), [], addition);
    assert.deepEqual(ids(select(change(path, insert(addition), text))), [], `removed: ${addition}`);
  }
  const actual = select(change(path, text, insert("    console.info('suite setup');\n")));
  assert.deepEqual(deviceEntries(ids(actual), CASES), ['TodayUi']);
});

test('device-suite deleting a whole case never selects its old-only id', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const text = sources[path];
  const first = parseCases(text)[0];
  const oldText = text.replace(first.id.split('#')[1], 'removedCaseForImpactRegression');
  const newText = text.split('\n').filter((_, i) => i < first.start - 1 || i >= first.end).join('\n');
  assert.ok(!CASES.some(c => c.id === 'TodayUi#removedCaseForImpactRegression'));
  assert.equal(parseCases(newText).length, parseCases(text).length - 1);
  assert.deepEqual(ids(select(change(path, oldText, newText))), []);
});

test('device-suite renaming a case selects only its new id', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const newText = sources[path];
  const first = parseCases(newText)[0];
  const oldText = newText.replace(first.id.split('#')[1], 'removedCaseForImpactRegression');
  assert.deepEqual(ids(select(change(path, oldText, newText))), [first.id]);
});

test('device-suite deleting a helper line selects every current case, never old-only ids', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const newText = sources[path];
  const oldText = `const removedHelper = true;\n${newText.replace(
    parseCases(newText)[0].id.split('#')[1], 'removedCaseForImpactRegression')}`;
  assert.deepEqual(ids(select(change(path, oldText, newText))), parseCases(newText).map(c => c.id).sort());
});

test('device-suite import edits select only cases using the changed names', () => {
  const path = 'entry/src/ohosTest/ets/test/SettingsUi.test.ets';
  const newText = sources[path];
  const users = parseCases(newText).filter(c => /\bgoneFromForm\b/.test(newText.split('\n').slice(c.start - 1, c.end).join('\n'))).map(c => c.id).sort();
  assert.deepEqual(users, ['SettingsUi#newScriptureIsFilledFromTheBuiltinList', 'SettingsUi#scriptureDeleteConfirmFoldsWhenEditingStarts']);
  const oldText = newText.replace('gone, goneFromForm, initializeUiDatabase,', 'gone, initializeUiDatabase,');
  assert.notEqual(oldText, newText);
  assert.deepEqual(ids(select(change(path, oldText, newText))), users);
  assert.deepEqual(ids(select(change(path, newText, oldText))), users);
  // Member access such as ON.type('Text') is not a use of an imported `type`.
  const withoutType = newText.replace('shows, tapText, type\n', 'shows, tapText\n');
  assert.notEqual(withoutType, newText);
  assert.deepEqual(ids(select(change(path, withoutType, newText))), users);
  // Reordering names changes no binding.
  const reordered = newText.replace('gone, goneFromForm, initializeUiDatabase,', 'goneFromForm, gone, initializeUiDatabase,');
  assert.deepEqual(ids(select(change(path, newText, reordered))), []);
  // Moving a name to another module changes its binding; an import form we do not parse keeps the whole suite.
  const moved = newText.replace('gone, goneFromForm, initializeUiDatabase,', 'gone, initializeUiDatabase,')
    .replace("} from './UiHelpers';", "} from './UiHelpers';\nimport { goneFromForm } from './FormHelpers';");
  assert.deepEqual(ids(select(change(path, newText, moved))), users);
  const all = parseCases(newText).map(c => c.id).sort();
  assert.deepEqual(ids(select(change(path, newText, `import './SideEffect';\n${newText}`))), all);
});

test('device-suite deleting the entire file selects no cases', () => {
  const path = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  for (const newText of ['', undefined]) {
    assert.deepEqual(ids(select(change(path, sources[path], newText))), []);
  }
});

test('helper symbol changes never select a case that only the old suite text had', () => {
  const helper = 'entry/src/ohosTest/ets/test/UiHelpers.ets';
  const anchor = "await settled(driver, ON.id('record-close'), 4500);";
  assert.ok(sources[helper].includes(anchor));
  const suite = 'entry/src/ohosTest/ets/test/TodayUi.test.ets';
  const first = parseCases(sources[suite])[0];
  assert.ok(sources[suite].includes('openPanel('));
  const oldSuite = sources[suite].replace(first.id.split('#')[1], 'removedCaseForImpactRegression');
  const r = select(change(helper, sources[helper], sources[helper].replace(anchor, anchor.replace('4500', '4501'))),
    change(suite, oldSuite, sources[suite]));
  assert.ok(!ids(r).includes('TodayUi#removedCaseForImpactRegression'));
  assert.ok(ids(r).includes(first.id));
});

test('device-helper blank/comment-only edits do not change referenced symbols', () => {
  const path = 'entry/src/ohosTest/ets/test/UiHelpers.ets';
  const text = sources[path];
  const marker = 'export async function openPanel(';
  for (const addition of ['\n', '// helper explanation\n', '/* helper explanation\n * continued\n */\n']) {
    const updated = text.replace(marker, addition + marker);
    assert.deepEqual(ids(select(change(path, text, updated))), []);
    assert.deepEqual(ids(select(change(path, updated, text))), []);
  }
  const anchor = "await settled(driver, ON.id('record-close'), 4500);";
  assert.ok(text.includes(anchor));
  const body = text.replace(anchor, `// body explanation\n  ${anchor}`);
  assert.deepEqual(ids(select(change(path, text, body))), []);
});

test('shared symbols have independent kinds and unused additions stay neutral', () => {
  const oldText = 'export const FS_NAME: number = 18;';
  const newText = 'export const FS_NAME: number = 17;\nexport function NobodyUsesThis() { action(); }';
  const r = select(change(page('Theme'), oldText, newText));
  assert.deepEqual(ids(r), []);
  assert.equal(r.files[0].kind, 'style');
});

test('layout tokenizer ignores quoted braces and does not classify else as layout', () => {
  const text = 'if (stackedAt(scale)) {\nText(`} ${fake}`)\n/* } */\n} else {\nText("{")\n}';
  assert.ok(layoutLines(text).has(2));
  assert.ok(!layoutLines(text).has(5));
  assert.equal(classifyPage('doThing(1);', 'doThing(2);'), 'structural');
});

test('layout modules select only referenced layout screens; domain direct references select precise cases', () => {
  const r = select(change(`${main}presentation/TextScale.ts`, sources[`${main}presentation/TextScale.ts`],
    sources[`${main}presentation/TextScale.ts`].replace('return scale >= STACK_FONT_SCALE;', 'return scale > STACK_FONT_SCALE;')));
  assert.ok(r.deviceCases.length > 0);
  assert.ok(r.deviceCases.every(c => CASES.find(item => item.id === c.id).check === 'layout'));
  const domain = select(change(`${main}domain/LocalDate.ts`, 'export function addDays() { return old; }', 'export function addDays() { return next; }'));
  assert.deepEqual(ids(domain), ['EditUi#deleteUnrecordedOrArchivedTasks',
    'HistoryUi#monthStaysOpenAfterPickingADayAndFoldsOnSwipeUp', 'HistoryUi#recordDotsDistinguishAdjacentDaysInWeekAndMonth']);
  assert.equal(domain.compile.test, true);
});

test('resources select referencing screens only, fonts select all screenshots and zero cases', () => {
  const r = select(change('entry/src/main/resources/base/element/color.json',
    '{"color":[{"name":"ink","value":"#000000"}]}', '{"color":[{"name":"ink","value":"#111111"}]}'));
  assert.deepEqual(ids(r), []);
  assert.ok(r.screenshots.length > 0);
  const font = select(change('entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf', '', ''));
  assert.deepEqual(ids(font), []);
  assert.deepEqual(font.screenshots, Object.keys(SCREENS).sort());
  assert.ok(font.nodeTests.includes('tests/font-coverage.test.mjs'));
});

test('images and raw files select only screens that reference them; launcher and splash icons select nothing', () => {
  for (const path of ['AppScope/resources/base/media/app_icon_foreground.png', 'AppScope/resources/base/media/app_layered_icon.json',
    'entry/src/main/resources/base/media/start_icon.png']) {
    const r = select(change(path, '', ''));
    assert.deepEqual([ids(r), r.screenshots], [[], []], path);
  }
  const today = page('today/TodayPage');
  const referenced = selectAffected([change('entry/src/main/resources/base/media/seal.png', '', '')],
    { ...sources, [today]: `${sources[today]}\nconst seal = $r('app.media.seal');\n` });
  assert.deepEqual(referenced.screenshots, ['today']);
  assert.deepEqual(select(change('entry/src/main/resources/rawfile/fonts/OFL.txt', 'a', 'b')).screenshots, ['about']);
  const profile = select(change('AppScope/resources/base/profile/configuration.json', '{"a":1}', '{"a":2}'));
  assert.deepEqual(profile.screenshots, Object.keys(SCREENS).sort());
});

test('drawing attributes and drawing primitives are style; handlers on them stay structural', () => {
  const path = page('today/LotusMark');
  const text = [
    '@ComponentV2', 'export struct LotusMark {', '  build() {', '    Shape() {',
    '      ForEach(PETALS, (petal: string, index: number): void => {',
    '        Path()', '          .commands(petal)',
    "          .fill(index === 2 ? $r('app.color.ink') : $r('app.color.sage'))",
    '          .fillOpacity(this.full ? 0.5 : 1)', '          .strokeLineJoin(LineJoinStyle.Round)',
    '      }, (petal: string, index: number): string => `${index}`)', '    }', '  }', '}', ''].join('\n');
  const kindOf = next => { assert.notEqual(next, text); return select(change(path, text, next)); };
  for (const next of [
    text.replace("$r('app.color.sage')", "$r('app.color.gold_fill')"),
    text.replace('? 0.5 : 1', '? 0.6 : 1'),
    text.replace('          .strokeLineJoin(LineJoinStyle.Round)\n', ''),
    text.replace(/(\n\s*)Path\(\)/, "$1Circle()$1  .fill(Color.Transparent)$1Path()"),
  ]) {
    const r = kindOf(next);
    assert.deepEqual([r.files[0].kind, ids(r)], ['style', []]);
    assert.ok(r.screenshots.includes('today'));
  }
  const handler = kindOf(text.replace(/(\n\s*)Path\(\)/, '$1Path()$1  .onClick((): void => {})'));
  assert.equal(handler.files[0].kind, 'structural');
});

test('a shared path-data string constant is a style value; a text constant is not', () => {
  const lines = (before, after) => symbolKinds(before, after);
  assert.deepEqual(lines("export const ICON_A: string = 'M5 12 L19 12';\n", "export const ICON_A: string = 'M6 12 L19 12';\n"), { ICON_A: 'style' });
  assert.deepEqual(lines('', "export const ICON_B: string = 'M5 12 A7 7 0 0 1 19 12 Z';\n"), { ICON_B: 'style' });
  assert.deepEqual(lines("export const LABEL: string = '保存';\n", "export const LABEL: string = '存好';\n"), { LABEL: 'structural' });
  const icon = page('Icon');
  const r = select(change(icon, sources[icon], sources[icon].replace("ICON_PLUS: string = 'M12 5", "ICON_PLUS: string = 'M12 4")));
  assert.deepEqual(ids(r), []);
  assert.ok(r.screenshots.length > 0);
});

const todayFunctional = () => CASES.filter(c => c.check !== 'shot' && c.screens.includes('today')).map(c => c.id).sort();
const rowPage = (...body) => ['@ComponentV2', 'export struct TaskRow {', '  @Param rowId: string = \'\';',
  '  aboutToAppear(): void {', '    this.ready = true;', '  }', '  build() {', '    Column() {', ...body.map(line => `      ${line}`),
  '    }', '  }', '}', ''].join('\n');

test('a text-only edit selects only the cases that use the old or new words', () => {
  const path = page('today/TaskRow');
  const kindOf = (before, after) => select(change(path, rowPage(before), rowPage(after)));
  const unused = kindOf("Text('仅截图的说明').fontSize(FS_NOTE)", "Text('仅截图的提示').fontSize(FS_NOTE)");
  assert.deepEqual([unused.files[0].kind, ids(unused), unused.screenshots], ['text', [], ['today']]);
  const label = kindOf(".accessibilityText('仅截图的说明')", ".accessibilityText('仅截图的提示')");
  assert.deepEqual([label.files[0].kind, ids(label)], ['text', []]);
  // 测试只在注释里提到“收起”，注释不算引用。
  assert.deepEqual(ids(kindOf("Text('展开说明')", "Text('收起')")), []);
  const used = kindOf("Text('移出今日')", "Text('归档')");
  assert.equal(used.files[0].kind, 'text');
  assert.ok(ids(used).length > 0 && ids(used).length < todayFunctional().length, ids(used).join());
  assert.ok(ids(used).some(id => id.startsWith('EditUi#')));
  // 只在辅助函数默认参数里出现的文字，沿调用链选到调用它的用例。
  const helper = kindOf("Text('别的经')", "Text('界面测试经')");
  assert.ok(ids(helper).some(id => id.startsWith('TodayUi#')));
  assert.ok(!ids(helper).includes('SettingsUi#darkModeIsLockedWhileFollowingSystem'));
  for (const [before, after] of [
    ["Text(`共 ${n} 声`)", "Text(`合计 ${n} 声`)"],
    ["Text('甲').id('today-x')", "Text('甲').id('today-y')"],
  ]) assert.equal(kindOf(before, after).files[0].kind, 'structural', after);
});

test('an icon swap is a style change', () => {
  const r = select(change(page('today/TaskRow'), rowPage('Icon({ path: ICON_PLUS })'), rowPage('Icon({ path: ICON_CHECK })')));
  assert.deepEqual([r.files[0].kind, ids(r), r.screenshots], ['style', [], ['today']]);
});

test('animation timing stays style while it does not outlast the tests\' fixed waits', () => {
  const path = page('today/TaskRow');
  const anim = args => `this.getUIContext().animateTo({ ${args} }, (): void => { this.open = true; })`;
  const kindOf = after => select(change(path, rowPage(anim('duration: 250, curve: Curve.EaseOut')), rowPage(anim(after)))).files[0].kind;
  assert.equal(kindOf('duration: 200, curve: Curve.EaseOut'), 'style');
  assert.equal(kindOf('duration: 300, curve: Curve.EaseOut'), 'style');
  assert.equal(kindOf('duration: 250, curve: Curve.Linear'), 'style');
  assert.equal(kindOf('duration: 250, delay: 0, curve: Curve.EaseOut'), 'structural');
  assert.equal(kindOf('duration: 600, curve: Curve.EaseOut'), 'structural');
  assert.equal(kindOf('duration: 250, curve: curves.springMotion()'), 'structural');
  const shared = (before, after) => symbolKinds(`export const EXPAND_MS: number = ${before};\n`, `export const EXPAND_MS: number = ${after};\n`).EXPAND_MS;
  assert.deepEqual([shared(250, 200), shared(250, 300), shared(250, 600)], ['style', 'style', 'structural']);
  assert.equal(symbolKinds('export const ROW_GAP: number = 250;\n', 'export const ROW_GAP: number = 600;\n').ROW_GAP, 'style');
});

test('structural edits narrow to cases that reference the edited builder, or fall back to the whole screen', () => {
  // TodayPage passes TaskRow a literal-prefixed rowId (`today-row-${…}`), so `${this.rowId}` ids resolve.
  const path = page('today/TaskRow');
  const page2 = (a, b, setup = 'this.ready = true;') => ['@ComponentV2', 'export struct TaskRow {',
    '  aboutToAppear(): void {', `    ${setup}`, '  }',
    '  @Builder', '  head(): void {', '    Row() {', ...a.map(l => `      ${l}`), '    }', '  }',
    '  @Builder', '  foot(): void {', '    Row() {', ...b.map(l => `      ${l}`), '    }', '  }',
    '  build() {', '    Column() {', '      this.head()', '      this.foot()', '    }', '  }', '}', ''].join('\n');
  const head = ["Button() { Icon({ path: ICON_SETTINGS }) }.id('today-settings')"];
  const foot = ["Row() {}.id('zz-unseen')"];
  const run = (next, before = page2(head, foot)) => select(change(path, before, next));
  // A narrowed structural edit still runs the large-text layout cases through the screen.
  const layoutCases = CASES.filter(c => c.check === 'layout' && c.screens.includes('today')).map(c => c.id).sort();
  const plain = run(page2(head, [...foot, 'Divider()'])); // touches no logic: screenshots only (2026-11-22)
  assert.deepEqual([plain.files[0].kind, ids(plain), plain.screenshots], ['style', [], ['today']]);
  const quiet = run(page2(head, [...foot, 'Row() {}.onClick((): void => {})']));
  assert.deepEqual([quiet.files[0].kind, ids(quiet), quiet.screenshots], ['structural', layoutCases, ['today']]);
  // Shown data (Text(this.…)) is found by tests through variables, so those cases are kept.
  const shown = run(page2(head, [...foot, 'Text(this.name)']));
  assert.ok(ids(shown).includes('EditUi#editRenamesAndChangesGoalFromTomorrow'), ids(shown).join());
  const touched = run(page2([...head, 'Row() {}.onClick((): void => {})'], foot));
  assert.ok(ids(touched).length > 0 && ids(touched).length < todayFunctional().length, ids(touched).join());
  assert.ok(ids(touched).includes('SettingsUi#settingsIsOnlyReachedFromTodayTab'));
  assert.deepEqual(ids(run(page2(head, foot, 'this.ready = false;'))), todayFunctional());
  assert.deepEqual(ids(run(page2(head, [...foot, 'Scroll() {}']))), todayFunctional());
  const unresolved = page2(head, ['Row() {}.id(this.zzUnknown)']);
  assert.deepEqual(ids(run(page2(head, ['Row() {}.id(this.zzUnknown)', 'Row() {}.onClick((): void => {})']), unresolved)), todayFunctional());
  // Wrapping a child component reaches every id inside it, and template prefixes passed to it count as ids.
  const host = page2(head, ['TaskRow({ rowId: `today-row-${index}` })']);
  const plainWrap = run(page2(head, ['Column() {', '  TaskRow({ rowId: `today-row-${index}` })', '}']), host);
  assert.ok(ids(plainWrap).every(id => CASES.find(c => c.id === id).check === 'layout'), ids(plainWrap).join());
  const wrapped = run(page2(head, ['Column() {', '  TaskRow({ rowId: `today-row-${index}` })', '}.onClick((): void => {})']), host);
  assert.ok(ids(wrapped).includes('EditUi#editRenamesAndChangesGoalFromTomorrow'), ids(wrapped).join());
  // A param id is resolved against callers of the struct that owns it, not the first struct in the file.
  const twoStructs = body => ['@ComponentV2', 'export struct TaskRow {', '  build() {', '    Row() {}', '  }', '}',
    '@ComponentV2', 'struct ZzInner {', '  @Param rowId: string = \'\';', '  build() {', '    Column() {',
    ...body.map(l => `      ${l}`), '    }', '  }', '}', ''].join('\n');
  const inner = run(twoStructs(['Row() {}.id(this.rowId)', 'Row() {}.onClick((): void => {})']), twoStructs(['Row() {}.id(this.rowId)']));
  assert.deepEqual(ids(inner), todayFunctional());
  const resolved = page2(head, ['Row() {}.id(`${this.rowId}-name`)']);
  const viaParam = run(page2(head, ['Row() {}.id(`${this.rowId}-name`)', 'Row() {}.onClick((): void => {})']), resolved);
  assert.ok(ids(viaParam).length < todayFunctional().length, ids(viaParam).join());
});

test('presentation edits screenshot the screens that import them and run cases that use the changed words', () => {
  const edit = (path, from, to) => {
    const text = sources[path];
    assert.ok(text.includes(from), from);
    return select(change(path, text, text.replace(from, to)));
  };
  const lotus = edit(`${main}presentation/Lotus.ts`, 'export const LOTUS_STROKE: number = ', 'export const LOTUS_STROKE: number = 1 + ');
  assert.ok(lotus.screenshots.includes('today'), lotus.screenshots.join());
  const label = edit(`${main}presentation/TodayView.ts`, "textPart('已记录 ', false)", "textPart('今日已记 ', false)");
  assert.ok(label.screenshots.includes('today'));
  assert.deepEqual(ids(label), []);
  // A word the device tests look up selects only those cases, and only through screens that show it.
  const note = edit(`${main}presentation/StatsSections.ts`, "'未设长期目标'", "'未设长期'");
  // The changed line also shows `长期目标 ${…}`, which StatsUi checks after setting a new goal.
  assert.ok(ids(note).includes('EditUi#archiveShowsInStatsAndUnarchiveRestoresToday') && ids(note).length <= 3, ids(note).join());
  assert.ok(!ids(note).some(id => id.startsWith('TodayUi#')), ids(note).join());
});

test('a shared constant reached through another shared file follows that file to its pages', () => {
  const theme = page('Theme');
  const text = sources[theme];
  const run = value => select(change(theme, text, text.replace('EXPAND_MS: number = 250', `EXPAND_MS: number = ${value}`)));
  const shorter = run(200);
  assert.ok(shorter.screenshots.includes('history'), shorter.screenshots.join());
  assert.deepEqual(ids(shorter), []);
  const longer = run(600);
  assert.ok(ids(longer).some(id => id.startsWith('HistoryUi#')), ids(longer).join());
});

test('node graph follows dynamic imports, extensionless TS and deleted imports', () => {
  const path = `${main}domain/Stats.ts`;
  const fixtureSources = { ...sources,
    'tests/graph.test.mjs': "import('./support/graph.mjs');",
    'tests/support/graph.mjs': "import '../../entry/src/main/ets/domain/Stats.ts';",
  };
  const r = selectAffected([change(path, 'export const x = 1', 'export const x = 2')], fixtureSources);
  assert.ok(r.nodeTests.includes('tests/graph.test.mjs'));
  assert.deepEqual(importsOf(`${main}application/StatsService.ts`, "import { x } from '../domain/Stats';", sources), [path]);
  assert.deepEqual(changedSymbols('@ObservedV2\nexport class Demo {\n x = 1;\n}', '@ObservedV3\nexport class Demo {\n x = 1;\n}'), ['Demo']);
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
  assert.match(check, /\$nodeTests\.Count -gt 0/);
});

test('all selected service entries cover the repository modules actually exercised', () => {
  const task = CASES.find(c => c.id === 'ServicesOnArkData#taskWithNewScriptureIsAtomicAndLocksTheScripture');
  assert.ok(task.services.includes(`${main}application/DailyRecordRepository.ts`));
  const concurrent = CASES.find(c => c.id === 'ServicesOnArkData#callsMadeTogetherAllSucceedThroughTheQueue');
  assert.ok(concurrent.services.includes(`${main}application/FreeChapterRepository.ts`));
  assert.ok(!concurrent.services.includes(`${main}application/SequenceService.ts`), 'the COUNT-only case does not traverse sequential branches');
});

test('brand originals only reach the lotus seam check; generated Lotus and font manifest have consumers', () => {
  const brand = select(change('品牌/gen_logo.py', 'old', 'new'));
  assert.deepEqual(brand.nodeTests, ['tests/presentation-lotus.test.mjs']);
  assert.deepEqual(ids(brand), []);
  assert.deepEqual(select(change('品牌/念迹-logo.svg', 'old', 'new')).nodeTests, []);
  const lotus = select(change(`${main}presentation/Lotus.ts`, 'old', 'new'));
  assert.ok(lotus.nodeTests.includes('tests/presentation-lotus.test.mjs'));
  const font = select(change('品牌/字体子集.txt', 'old', 'new'));
  assert.ok(font.nodeTests.includes('tests/font-coverage.test.mjs'));
});

test('JSON crosses PowerShell code pages losslessly and files preserve encoding/size', () => {
  const r = select(change('品牌/字体子集.txt', 'old', 'new'));
  const json = jsonSummary(r);
  assert.doesNotMatch(json, /[^\x00-\x7f]/);
  assert.equal(JSON.parse(json).files[0].path, '品牌/字体子集.txt');
  for (const path of ['scripts/affected.mjs', 'scripts/impact-map.mjs', 'scripts/impact-source.mjs', 'scripts/impact-select.mjs', 'scripts/impact-git.mjs', 'scripts/check.ps1', 'scripts/device-test.ps1', 'tests/affected.test.mjs']) {
    const bytes = readFileSync(path);
    assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], path);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    assert.ok(text.split('\n').length < 800, path);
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

test('D22 committed pages and shared symbols retain their exact kinds', () => {
  const expected = { 'today/TodayPage': 'layout', Index: 'layout', 'history/HistoryPage': 'layout',
    'history/HistoryRow': 'layout', 'stats/StatsDetailPage': 'layout', 'stats/StatsDetailParts': 'layout',
    'today/TaskRow': 'layout', 'stats/StatsPage': 'structural', 'settings/FontPage': 'structural' };
  const actual = {};
  const history = path => [git(['show', `43b7f59:${path}`]), git(['show', `9538590:${path}`]),
    parseDiff(git(['diff', '-w', '-U0', '43b7f59', '9538590', '--', path]))];
  for (const name of Object.keys(expected)) actual[name] = classifyPage(...history(page(name)));
  assert.deepEqual(actual, expected);
  const symbols = symbolKinds(...history(page('form/FormParts')));
  assert.equal(symbols.SegmentSwitch, 'structural');
  assert.equal(symbols.LinkRow, 'layout');
});

test('layout attributes, scale-aware styles and container options are classified mechanically', () => {
  for (const attr of ['maxFontScale', 'minFontScale', 'heightAdaptivePolicy']) {
    assert.equal(classifyPage(`Text(x).${attr}(1)`, `Text(x).${attr}(2)`), 'layout', attr);
  }
  for (const attr of ['labelStyle', 'barHeight', 'textOverflow', 'borderColor', 'borderWidth', 'foregroundColor', 'aspectRatio', 'align', 'alignSelf', 'stateEffect']) {
    assert.equal(classifyPage(`Text(x).${attr}(a)`, `Text(x).${attr}(b)`), 'style', attr);
  }
  assert.equal(classifyPage('Text(x)', 'Text(x)\nBlank()'), 'style');
  assert.equal(classifyPage('.width(72)', '.width(stackedAt(scale) ? 96 : 72)'), 'layout');
  assert.equal(classifyPage('.height(50)', '.height(tabBarHeight(50, 12, this.textScale.fontScale))'), 'layout');
  assert.equal(classifyPage('Row({ space: 12 }) {\nText(x)\n}', 'Flex({ direction: stackedAt(scale) ? FlexDirection.Column : FlexDirection.Row,\n alignItems: ItemAlign.Start,\n space: { main: LengthMetrics.vp(12) } }) {\nText(x)\n}'), 'layout');
  assert.equal(classifyPage('Row({ space: 12 }) {\nText(x)\n}', 'Column({ space: 5 }) {\nText(x)\n}'), 'style');
  assert.equal(classifyPage('Row() {\nText(x)\n}', 'Column({ onClick: callback }) {\nText(x)\n}'), 'structural');
  assert.equal(classifyPage('Text(x)', 'Row() {\nText(x)\n}.accessibilityGroup(true)'), 'structural');
  assert.equal(classifyPage('Text(x)', 'Span(x)'), 'structural');
  assert.equal(classifyPage('Row() {', 'Text() {'), 'structural');
  assert.equal(classifyPage('}.alignItems(a)', '}.id(`item-${index}`).alignItems(a)'), 'neutral');
  assert.equal(classifyPage('build() {\nText(x)\n}', 'build() {\n// explanation\nText(x)\n}'), 'neutral');
});

test('negative predicate bodies and positive else bodies remain default-path', () => {
  const negative = 'if (!stackedAt(scale)) {\nText(x)\n}';
  assert.ok(layoutLines(negative).has(1));
  assert.ok(!layoutLines(negative).has(2));
  assert.equal(classifyPage(negative, negative.replace('Text(x)', 'Span(x)')), 'structural');
  const positive = 'if (stackedAt(scale) && ready) {\nText(x)\n} else {\nText(y)\n}';
  assert.equal(classifyPage(positive, positive.replace('Text(x)', 'Text(z)')), 'layout');
  assert.equal(classifyPage(positive, positive.replace('Text(x)', 'Span(x)')), 'structural');
  assert.equal(classifyPage(positive, positive.replace('Text(x)', 'Text(x).accessibilityGroup(true)')), 'structural');
  assert.equal(classifyPage(positive, positive.replace('Text(y)', 'Span(y)')), 'structural');
});

test('hook config has a dedicated selection and reason lines collapse by file', async () => {
  const r = select(change('.claude/settings.json', '{}', '{"hooks":{}}'));
  assert.equal(r.files[0].category, 'hook-config');
  assert.deepEqual(r.nodeTests, ['tests/agent-guard.test.mjs']);
  const { collapseReasons } = await import('../scripts/affected.mjs');
  assert.deepEqual(collapseReasons(['a.ets:3', 'a.ets:1', 'a.ets:2', 'a.ets:9', 'b.ets:7', 'a.ets:3']), ['a.ets: 1-3, 9', 'b.ets: 7']);
  assert.deepEqual(collapseReasons(['存储底座: a.ts', 'a.ts:2']), ['a.ts: 2, 存储底座']);
});

test('commit hook runs all host checks before selective compiles and then reminds about devices', () => {
  const check = readFileSync('scripts/check.ps1', 'utf8');
  const hook = readFileSync('.githooks/pre-commit', 'utf8');
  assert.match(hook, /check\.ps1 -Commit/);
  assert.doesNotMatch(hook, /check\.ps1 -Quick/);
  assert.match(check, /\[switch\]\$Commit/);
  assert.match(check, /if \(\$Commit\) \{ \$Base = 'HEAD' \}/);
  assert.ok(check.indexOf('& $node $tsc --noEmit') < check.indexOf("-Task 'default@PackageHap'"));
  assert.ok(check.indexOf("-Task 'ohosTest@PackageHap'") < check.indexOf('==> Device command:'));
  assert.match(check, /if \(\$Commit\)\s*\{\s*& \$runHost\s*& \$runCompile\s*\}/);
  assert.match(check, /\$compileMain = if \(\$Affected -or \$Commit\) \{ \$plan.compile.main \} else \{ -not \$Quick \}/);
});

test('layout exports are derived from the registered module and do not turn ordinary style edits into layout', () => {
  const custom = { ...sources, [`${main}presentation/TextScale.ts`]: 'export const SCALED_WIDTH: number = 96;' };
  const r = selectAffected([change(page('today/TaskRow'), 'Text(x).width(72)', 'Text(x).width(SCALED_WIDTH)')], custom);
  assert.equal(r.files[0].kind, 'layout');
  assert.ok(r.deviceCases.every(c => CASES.find(item => item.id === c.id).check === 'layout'));
  assert.equal(classifyPage('Text(x).maxFontScale(1).fontSize(18)', 'Text(x).maxFontScale(1).fontSize(17)'), 'style');
  assert.equal(classifyPage('Row() {\nText(x)\n}', 'Column() {\nSpan(x)\n}'), 'structural');
  assert.equal(classifyPage("Text(x).id('old')", "Text(x).id('new')"), 'structural');
});
