import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasModifier, normPath, parseArkTs, ts, walkFiles } from './helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Bidirectional ratchet: existing zero-fan-in production exports (mostly constants/helpers tested directly; must ONLY shrink).
export const FROZEN_PROD_ZERO_FANIN_EXPORTS = new Set([
  'entry/src/main/ets/application/DatabaseSetup.ts:DatabaseSetupError',
  'entry/src/main/ets/application/SettingsService.ts:DEFAULT_FONT_STYLE',
  'entry/src/main/ets/application/SettingsService.ts:DEFAULT_FONT_SCALE',
  'entry/src/main/ets/application/SettingsService.ts:DEFAULT_ONE_HAND_MODE',
  'entry/src/main/ets/application/SettingsService.ts:practiceToday',
  'entry/src/main/ets/domain/CountCircles.ts:MAX_DAILY_CIRCLES',
  'entry/src/main/ets/domain/CountCircles.ts:FULL_SEQUENCE_LIMIT',
  'entry/src/main/ets/domain/CountCircles.ts:SEQUENCE_WINDOW',
  'entry/src/main/ets/domain/CountCircles.ts:circleUnit',
  'entry/src/main/ets/domain/LotusPond.ts:NO_GOAL_FULL_DAYS',
  'entry/src/main/ets/domain/LotusPond.ts:POND_ARCHIVED_MAX',
  'entry/src/main/ets/domain/LotusPond.ts:lotusStageForGoal',
  'entry/src/main/ets/domain/LotusPond.ts:noGoalProgress',
  'entry/src/main/ets/domain/LotusPond.ts:lotusStageForDays',
  'entry/src/main/ets/domain/Observances.ts:TEN_FAST_DAY_MARK',
  'entry/src/main/ets/domain/Observances.ts:MEMORIALS',
  'entry/src/main/ets/domain/Observances.ts:memorialsOn',
  'entry/src/main/ets/domain/RangeStats.ts:reachedGoalInRange',
  'entry/src/main/ets/infrastructure/WidgetCards.ets:SMALL_CARD',
  'entry/src/main/ets/infrastructure/WidgetCards.ets:MEDIUM_CARD',
  'entry/src/main/ets/pages/form/FormParts.ets:LIFTED_CARD',
  'entry/src/main/ets/pages/form/FormParts.ets:RESTING_ITEM',
  'entry/src/main/ets/pages/form/FormParts.ets:ConfirmActions',
  'entry/src/main/ets/pages/PressFeedback.ets:PressFeedback',
  'entry/src/main/ets/pages/settings/SettingsPage.ets:SettingsGroupTitle',
  'entry/src/main/ets/pages/Theme.ets:CIRCLE_SMALL',
  'entry/src/main/ets/pages/Theme.ets:CIRCLE_SMALL_ROW_GAP',
  'entry/src/main/ets/pages/Theme.ets:CIRCLE_SMALL_COLUMN_GAP',
  'entry/src/main/ets/pages/Theme.ets:ROW_PAD_TOP',
  'entry/src/main/ets/pages/Theme.ets:ROW_PAD_BOTTOM',
  'entry/src/main/ets/pages/Theme.ets:ROW_PAD_TOP_DONE',
  'entry/src/main/ets/pages/Theme.ets:ROW_PAD_BOTTOM_DONE',
  'entry/src/main/ets/presentation/FreePanel.ts:FREE_CARD_GAP',
  'entry/src/main/ets/presentation/FreePanel.ts:FREE_CARD_PITCH',
  'entry/src/main/ets/presentation/FreePanel.ts:FREE_CARD_GRID_MAX_HEIGHT',
  'entry/src/main/ets/presentation/FreePanel.ts:hasCustomChapterTitles',
  'entry/src/main/ets/presentation/FreePanel.ts:freeDeleteWarning',
  'entry/src/main/ets/presentation/HistoryView.ts:HISTORY_RECORDED_LIMIT',
  'entry/src/main/ets/presentation/HistoryView.ts:HISTORY_RECORDED_NO_COLLAPSE_MAX',
  'entry/src/main/ets/presentation/HistoryView.ts:monthGrid',
  'entry/src/main/ets/presentation/HistoryView.ts:dayTitle',
  'entry/src/main/ets/presentation/HistoryView.ts:historyRow',
  'entry/src/main/ets/presentation/Lotus.ts:LOTUS_STROKE',
  'entry/src/main/ets/presentation/Lotus.ts:LOTUS_SEAM',
  'entry/src/main/ets/presentation/Lotus.ts:LOTUS_CENTER_SEAM',
  'entry/src/main/ets/presentation/MemorialList.ts:memorialSections',
  'entry/src/main/ets/presentation/NoteSheetView.ts:noteCharCount',
  'entry/src/main/ets/presentation/PondLayout.ts:flowerGrowthScale',
  'entry/src/main/ets/presentation/PondLayout.ts:leafPairOverlapRatio',
  'entry/src/main/ets/presentation/RecordPanel.ts:clearLabel',
  'entry/src/main/ets/presentation/RecordPanel.ts:deleteWarning',
  'entry/src/main/ets/presentation/RecordPanel.ts:sequenceDeleteWarning',
  'entry/src/main/ets/presentation/RecordPanel.ts:subtaskTotalParts',
  'entry/src/main/ets/presentation/ScheduleForm.ts:LUNAR_DAY_LABELS',
  'entry/src/main/ets/presentation/SequencePanel.ts:chapterCountText',
  'entry/src/main/ets/presentation/SequencePanel.ts:readingLines',
  'entry/src/main/ets/presentation/StatsListRows.ts:tableSourceNote',
  'entry/src/main/ets/presentation/StatsSections.ts:lotusFigureOf',
  'entry/src/main/ets/presentation/TaskForm.ts:subtaskSumHint',
  'entry/src/main/ets/presentation/TextScale.ts:STACK_FONT_SCALE',
  'entry/src/main/ets/presentation/WidgetView.ts:WIDGET_ROWS',
  'entry/src/main/ets/presentation/WidgetView.ts:widgetRowKey',
  'entry/src/main/ets/presentation/WidgetView.ts:WIDGET_UNDO_MAX_AGE_MS',
]);

