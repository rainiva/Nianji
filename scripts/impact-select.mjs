// Pure selection policy: repository texts are inputs, never read from disk here.
import { CASES, SCREENS, SHOT_CASES, RULES, INFRA, LAYOUT_MODULES, NODE_TEXT_SCANS, NEAR_FULL_RATIO } from './impact-map.mjs';
import { changedLines, changedSymbols, classifyPage, importsOf, matchesGlob, parseCases, word, mask, modifierKinds, symbolKinds, maxKind, lineKinds, textWords, wordsOf, linesOf, declarations, paintOnlyParams } from './impact-source.mjs';
import { casesReferencing, globalLookupTypes, structuralScope } from './impact-scope.mjs';

export function categoryOf(path) {
  return RULES.find(rule => new RegExp(rule.pattern).test(path))?.category;
}
export const screensOf = path => Object.entries(SCREENS).filter(([, paths]) => paths.includes(path)).map(([id]) => id);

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

export function deviceEntries(ids, cases = CASES) {
  const selected = new Set(ids), entries = [];
  for (const suite of [...new Set([...selected].map(id => id.split('#')[0]))].sort()) {
    const all = cases.filter(c => c.id.startsWith(`${suite}#`)).map(c => c.id);
    entries.push(...(all.every(id => selected.has(id)) ? [suite] : all.filter(id => selected.has(id)).sort()));
  }
  return entries;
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

/** Reference positions exclude imports and comments; helper/hook references lift to whole suite. */
function references(text, names) {
  const clean = mask(text, false).replace(/^[ \t]*import\b[\s\S]*?;/gm, m => m.replace(/[^\r\n]/g, ' '));
  const cases = parseCases(text), selected = new Set();
  // A member access (ON.type) is not a use of an imported `type`.
  for (const name of names) for (const m of clean.matchAll(new RegExp(`(?<![.\\w$])${name}\\b`, 'g'))) {
    const line = clean.slice(0, m.index).split('\n').length;
    const c = cases.find(c => c.start <= line && line <= c.end);
    if (!c) return cases.map(c => c.id);
    selected.add(c.id);
  }
  return [...selected];
}

/** Import statements with their line spans and local name → module#export bindings; null for a form not parsed here. */
function importBindings(text) {
  const clean = mask(text, false), spans = [], bindings = new Map();
  for (const m of clean.matchAll(/^[ \t]*import\b[\s\S]*?;/gm)) {
    spans.push([lineOf(clean, m.index), lineOf(clean, m.index + m[0].length - 1)]);
    const named = /^\s*import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2\s*;$/.exec(m[0]);
    const single = /^\s*import\s+([$\w]+)\s+from\s*(['"])([^'"]+)\2\s*;$/.exec(m[0]);
    if (single) bindings.set(single[1], `${single[3]}#default`);
    else if (named) for (const part of named[1].split(',').map(s => s.trim().replace(/^type\s+/, '')).filter(Boolean)) {
      const [name, local = name] = part.split(/\s+as\s+/).map(s => s.trim());
      bindings.set(local, `${named[3]}#${name}`);
    } else return null;
  }
  return { spans, bindings };
}
const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;

/** Keep one reason per file, with sorted inclusive ranges instead of one entry per changed line. */
export function collapseReasons(reasons) {
  const files = new Map();
  for (const reason of reasons) {
    const foundation = reason.startsWith('存储底座: ');
    const source = foundation ? reason.slice('存储底座: '.length) : reason;
    const match = /^(.*?\.(?:ets|ts|mjs|ps1|json5?|md))(?::(\d+)(?:-(\d+))?|(.*))$/.exec(source);
    const file = match?.[1] ?? source;
    if (!files.has(file)) files.set(file, { lines: new Set(), details: new Set() });
    const group = files.get(file);
    if (foundation) group.details.add('存储底座');
    if (match?.[2]) for (let n = Number(match[2]); n <= Number(match[3] ?? match[2]); n++) group.lines.add(n);
    else if (match?.[4]?.trim()) group.details.add(match[4].trim());
  }
  return [...files].sort(([a], [b]) => a.localeCompare(b)).map(([file, group]) => {
    const ranges = [];
    for (const line of [...group.lines].sort((a, b) => a - b)) {
      if (ranges.length && line === ranges.at(-1)[1] + 1) ranges.at(-1)[1] = line;
      else ranges.push([line, line]);
    }
    const details = [...ranges.map(([a, b]) => a === b ? `${a}` : `${a}-${b}`), ...[...group.details].sort()];
    return file + (details.length ? `: ${details.join(', ')}` : '');
  });
}

export function selectAffected(changes, sourceTexts) {
  const sources = { ...sourceTexts };
  const oldSources = { ...sourceTexts };
  for (const c of changes) { sources[c.path] = c.newText; oldSources[c.path] = c.oldText; }
  const layoutNames = [...new Set(LAYOUT_MODULES.flatMap(path => [sources[path], oldSources[path]].flatMap(text =>
    [...(text ?? '').matchAll(/^export\s+(?:const|let|function|class|struct|interface|type|enum)\s+(\w+)/gm)].map(m => m[1]))))];
  // Line classification context: modifier kinds across all page files (either version; any structural wins) and the
  // component types tests find screen-wide.
  const modifiersOf = texts => {
    const kinds = new Map();
    // Two passes resolve subclasses whose base modifier lives in another file.
    for (let pass = 0; pass < 2; pass++) for (const [path, text] of Object.entries(texts)) {
      if (path.startsWith('entry/src/main/ets/pages/') && text) for (const [name, kind] of modifierKinds(text, kinds).kinds) kinds.set(name, kind);
    }
    return kinds;
  };
  const [modifiersBefore, modifiersAfter] = [modifiersOf(oldSources), modifiersOf(sources)];
  const modifiers = new Map([...modifiersBefore, ...modifiersAfter]);
  for (const [name, kind] of modifiersBefore) if (kind === 'structural') modifiers.set(name, kind);
  // A changed component file is classified on its own; call sites only need the params it paints with now.
  const paintParams = paintOnlyParams(Object.entries(sources).filter(([p]) => p.endsWith('.ets')).map(([, t]) => t), layoutNames);
  const context = { layout: layoutNames, modifiers, lookupTypes: [...globalLookupTypes(sources)], paintParams };
  const nodeTests = Object.keys(sources).filter(p => /^tests\/[^/]+\.test\.mjs$/.test(p)).sort();
  const suites = Object.keys(sources).filter(p => /^entry\/src\/ohosTest\/ets\/test\/[^/]+\.test\.ets$/.test(p));
  const result = { files: [], nodeTests: [], tsc: false, compile: { main: false, test: false }, deviceCases: [], shotCases: [], full: false, screenshots: [], docsOnly: false, nearFull: false };
  const nodes = new Set(), shots = new Map(), devices = new Map(), shotCases = new Map();
  // Only screenshot impacts, direct suite edits and explicit registrations may opt into shot cases.
  const add = (id, reason, allowShot = false) => {
    const entry = CASES.find(c => c.id === id);
    if (!entry) throw new Error(`Unmapped device case ${id}; register it in scripts/impact-map.mjs`);
    if (entry.check === 'shot' && !allowShot) return;
    const target = entry.check === 'shot' ? shotCases : devices;
    if (!target.has(id)) target.set(id, new Set());
    target.get(id).add(reason);
  };
  const screenshot = (screen, reason) => {
    if (!shots.has(screen)) shots.set(screen, new Set());
    shots.get(screen).add(reason);
  };
  const entries = (list, reason) => {
    countCases(list.join(','), CASES);
    for (const c of CASES) if (list.some(item => item === c.id || c.id.startsWith(`${item}#`))) add(c.id, reason);
  };
  const screenImpact = (screens, kind, reason) => {
    if (kind === 'neutral') return;
    for (const screen of screens) screenshot(screen, reason);
    if (kind === 'style') return;
    for (const c of CASES) if ((kind !== 'layout' || c.check === 'layout') && c.screens.some(s => screens.includes(s))) add(c.id, reason);
  };
  const referenceImpact = (path, names, reason) => {
    for (const suite of suites) {
      // Old suite text finds cases that used the symbol; only cases that still exist can run.
      const current = new Set(parseCases(sources[suite] ?? '').map(c => c.id));
      for (const texts of [oldSources, sources]) {
        if (importsOf(suite, texts[suite] ?? '', texts).includes(path)) {
          for (const id of references(texts[suite] ?? '', names)) if (current.has(id)) add(id, reason);
        }
      }
    }
  };
  for (const change of changes) {
    const { path, oldText, newText = '' } = change;
    let category = categoryOf(path);
    if (!category) throw new Error(`未登记路径 ${path}；请在 scripts/impact-map.mjs 登记规则。`);
    if (category === 'page' && !screensOf(path).length) {
      // A deleted page cannot stay listed (listed paths must exist): it reaches the screens of the pages that imported it.
      const importers = newText === '' && oldText !== ''
        ? Object.keys(oldSources).filter(p => p !== path && importsOf(p, oldSources[p] ?? '', oldSources).includes(path)) : [];
      const screens = [...new Set(importers.flatMap(screensOf))];
      if (!screens.length) throw new Error(`请在 scripts/impact-map.mjs 的 SCREENS 登记 ${path}`);
      result.files.push({ path, category, kind: 'structural' });
      screenImpact(screens, 'structural', `${path} (deleted)`);
      continue;
    }
    let diff = change.diff ?? changedLines(oldText, newText);
    const registrations = category === 'device-registration' ? registrationModules(oldText, newText, diff) : null;
    if (category === 'device-registration' && registrations === null) category = 'full';
    if (category === 'device-suite' || category === 'device-helper') {
      // Mask the whole file first so interior lines of multi-line comments cannot select tests.
      const before = mask(oldText, false).split('\n'), after = mask(newText, false).split('\n');
      diff = { ...diff, removed: diff.removed.filter(n => before[n - 1]?.trim()),
        added: diff.added.filter(n => after[n - 1]?.trim()) };
    }
    let kind = ['page', 'shared-page'].includes(category) ? classifyPage(oldText, newText, diff, context) : null;
    result.files.push({ path, category, kind });
    if (category === 'ignore') continue;
    const reason = `${path}${kind ? ` (${kind})` : ''}`;
    if (path.startsWith('entry/src/main/') || path.startsWith('AppScope/') || /^(?:build-profile.*\.json5|oh-package.*\.json5|hvigorfile\.ts|hvigor\/)/.test(path) || path === 'entry/build-profile.json5' || path === 'entry/oh-package.json5' || path === 'entry/hvigorfile.ts') result.compile.main = true;
    if (path.startsWith('entry/src/ohosTest/')) result.compile.test = true;
    if (/^entry\/src\/main\/ets\/(?:domain|application|presentation)\/.*\.ts$/.test(path)) result.tsc = true;
    if (category === 'docs') { nodes.add('tests/docs-maintenance.test.mjs'); continue; }
    if (category === 'hook-config') { nodes.add('tests/agent-guard.test.mjs'); continue; }
    for (const test of nodeTests) {
      if (closure(test, sources).has(path) || closure(test, oldSources).has(path) || (NODE_TEXT_SCANS[test] ?? []).some(pattern => matchesGlob(path, pattern))) nodes.add(test);
      // Fixtures can be consumed via URL/readFile rather than module import.
      if (path.startsWith('tests/fixtures/') && sources[test].includes(path.split('/').at(-1))) nodes.add(test);
    }
    if (category === 'device-registration') {
      for (const spec of registrations) {
        let found = false;
        for (const texts of [oldSources, sources]) {
          const suitePath = importsOf(path, `import suite from '${spec}';`, texts)[0];
          if (!suitePath || !texts[suitePath]) continue;
          const cases = parseCases(texts[suitePath]);
          if (!cases.length) throw new Error(`Cannot resolve registered suite ${spec} in ${path}`);
          for (const c of cases) add(c.id, `${path} 注册套件 ${c.id.split('#')[0]}`, true);
          found = true;
        }
        if (!found) throw new Error(`Cannot resolve registered suite ${spec} in ${path}`);
      }
    }
    if (category === 'full') {
      result.full ||= path;
      for (const test of nodeTests) nodes.add(test);
      result.tsc = true;
      result.compile = { main: true, test: true };
      for (const c of CASES) add(c.id, `存储底座: ${path}`);
    }
    if (category === 'page') {
      // Words and the edited builder pick the cases that can reach them; otherwise every case through the screen.
      const screens = screensOf(path), words = textWords(oldText, newText, diff, context);
      const scope = ['structural', 'motion'].includes(kind) ? structuralScope(oldText, newText, lineKinds(oldText, newText, diff, false, context), sources) : { ids: [], words: [], dynamicText: false };
      // A narrowed structural edit can still move things: keep the large-text layout cases on the screen.
      screenImpact(screens, scope === null ? 'structural' : ['structural', 'motion'].includes(kind) ? 'layout' : kind === 'text' ? 'style' : kind, reason);
      // Only cases that pass through the screen can see it; a shared word elsewhere is not a reference.
      const through = new Set(CASES.filter(c => c.screens.some(s => screens.includes(s))).map(c => c.id));
      if (scope !== null) for (const id of casesReferencing({ ids: scope.ids, words: [...scope.words, ...words], variableText: scope.dynamicText }, sources)) if (through.has(id)) add(id, `${reason} 改到的文字或控件被测试引用`);
    }
    if (category === 'infra') {
      if (!INFRA[path]) throw new Error(`请在 scripts/impact-map.mjs 的 INFRA 登记 ${path}`);
      entries(INFRA[path], reason);
    }
    if (category === 'application') for (const c of CASES) if (c.services?.includes(path)) add(c.id, reason);
    if (category === 'presentation') {
      // Pages show presentation output: screenshot every screen whose page imports it, also through other modules.
      const pages = new Set(), seen = new Set([path]), queue = [path];
      while (queue.length) {
        const current = queue.shift();
        for (const texts of [oldSources, sources]) for (const [dependent, text] of Object.entries(texts)) {
          if (seen.has(dependent) || !/^entry\/src\/main\/ets\/(?:pages|presentation)\//.test(dependent) || !importsOf(dependent, text, texts).includes(current)) continue;
          seen.add(dependent);
          queue.push(dependent);
          if (dependent.startsWith('entry/src/main/ets/pages/')) pages.add(dependent);
        }
      }
      const screens = [...new Set([...pages].flatMap(screensOf))];
      for (const screen of screens) screenshot(screen, reason);
      // Changed words (plain and the fixed parts of templates) select the cases that look them up on those screens.
      // Template fixed parts are pieces of a composed sentence ('设为' in '将今日设为 700 声'): they match inside test strings.
      const collect = pick => [[oldText, diff.removed], [newText, diff.added]].flatMap(([text, lines]) => {
        const raw = linesOf(mask(text, false));
        return lines.flatMap(n => pick(raw[n - 1] ?? '')).map(w => w.trim()).filter(w => w.length >= 2);
      });
      const words = collect(line => wordsOf(line));
      const fragments = collect(line => [...line.matchAll(/`((?:\\.|[^`\\])*)`/g)].flatMap(m => m[1].split(/\$\{[^}]*\}/)))
        .filter(f => /[㐀-鿿]/.test(f));
      const through = new Set(CASES.filter(c => c.screens.some(s => screens.includes(s))).map(c => c.id));
      for (const id of casesReferencing({ words, fragments }, sources)) if (through.has(id)) add(id, `${reason} 改到的文字被测试引用`);
    }
    if (category === 'shared-page' || LAYOUT_MODULES.includes(path)) {
      const usedKinds = [], followed = new Set();
      // A shared component narrows like a page (2026-11-22): changed words, and ids and words inside the changed builder,
      // pick the cases on the screens that use it; only an edit that cannot be narrowed reaches every case there.
      const fileKind = category === 'shared-page' ? classifyPage(oldText, newText, diff, context) : null;
      const sharedWords = category === 'shared-page' ? textWords(oldText, newText, diff, context) : [];
      const sharedScope = category === 'shared-page'
        ? structuralScope(oldText, newText, lineKinds(oldText, newText, diff, false, context), sources) : null;
      // A shared file that uses the symbol passes the change on through its own declarations (e.g. Theme → Motion → pages).
      const propagate = (file, symbol, symbolKind) => {
        if (followed.has(`${file}#${symbol}`)) return;
        followed.add(`${file}#${symbol}`);
        for (const texts of [oldSources, sources]) for (const [dependent, text] of Object.entries(texts)) {
          if (!dependent.startsWith('entry/src/main/ets/pages/') || !importsOf(dependent, text, texts).includes(file)) continue;
          const body = mask(text, false).replace(/^[ \t]*import\b[\s\S]*?;/gm, '');
          if (!word(symbol).test(body)) continue;
          if (categoryOf(dependent) === 'shared-page') {
            const lines = linesOf(body);
            for (const span of declarations(text)) {
              if (word(symbol).test(lines.slice(span.start - 1, span.end).join('\n'))) propagate(dependent, span.name, symbolKind);
            }
            continue;
          }
          usedKinds.push(symbolKind);
          const narrowed = category === 'shared-page' && ['structural', 'motion'].includes(symbolKind) && sharedScope !== null;
          const screens = screensOf(dependent), why = `${path}#${symbol} (${symbolKind})`;
          screenImpact(screens, LAYOUT_MODULES.includes(path) ? 'layout' : narrowed ? (fileKind === 'text' ? 'style' : 'layout') : symbolKind, why);
          if (narrowed) {
            const through = new Set(CASES.filter(c => c.screens.some(s => screens.includes(s))).map(c => c.id));
            const reach = { ids: sharedScope.ids, words: [...sharedScope.words, ...sharedWords], variableText: sharedScope.dynamicText };
            for (const id of casesReferencing(reach, sources)) if (through.has(id)) add(id, `${why} 改到的文字或控件被测试引用`);
          }
        }
        if (category === 'shared-page' && !['style', 'neutral'].includes(symbolKind)) {
          referenceImpact(file, [symbol], `${file}#${symbol} 被设备测试引用`);
        }
      };
      for (const [symbol, symbolKind] of Object.entries(symbolKinds(oldText, newText, diff, context))) propagate(path, symbol, symbolKind);
      if (category === 'shared-page') result.files.at(-1).kind = kind = maxKind(usedKinds);
    }
    if (category === 'device-suite') {
      const currentIds = new Set(parseCases(newText).map(c => c.id));
      // Import edits reach only the cases using a name whose binding changed; unparsed forms fall back to the suite.
      const imports = [oldText, newText].map(text => importBindings(text ?? ''));
      const inImport = (version, line) => imports[version]?.spans.some(([a, b]) => a <= line && line <= b);
      if (imports.every(Boolean)) {
        const [before, after] = imports.map(i => i.bindings);
        const changed = [...new Set([...before.keys(), ...after.keys()])].filter(name => before.get(name) !== after.get(name));
        const lines = [...diff.removed.filter(n => inImport(0, n)), ...diff.added.filter(n => inImport(1, n))];
        if (lines.length) for (const id of [...references(oldText, changed), ...references(newText, changed)]) {
          if (currentIds.has(id)) add(id, `${path}:${lines[0]}`, path.endsWith('/ShotsUi.test.ets'));
        }
      }
      for (const [version, text, lines] of [[0, oldText, diff.removed], [1, newText, diff.added]]) {
        const cases = parseCases(text);
        for (const line of lines) {
          if (imports.every(Boolean) && inImport(version, line)) continue;
          const c = cases.find(c => c.start <= line && line <= c.end);
          // Removed bodies only affect surviving cases; suite-level edits affect the current suite.
          for (const id of c ? (currentIds.has(c.id) ? [c.id] : []) : currentIds) add(id, `${path}:${line}`, path.endsWith('/ShotsUi.test.ets'));
        }
      }
    }
    if (category === 'device-helper' || path.startsWith('entry/src/main/ets/')) {
      // Pure style must never turn into a device run because tests import typography constants.
      if (category !== 'shared-page' && (category !== 'page' || !['style', 'text', 'neutral'].includes(kind))) {
        referenceImpact(path, changedSymbols(oldText, newText, diff), `${path} 的符号被设备测试引用`);
      }
      if (path.startsWith('entry/src/main/')) for (const suite of Object.keys(sources).filter(p => p.startsWith('entry/src/ohosTest/'))) {
        if (importsOf(suite, sources[suite], sources).includes(path) || importsOf(suite, oldSources[suite] ?? '', oldSources).includes(path)) {
          // Style-only constants do not require re-signing the device package.
          if (!['style', 'text', 'neutral'].includes(kind)) result.compile.test = true;
        }
      }
    }
    if (category === 'page' || category === 'shared-page') {
      const literals = text => [...text.matchAll(/\.id\(\s*(['"`])([^'"`]+)\1\s*\)/g)].map(m => m[2]);
      const nextIds = literals(newText);
      for (const id of literals(oldText).filter(id => !nextIds.includes(id))) {
        const prefix = id.split('${')[0];
        for (const suite of suites) if ([oldSources[suite], sources[suite]].some(t => t?.includes(id) || (prefix && t?.includes(prefix)))) {
          // The requirement deliberately lifts a removed identity to the referencing suite.
          for (const c of parseCases(sources[suite])) add(c.id, `${path} 移除了 id ${id}`);
        }
      }
    }
    if (category === 'resource') {
      if (/\/element\/[^/]+\.json$/.test(path)) {
        const before = oldText ? JSON.parse(oldText) : {}, after = newText ? JSON.parse(newText) : {};
        for (const type of new Set([...Object.keys(before), ...Object.keys(after)])) {
          const oldValues = Object.fromEntries((before[type] ?? []).map(v => [v.name, v.value]));
          const newValues = Object.fromEntries((after[type] ?? []).map(v => [v.name, v.value]));
          const names = new Set([...Object.keys(oldValues), ...Object.keys(newValues)]);
          for (const name of names) if (oldValues[name] !== newValues[name]) {
            for (const [p, text] of Object.entries(sources)) if (p.startsWith('entry/src/main/ets/pages/') && text.includes(`app.${type}.${name}`)) screenImpact(screensOf(p), 'style', reason);
          }
        }
      } else if (/\/rawfile\/fonts\/[^/]+\.ttf$/.test(path) || !/\/(?:media|rawfile)\//.test(path)) {
        // The registered app font and app-wide profiles (font scale limits) affect every screen.
        for (const screen of Object.keys(SCREENS)) screenshot(screen, reason);
      } else {
        // Images and raw files show only where a page names them; launcher and splash icons are checked by hand after install.
        const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = path.includes('/rawfile/') ? new RegExp(`['"]${escape(path.split('/rawfile/')[1])}['"]`)
          : new RegExp(`\\bapp\\.media\\.${escape(path.split('/').at(-1).replace(/\.[^.]+$/, ''))}\\b`);
        for (const [p, text] of Object.entries(sources)) if (p.startsWith('entry/src/main/ets/pages/') && pattern.test(mask(text, false))) screenImpact(screensOf(p), 'style', reason);
      }
      if (path.includes('/rawfile/fonts/')) nodes.add('tests/font-coverage.test.mjs');
    }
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
      if (path === 'scripts/device-test.ps1') add('ArkDataVerification#prepareCreatesSchemaAndEnablesForeignKeys', reason);
    }
  }
  result.docsOnly = changes.some(c => categoryOf(c.path) === 'docs') && changes.every(c => ['docs', 'ignore'].includes(categoryOf(c.path)));
  if (result.docsOnly) { nodes.clear(); nodes.add('tests/docs-maintenance.test.mjs'); }
  result.nodeTests = [...nodes].filter(p => Object.hasOwn(sources, p) && !changes.some(c => c.path === p && !c.newText)).sort();
  for (const [screen, reasons] of shots) add(SHOT_CASES[screen], `截图核对: ${collapseReasons([...reasons]).join('; ')}`, true);
  result.deviceCases = [...devices].sort(([a], [b]) => a.localeCompare(b)).map(([id, reasons]) => ({ id, reasons: collapseReasons([...reasons]) }));
  result.shotCases = [...shotCases].sort(([a], [b]) => a.localeCompare(b)).map(([id, reasons]) => {
    // Screenshot reasons are already formatted; collapse only raw suite line references.
    const raw = [...reasons].filter(reason => !reason.startsWith('截图核对: '));
    const formatted = [...reasons].filter(reason => reason.startsWith('截图核对: '));
    return { id, reasons: [...collapseReasons(raw), ...formatted].sort() };
  });
  result.compile.test ||= devices.size + shotCases.size > 0;
  result.screenshots = [...shots.keys()].sort();
  result.nearFull = devices.size >= CASES.filter(c => c.check !== 'shot').length * NEAR_FULL_RATIO;
  return result;
}
