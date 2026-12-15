// Pure selection policy: repository texts are inputs, never read from disk here.
import { RULES, NODE_TEXT_SCANS } from './impact-map.mjs';
import { changedLines, importsOf, matchesGlob, mask } from './impact-source.mjs';

export function categoryOf(path) {
  return RULES.find(rule => new RegExp(rule.pattern).test(path))?.category;
}

export function countCases(list, cases) {
  const ids = new Set();
  for (const entry of (list === 'all' ? [...new Set(cases.map(c => c.id.split('#')[0]))] : list.split(','))) {
    const name = entry.trim();
    const found = cases.filter(c => name.includes('#') ? c.id === name : c.id.startsWith(`${name}#`));
    if (!found.length) throw new Error(`Unknown device case or suite: ${name}`);
    for (const c of found) ids.add(c.id);
  }
  return ids.size;
}

/** One invocation per suite; screenshot seeding always runs after functional suites. */
export function runGroups(list, cases) {
  countCases(list, cases);
  const entries = list === 'all' ? cases.map(c => c.id.split('#')[0]) : list.split(',').map(entry => entry.trim());
  const groups = new Map();
  for (const entry of new Set(entries)) {
    const suite = entry.split('#')[0];
    if (!groups.has(suite)) groups.set(suite, []);
    groups.get(suite).push(entry);
  }
  return [...groups.keys()].sort((a, b) =>
    a === 'ShotsUi' ? 1 : b === 'ShotsUi' ? -1 : a < b ? -1 : 1
  ).map(suite => groups.get(suite).includes(suite) ? suite : groups.get(suite).join(','));
}

function closure(path, sources, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const dependency of importsOf(path, sources[path] ?? '', sources)) closure(dependency, sources, seen);
  return seen;
}

/** Only complete import/call lines qualify; any other executable change retains foundation coverage. */
function registrationModules(oldText, newText, diff) {
  const suiteImport = /^import\s+([$A-Z_a-z][\w$]*)\s+from\s+(['"])(\.\.\/test\/[\w.-]+\.test(?:\.ets)?)\2\s*;?$/;
  const registration = /^([$A-Z_a-z][\w$]*)\s*\(\s*this\s*\.\s*context\s*\)\s*;?$/;
  const versions = [oldText, newText].map(text => {
    const lines = mask(text, false).split('\n').map(line => line.trim());
    const imports = new Map(), calls = new Set();
    for (const line of lines) {
      const imported = suiteImport.exec(line), called = registration.exec(line);
      if (imported) imports.set(imported[1], imported[3]);
      if (called) calls.add(called[1]);
    }
    return { lines, imports, calls };
  });
  const importedNames = new Set(versions.flatMap(v => [...v.imports.keys()]));
  const changed = new Set();
  for (const [version, lines] of [[versions[0], diff.removed], [versions[1], diff.added]]) {
    for (const number of lines) {
      const line = version.lines[number - 1];
      if (!line) continue;
      const imported = suiteImport.exec(line), called = registration.exec(line);
      if (imported) changed.add(imported[1]);
      else if (called && importedNames.has(called[1])) changed.add(called[1]);
      else return null;
    }
  }
  // Rebinding an unchanged registration also changes its suite; unused imports select nothing.
  return [...new Set([...changed].filter(name => versions.some(v => v.calls.has(name)))
    .flatMap(name => versions.flatMap(v => v.imports.has(name) ? [v.imports.get(name)] : [])))];
}

export function selectAffected(changes, sourceTexts) {
  const sources = { ...sourceTexts };
  const oldSources = { ...sourceTexts };
  for (const c of changes) { sources[c.path] = c.newText; oldSources[c.path] = c.oldText; }
  const nodeTests = Object.keys(sources).filter(p => /^tests\/[^/]+\.test\.mjs$/.test(p)).sort();
  const ohosTestFiles = [...new Set([...Object.keys(sources), ...Object.keys(oldSources)])]
    .filter(p => p.startsWith('entry/src/ohosTest/'));
  const result = { files: [], nodeTests: [], tsc: false, compile: { main: false, test: false }, full: false, docsOnly: false };
  const nodes = new Set();
  for (const change of changes) {
    const { path, oldText, newText = '' } = change;
    let category = categoryOf(path);
    if (!category) throw new Error(`未登记路径 ${path}；请在 scripts/impact-map.mjs 登记规则。`);
    if (category === 'device-registration') {
      const diff = change.diff ?? changedLines(oldText, newText);
      if (registrationModules(oldText, newText, diff) === null) category = 'full';
    }
    result.files.push({ path, category });
    if (category === 'ignore') continue;
    if (path.startsWith('entry/src/main/') || path.startsWith('AppScope/') || /^(?:build-profile.*\.json5|oh-package.*\.json5|hvigorfile\.ts|hvigor\/)/.test(path) || path === 'entry/build-profile.json5' || path === 'entry/oh-package.json5' || path === 'entry/hvigorfile.ts') result.compile.main = true;
    if (path.startsWith('entry/src/ohosTest/')) result.compile.test = true;
    if (/^entry\/src\/main\/ets\/(?:domain|application|presentation)\/.*\.ts$/.test(path)) result.tsc = true;
    if (category === 'docs') {
      nodes.add('tests/docs-maintenance.test.mjs');
      for (const test of nodeTests) {
        if ((NODE_TEXT_SCANS[test] ?? []).some(pattern => matchesGlob(path, pattern))) nodes.add(test);
      }
      continue;
    }
    if (category === 'hook-config') { nodes.add('tests/agent-guard.test.mjs'); continue; }
    for (const test of nodeTests) {
      if (closure(test, sources).has(path) || closure(test, oldSources).has(path) || (NODE_TEXT_SCANS[test] ?? []).some(pattern => matchesGlob(path, pattern))) nodes.add(test);
      // Fixtures can be consumed via URL/readFile rather than module import.
      if (path.startsWith('tests/fixtures/') && sources[test].includes(path.split('/').at(-1))) nodes.add(test);
    }
    if (category === 'full') {
      result.full ||= path;
      for (const test of nodeTests) nodes.add(test);
      result.tsc = true;
      result.compile = { main: true, test: true };
    }
    if (path.startsWith('entry/src/main/') && ohosTestFiles.some(testFile =>
      closure(testFile, sources).has(path) ||
      closure(testFile, oldSources).has(path))) {
      result.compile.test = true;
    }
    if (category === 'resource' && path.includes('/rawfile/fonts/')) nodes.add('tests/font-coverage.test.mjs');
    if (category === 'node-test') {
      if (/^tests\/[^/]+\.test\.mjs$/.test(path) && newText) nodes.add(path);
      if (path === 'tests/register-ets.mjs') for (const test of nodeTests) nodes.add(test);
    }
    if (category === 'script' || category === 'config') {
      nodes.add('tests/affected.test.mjs');
      if (path === 'scripts/check.ps1' || path.startsWith('.githooks/')) {
        for (const test of nodeTests) nodes.add(test);
        result.tsc = true; result.compile = { main: true, test: true };
      }
      if (path === 'scripts/hvigor.ps1') result.compile = { main: true, test: true };
    }
  }
  result.docsOnly = changes.some(c => categoryOf(c.path) === 'docs') && changes.every(c => ['docs', 'ignore'].includes(categoryOf(c.path)));
  if (result.docsOnly) nodes.add('tests/docs-maintenance.test.mjs');
  result.nodeTests = [...nodes].filter(p => Object.hasOwn(sources, p) && !changes.some(c => c.path === p && !c.newText)).sort();
  return result;
}