// Bidirectional ratchet: design.css still mirrors knob/lotus_empty for legacy HTML prototype parity.
export const FROZEN_ORPHAN_RESOURCES = {
  color: new Set(['knob', 'lotus_empty']),
  float: new Set([]),
  string: new Set([]),
  media: new Set([]),
  profile: new Set([]),
  rawfile: new Set([]),
};

export function analyzeProductionReachability(repoRoot = ROOT) {
  const entryEts = join(repoRoot, 'entry/src/main/ets');
  const roots = new Set();

  const mainPagesFile = join(repoRoot, 'entry/src/main/resources/base/profile/main_pages.json');
  if (existsSync(mainPagesFile)) {
    for (const p of JSON.parse(readFileSync(mainPagesFile, 'utf8')).src ?? []) {
      roots.add(normPath(join(entryEts, `${p}.ets`)));
    }
  }
  const modFile = join(repoRoot, 'entry/src/main/module.json5');
  if (existsSync(modFile)) {
    const mod = JSON.parse(readFileSync(modFile, 'utf8')).module ?? {};
    for (const ab of [...(mod.abilities ?? []), ...(mod.extensionAbilities ?? [])]) {
      if (ab.srcEntry) roots.add(normPath(resolve(join(repoRoot, 'entry/src/main'), ab.srcEntry)));
    }
  }
  const formCfgFile = join(repoRoot, 'entry/src/main/resources/base/profile/form_config.json');
  if (existsSync(formCfgFile)) {
    for (const form of JSON.parse(readFileSync(formCfgFile, 'utf8')).forms ?? []) {
      if (form.src) roots.add(normPath(resolve(join(repoRoot, 'entry/src/main'), form.src)));
    }
  }

  function resolveMod(fromFile, spec) {
    if (!spec.startsWith('.')) return null;
    const base = resolve(dirname(fromFile), spec);
    for (const ext of ['', '.ts', '.ets', '/index.ts', '/index.ets']) {
      const p = base + ext;
      if (existsSync(p) && /\.(?:ts|ets)$/.test(p)) return normPath(p);
    }
    return null;
  }

  const usedExports = new Map();
  const starReExports = new Map();
  const markExport = (abs, name) => {
    let set = usedExports.get(abs);
    if (!set) { set = new Set(); usedExports.set(abs, set); }
    set.add(name);
  };

  const reachable = new Set(roots);
  const queue = [...roots];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!existsSync(cur)) continue;
    const sf = parseArkTs(cur);
    const enqueueTarget = target => {
      if (target && !reachable.has(target)) {
        reachable.add(target);
        queue.push(target);
      }
    };

    for (const stmt of sf.statements) {
      let spec = null;
      if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) spec = stmt.moduleSpecifier.text;
      else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) spec = stmt.moduleSpecifier.text;
      if (!spec) continue;
      const target = resolveMod(cur, spec);
      if (!target) continue;
      enqueueTarget(target);
      if (ts.isImportDeclaration(stmt)) {
        const cl = stmt.importClause;
        if (!cl) markExport(target, '*');
        else {
          if (cl.name) markExport(target, 'default');
          if (cl.namedBindings) {
            if (ts.isNamespaceImport(cl.namedBindings)) markExport(target, '*');
            else if (ts.isNamedImports(cl.namedBindings)) {
              for (const el of cl.namedBindings.elements) markExport(target, (el.propertyName ?? el.name).text);
            }
          }
        }
      } else if (ts.isExportDeclaration(stmt)) {
        if (!stmt.exportClause) {
          if (roots.has(cur)) markExport(target, '*');
          else {
            let targets = starReExports.get(cur);
            if (!targets) { targets = new Set(); starReExports.set(cur, targets); }
            targets.add(target);
          }
        } else if (ts.isNamespaceExport(stmt.exportClause)) markExport(target, '*');
        else if (ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) markExport(target, (el.propertyName ?? el.name).text);
        }
      }
    }

    function scanDynamic(node) {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const arg = node.arguments[0];
        if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
          const target = resolveMod(cur, arg.text);
          if (target) { enqueueTarget(target); markExport(target, '*'); }
        }
      }
      ts.forEachChild(node, scanDynamic);
    }
    scanDynamic(sf);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const [barrel, targets] of starReExports) {
      const barrelUsed = usedExports.get(barrel);
      if (!barrelUsed || barrelUsed.size === 0) continue;
      for (const target of targets) {
        let targetUsed = usedExports.get(target);
        if (!targetUsed) { targetUsed = new Set(); usedExports.set(target, targetUsed); }
        for (const sym of barrelUsed) {
          if (!targetUsed.has(sym)) { targetUsed.add(sym); changed = true; }
        }
      }
    }
  }

  const allProd = walkFiles(entryEts, /\.(?:ts|ets)$/).map(normPath);
  const deadFiles = allProd.filter(f => !reachable.has(f)).map(f => normPath(relative(repoRoot, f))).sort();

  const deadValueExports = [];
  for (const file of allProd) {
    if (roots.has(file) || !reachable.has(file)) continue;
    const usedSet = usedExports.get(file) ?? new Set();
    if (usedSet.has('*')) continue;
    const sf = parseArkTs(file);
    const rel = normPath(relative(repoRoot, file));

    const localTypeNames = new Set();
    for (const stmt of sf.statements) {
      if ((ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) && stmt.name) localTypeNames.add(stmt.name.text);
      else if (ts.isImportDeclaration(stmt) && stmt.importClause?.isTypeOnly) {
        const cl = stmt.importClause;
        if (cl.name) localTypeNames.add(cl.name.text);
        if (cl.namedBindings && ts.isNamedImports(cl.namedBindings)) {
          for (const el of cl.namedBindings.elements) localTypeNames.add(el.name.text);
        }
      } else if (ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings)) {
        for (const el of stmt.importClause.namedBindings.elements) if (el.isTypeOnly) localTypeNames.add(el.name.text);
      }
    }

    for (const stmt of sf.statements) {
      if (ts.isExportAssignment(stmt)) {
        if (!usedSet.has('default')) deadValueExports.push(`${rel}:default`);
      } else if (ts.isExportDeclaration(stmt) && !stmt.isTypeOnly && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          if (el.isTypeOnly) continue;
          const localName = (el.propertyName ?? el.name).text;
          const exportedName = el.name.text;
          if (!stmt.moduleSpecifier && localTypeNames.has(localName)) continue;
          if (!usedSet.has(exportedName)) deadValueExports.push(`${rel}:${exportedName}`);
        }
      } else if (hasModifier(stmt, ts.SyntaxKind.ExportKeyword)) {
        if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) continue;
        if (hasModifier(stmt, ts.SyntaxKind.DefaultKeyword)) {
          if (!usedSet.has('default')) deadValueExports.push(`${rel}:default`);
        } else if (stmt.name && ts.isIdentifier(stmt.name)) {
          if (!usedSet.has(stmt.name.text)) deadValueExports.push(`${rel}:${stmt.name.text}`);
        } else if (ts.isVariableStatement(stmt)) {
          for (const d of stmt.declarationList.declarations) {
            if (ts.isIdentifier(d.name) && !usedSet.has(d.name.text)) deadValueExports.push(`${rel}:${d.name.text}`);
          }
        }
      }
    }
  }
  deadValueExports.sort();
  return { deadFiles, deadValueExports };
}

export function analyzeOrphanResources(repoRoot = ROOT) {
  const pools = { color: new Set(), float: new Set(), string: new Set(), media: new Set(), profile: new Set(), rawfile: new Set() };
  const readElem = (file, kind) => {
    if (!existsSync(file)) return;
    const obj = JSON.parse(readFileSync(file, 'utf8'));
    for (const item of obj[kind] ?? []) pools[kind].add(item.name);
  };
  for (const dir of ['entry/src/main/resources/base', 'entry/src/main/resources/dark', 'entry/src/main/resources/zh_CN', 'AppScope/resources/base']) {
    readElem(join(repoRoot, dir, 'element/color.json'), 'color');
    readElem(join(repoRoot, dir, 'element/float.json'), 'float');
    readElem(join(repoRoot, dir, 'element/string.json'), 'string');
    const mediaDir = join(repoRoot, dir, 'media');
    if (existsSync(mediaDir)) for (const n of readdirSync(mediaDir)) pools.media.add(n.replace(/\.[^.]+$/, ''));
    const profDir = join(repoRoot, dir, 'profile');
    if (existsSync(profDir)) for (const n of readdirSync(profDir)) pools.profile.add(n.replace(/\.[^.]+$/, ''));
  }
  const rawDir = join(repoRoot, 'entry/src/main/resources/rawfile');
  if (existsSync(rawDir)) {
    for (const f of walkFiles(rawDir, /.*/)) pools.rawfile.add(normPath(relative(rawDir, f)));
  }

  const used = { color: new Set(), float: new Set(), string: new Set(), media: new Set(), profile: new Set(), rawfile: new Set() };
  for (const dir of [join(repoRoot, 'entry/src/main/ets'), join(repoRoot, 'entry/src/ohosTest/ets')]) {
    for (const file of walkFiles(dir, /\.(?:ts|ets)$/)) {
      const sf = parseArkTs(file);
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const fn = node.expression.text;
          const arg = node.arguments[0];
          if (fn === '$r' && arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
            const m = /^app\.(color|float|string|media|profile)\.([A-Za-z0-9_]+)$/.exec(arg.text);
            if (m) used[m[1]].add(m[2]);
          } else if (fn === '$rawfile' && arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
            used.rawfile.add(normPath(arg.text));
          }
        } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /^fonts\/[^/]+$/.test(node.text)) {
          used.rawfile.add(normPath(node.text));
        }
        ts.forEachChild(node, visit);
      }
      visit(sf);
    }
  }

  function scanManifest(val) {
    if (typeof val === 'string') {
      const m = /^\$(color|float|string|media|profile):([A-Za-z0-9_]+)$/.exec(val);
      if (m) used[m[1]].add(m[2]);
      return;
    }
    if (Array.isArray(val)) val.forEach(scanManifest);
    else if (val && typeof val === 'object') Object.values(val).forEach(scanManifest);
  }
  for (const rel of [
    'entry/src/main/module.json5',
    'entry/src/ohosTest/module.json5',
    'AppScope/app.json5',
    'entry/src/main/resources/base/profile/form_config.json',
    'entry/src/main/resources/base/profile/backup_config.json',
    'AppScope/resources/base/media/app_layered_icon.json',
  ]) {
    const full = join(repoRoot, rel);
    if (existsSync(full)) scanManifest(JSON.parse(readFileSync(full, 'utf8')));
  }

  const orphans = {};
  for (const kind of Object.keys(pools)) {
    orphans[kind] = [...pools[kind]].filter(name => !used[kind].has(name)).sort();
  }
  return orphans;
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('reverse reachability blocks dead production files and enforces bidirectional ratchet on zero-fan-in exports', () => {
    const { deadFiles, deadValueExports } = analyzeProductionReachability(ROOT);
    assert.deepEqual(deadFiles, [], `unreachable production files detected:\n${deadFiles.join('\n')}`);

    const actualSet = new Set(deadValueExports);
    const newDead = deadValueExports.filter(k => !FROZEN_PROD_ZERO_FANIN_EXPORTS.has(k));
    const staleFrozen = [...FROZEN_PROD_ZERO_FANIN_EXPORTS].filter(k => !actualSet.has(k));

    assert.deepEqual(newDead, [], `new zero-fan-in production exports detected:\n${newDead.join('\n')}`);
    assert.deepEqual(staleFrozen, [], `tighten FROZEN_PROD_ZERO_FANIN_EXPORTS (cleaned entries still listed):\n${staleFrozen.join('\n')}`);
  });

  test('orphan resource guard blocks new unreferenced resources and enforces bidirectional ratchet', () => {
    const orphans = analyzeOrphanResources(ROOT);
    const errors = [];
    for (const [kind, list] of Object.entries(orphans)) {
      const frozen = FROZEN_ORPHAN_RESOURCES[kind] ?? new Set();
      const actualSet = new Set(list);
      for (const item of list) {
        if (!frozen.has(item)) errors.push(`new orphan ${kind} resource: ${item}`);
      }
      for (const item of frozen) {
        if (!actualSet.has(item)) errors.push(`tighten FROZEN_ORPHAN_RESOURCES.${kind}: ${item} is no longer orphaned`);
      }
    }
    assert.deepEqual(errors, []);
  });

  test('dead-code and orphan-resource guards catch synthetic unreachable files, unused exports and unreferenced resources (negative tests)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'nianji-dead-guard-'));
    try {
      mkdirSync(join(tmp, 'entry/src/main/ets/pages'), { recursive: true });
      mkdirSync(join(tmp, 'entry/src/main/ets/application'), { recursive: true });
      mkdirSync(join(tmp, 'entry/src/main/resources/base/profile'), { recursive: true });
      mkdirSync(join(tmp, 'entry/src/main/resources/base/element'), { recursive: true });
      mkdirSync(join(tmp, 'entry/src/main/resources/base/media'), { recursive: true });
      mkdirSync(join(tmp, 'entry/src/main/resources/rawfile'), { recursive: true });
      writeFileSync(join(tmp, 'entry/src/main/resources/base/profile/main_pages.json'), '{"src":["pages/Home"]}\n', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/module.json5'), '{"module":{"pages":"$profile:main_pages"}}\n', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/resources/base/element/color.json'), '{"color":[{"name":"used_c","value":"#000"},{"name":"dead_c","value":"#FFF"}]}\n', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/resources/base/media/ghost_icon.webp'), 'x', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/resources/rawfile/orphan.txt'), 'unused', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/ets/application/Used.ts'), 'export function liveFn() { return 1; }\nexport function unusedFn() { return 2; }\n', 'utf8');
      writeFileSync(join(tmp, 'entry/src/main/ets/application/Orphan.ts'), 'export const ghost = 1;\n', 'utf8');
      writeFileSync(
        join(tmp, 'entry/src/main/ets/pages/Home.ets'),
        "import { liveFn } from '../application/Used';\n@Entry @Component struct Home { build() { Text('' + liveFn()).fontColor($r('app.color.used_c')) } }\n",
        'utf8',
      );

      const reach = analyzeProductionReachability(tmp);
      assert.deepEqual(reach.deadFiles, ['entry/src/main/ets/application/Orphan.ts']);
      assert.deepEqual(reach.deadValueExports, ['entry/src/main/ets/application/Used.ts:unusedFn']);

      const orphans = analyzeOrphanResources(tmp);
      assert.deepEqual(orphans.color, ['dead_c']);
      assert.deepEqual(orphans.media, ['ghost_icon']);
      assert.deepEqual(orphans.rawfile, ['orphan.txt']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
}
