import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normPath, parseArkTs, ts, walkFiles } from './helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY_ETS = join(ROOT, 'entry/src/main/ets');

function listProdFiles(dir = ENTRY_ETS, repoRoot = ROOT) {
  if (!existsSync(dir)) return [];
  return walkFiles(dir, /\.(?:ts|ets)$/).map(abs => ({
    abs,
    rel: normPath(relative(repoRoot, abs)),
    source: readFileSync(abs, 'utf8'),
  }));
}

function lineOf(sf, node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function unwrapExpr(expr) {
  let cur = expr;
  while (cur && (
    ts.isParenthesizedExpression(cur) ||
    ts.isNonNullExpression(cur) ||
    ts.isAsExpression(cur) ||
    ts.isTypeAssertionExpression(cur) ||
    ts.isSatisfiesExpression(cur)
  )) {
    cur = cur.expression;
  }
  return cur;
}

function stringLiteralValue(node) {
  const cur = unwrapExpr(node);
  if (!cur) return null;
  if (ts.isStringLiteral(cur) || ts.isNoSubstitutionTemplateLiteral(cur)) return cur.text;
  return null;
}

// ===========================================================================
// Guard 1: SQL table single writers + forbidden SQLite REPLACE INTO
// ===========================================================================
export const SQL_TABLE_WRITERS = new Map([
  ['app_meta', new Set([
    'entry/src/main/ets/application/BackupService.ts',
    'entry/src/main/ets/application/DatabaseSetup.ts',
    'entry/src/main/ets/application/SettingsService.ts',
    'entry/src/main/ets/domain/Schema.ts',
  ])],
  ['daily_note', new Set(['entry/src/main/ets/application/DailyNoteRepository.ts'])],
  ['daily_record', new Set(['entry/src/main/ets/application/DailyRecordRepository.ts'])],
  ['daily_subtask_detail', new Set(['entry/src/main/ets/application/DailyRecordRepository.ts'])],
  ['free_chapter_day', new Set(['entry/src/main/ets/application/FreeChapterRepository.ts'])],
  ['free_chapter_item', new Set(['entry/src/main/ets/application/FreeChapterRepository.ts'])],
  ['scripture', new Set(['entry/src/main/ets/application/ScriptureRepository.ts'])],
  ['scripture_chapter', new Set(['entry/src/main/ets/application/ScriptureRepository.ts'])],
  ['task', new Set(['entry/src/main/ets/application/TaskRepository.ts'])],
  ['task_goal_version', new Set([
    'entry/src/main/ets/application/DatabaseSetup.ts',
    'entry/src/main/ets/application/TaskRepository.ts',
  ])],
  ['task_long_goal_history', new Set(['entry/src/main/ets/application/TaskRepository.ts'])],
  ['task_pause', new Set(['entry/src/main/ets/application/TaskRepository.ts'])],
  ['task_schedule_version', new Set(['entry/src/main/ets/application/TaskRepository.ts'])],
]);

const SQL_IDENT = '(?:(?:"?[a-zA-Z_][a-zA-Z0-9_]*"?|`[a-zA-Z_][a-zA-Z0-9_]*`)\\.)?(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|`([a-zA-Z_][a-zA-Z0-9_]*)`|([a-zA-Z_][a-zA-Z0-9_]*)\\b)';
const SQL_WRITE_REGEXES = [
  new RegExp(`\\bINSERT(?:\\s+OR\\s+[A-Z]+)?\\s+INTO\\s+${SQL_IDENT}`, 'gi'),
  new RegExp(`(?<!\\bOR\\s+)\\bREPLACE\\s+INTO\\s+${SQL_IDENT}`, 'gi'),
  new RegExp(`\\bUPDATE(?:\\s+OR\\s+[A-Z]+)?\\s+${SQL_IDENT}\\s+SET\\b`, 'gi'),
  new RegExp(`\\bDELETE\\s+FROM\\s+${SQL_IDENT}`, 'gi'),
];
const SQL_DYNAMIC_HEAD_RE = /\b(?:INSERT(?:\s+OR\s+[A-Z]+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+[A-Z]+)?|DELETE\s+FROM)\s*$/i;
const SQL_REPLACE_RE = /\b(?:INSERT\s+OR\s+REPLACE|REPLACE\s+INTO)\b/i;

function isInsideBackupReplaceIn(fileRel, node) {
  if (fileRel !== 'entry/src/main/ets/application/BackupService.ts') return false;
  let cur = node.parent;
  while (cur) {
    if (ts.isMethodDeclaration(cur) && cur.name && ts.isIdentifier(cur.name) && cur.name.text === 'replaceIn') return true;
    cur = cur.parent;
  }
  return false;
}

export function extractSqlWriteTables(fileRel, source) {
  const sf = parseArkTs(fileRel, source);
  const hits = [];
  const replaceHits = [];

  function scanText(text, node) {
    if (SQL_REPLACE_RE.test(text)) {
      replaceHits.push({ line: lineOf(sf, node) });
    }
    for (const baseRe of SQL_WRITE_REGEXES) {
      const re = new RegExp(baseRe.source, baseRe.flags);
      let m;
      while ((m = re.exec(text)) !== null) {
        const tbl = (m[1] || m[2] || m[3]).toLowerCase();
        hits.push({ table: tbl, line: lineOf(sf, node) });
      }
    }
  }

  function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      scanText(node.text, node);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const leftText = stringLiteralValue(node.left);
      if (leftText !== null && SQL_DYNAMIC_HEAD_RE.test(leftText) && !isInsideBackupReplaceIn(fileRel, node)) {
        hits.push({ table: '<dynamic>', line: lineOf(sf, node) });
      }
    } else if (ts.isTemplateExpression(node)) {
      scanText(node.head.text, node.head);
      if (SQL_DYNAMIC_HEAD_RE.test(node.head.text) && !isInsideBackupReplaceIn(fileRel, node)) {
        hits.push({ table: '<dynamic>', line: lineOf(sf, node.head) });
      }
      for (const span of node.templateSpans) {
        scanText(span.literal.text, span.literal);
        if (ts.isTemplateMiddle(span.literal) && SQL_DYNAMIC_HEAD_RE.test(span.literal.text) && !isInsideBackupReplaceIn(fileRel, node)) {
          hits.push({ table: '<dynamic>', line: lineOf(sf, span.literal) });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { hits, replaceHits };
}

export function checkSqlTableSingleWriters(files, registry = SQL_TABLE_WRITERS, enforceBidirectional = true) {
  const errors = [];
  const observed = new Map();
  for (const { rel, source } of files) {
    const { hits, replaceHits } = extractSqlWriteTables(rel, source);
    for (const r of replaceHits) {
      errors.push(`${rel}:${r.line}: SQLite REPLACE / INSERT OR REPLACE is forbidden (ADR-022: implicit delete breaks foreign keys)`);
    }
    for (const hit of hits) {
      if (!observed.has(hit.table)) observed.set(hit.table, new Set());
      observed.get(hit.table).add(rel);
      const allowed = registry.get(hit.table);
      if (!allowed) {
        errors.push(`${rel}:${hit.line}: SQL write to unregistered table "${hit.table}" (register canonical owner in SQL_TABLE_WRITERS)`);
      } else if (!allowed.has(rel)) {
        errors.push(`${rel}:${hit.line}: unauthorized SQL write to table "${hit.table}" (canonical writers: ${[...allowed].join(', ')})`);
      }
    }
  }
  if (enforceBidirectional) {
    for (const [table, allowedSet] of registry) {
      const actual = observed.get(table) ?? new Set();
      for (const rel of allowedSet) {
        if (!actual.has(rel)) {
          errors.push(`stale SQL_TABLE_WRITERS entry: ${rel} no longer writes table "${table}"`);
        }
      }
    }
  }
  return errors;
}

// ===========================================================================
// Guard 2: ArkData / RDB low-level execution owners
// ===========================================================================
export const RDB_EXECUTION_OWNERS = new Map([
  ['getRdbStore', new Set([
    'entry/src/main/ets/infrastructure/RdbDatabase.ets',
    'entry/src/main/ets/infrastructure/ReadOnlyRdbDatabase.ets',
  ])],
  ['createTransaction', new Set([
    'entry/src/main/ets/infrastructure/RdbDatabase.ets',
    'entry/src/main/ets/infrastructure/ReadOnlyRdbDatabase.ets',
  ])],
  ['beginTransaction', new Set([])],
  ['executeSql', new Set([])],
  ['executeSync', new Set([])],
  ['getRdbStoreSync', new Set([])],
]);

export function checkRdbExecutionOwners(files, registry = RDB_EXECUTION_OWNERS, enforceBidirectional = true) {
  const errors = [];
  const observed = new Map([...registry.keys()].map(m => [m, new Set()]));
  for (const { rel, source } of files) {
    const sf = parseArkTs(rel, source);
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const callee = unwrapExpr(node.expression);
        if (ts.isPropertyAccessExpression(callee) && registry.has(callee.name.text)) {
          const method = callee.name.text;
          const allowed = registry.get(method);
          observed.get(method).add(rel);
          if (!allowed.has(rel)) {
            const owners = allowed.size > 0 ? [...allowed].join(', ') : 'none (forbidden)';
            errors.push(`${rel}:${lineOf(sf, node)}: unauthorized .${method}() call outside RDB_EXECUTION_OWNERS (${owners})`);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }
  if (enforceBidirectional) {
    for (const [method, allowedSet] of registry) {
      const actual = observed.get(method) ?? new Set();
      for (const rel of allowedSet) {
        if (!actual.has(rel)) errors.push(`stale RDB_EXECUTION_OWNERS entry: ${rel} no longer calls .${method}()`);
      }
    }
  }
  return errors;
}

// ===========================================================================
// Guard 3: Filesystem write gateways & shadow preference ban
// ===========================================================================
export const FS_WRITE_GATEWAYS = new Set([
  'entry/src/main/ets/backupextability/EntryBackupAbility.ets',
  'entry/src/main/ets/infrastructure/FileBackupStore.ets',
  'entry/src/main/ets/infrastructure/SystemBackupDir.ets',
]);

const FS_MUTATING_METHODS = new Set([
  'write', 'writeSync', 'mkdir', 'mkdirSync', 'rename', 'renameSync',
  'unlink', 'unlinkSync', 'rmdir', 'rmdirSync', 'copyFile', 'copyFileSync',
  'moveFile', 'moveFileSync', 'truncate', 'truncateSync',
  'createStream', 'createStreamSync', 'copyDir', 'copyDirSync', 'moveDir', 'moveDirSync',
]);
const FS_OPEN_WRITE_FLAGS = new Set(['CREATE', 'WRITE_ONLY', 'READ_WRITE', 'TRUNC', 'APPEND']);

function hasWriteOpenFlag(node) {
  if (!node) return false;
  if (ts.isIdentifier(node) && FS_OPEN_WRITE_FLAGS.has(node.text)) return true;
  if (ts.isPropertyAccessExpression(node) && FS_OPEN_WRITE_FLAGS.has(node.name.text)) return true;
  let found = false;
  ts.forEachChild(node, child => { if (!found && hasWriteOpenFlag(child)) found = true; });
  return found;
}

export function checkFsAndPreferenceBoundaries(files, gateways = FS_WRITE_GATEWAYS, enforceBidirectional = true) {
  const errors = [];
  const seenGateways = new Set();

  for (const { rel, source } of files) {
    const sf = parseArkTs(rel, source);
    const fsLocals = new Set(['fs', 'fileIo']);
    for (const stmt of sf.statements) {
      if (ts.isImportDeclaration(stmt) && stmt.importClause) {
        const mod = stringLiteralValue(stmt.moduleSpecifier);
        if (mod === '@kit.CoreFileKit' || mod === '@ohos.file.fs') {
          if (stmt.importClause.name) fsLocals.add(stmt.importClause.name.text);
          const nb = stmt.importClause.namedBindings;
          if (nb && ts.isNamespaceImport(nb)) fsLocals.add(nb.name.text);
          else if (nb && ts.isNamedImports(nb)) {
            for (const el of nb.elements) {
              const imp = el.propertyName ? el.propertyName.text : el.name.text;
              if (imp === 'fileIo') fsLocals.add(el.name.text);
            }
          }
        }
      }
    }

    function visit(node) {
      if (ts.isCallExpression(node)) {
        const callee = unwrapExpr(node.expression);
        if (ts.isPropertyAccessExpression(callee)) {
          const obj = unwrapExpr(callee.expression);
          const prop = callee.name.text;
          if (ts.isIdentifier(obj) && fsLocals.has(obj.text)) {
            const isMut = FS_MUTATING_METHODS.has(prop) || ((prop === 'open' || prop === 'openSync') && hasWriteOpenFlag(node.arguments[1]));
            if (isMut) {
              if (gateways.has(rel)) seenGateways.add(rel);
              else errors.push(`${rel}:${lineOf(sf, node)}: unauthorized filesystem write fs.${prop}() outside FS_WRITE_GATEWAYS`);
            }
          }
          if (prop === 'getPreferences' || prop === 'getPreferencesSync') {
            errors.push(`${rel}:${lineOf(sf, node)}: unauthorized Preferences store creates a shadow source of truth (use app_meta in SQLite)`);
          }
          if (rel.startsWith('entry/src/main/ets/pages/') && ts.isIdentifier(obj) && obj.text === 'AppStorage' && prop === 'setOrCreate') {
            errors.push(`${rel}:${lineOf(sf, node)}: pages layer must not store shadow preferences in AppStorage.setOrCreate`);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }

  if (enforceBidirectional) {
    for (const rel of gateways) {
      if (!seenGateways.has(rel)) errors.push(`stale FS_WRITE_GATEWAYS entry: ${rel} has no filesystem write calls`);
    }
  }
  return errors;
}

// ===========================================================================
// Guard 4: Module-level mutable state ratchet & BuildProfile.DEBUG gate
// ===========================================================================
export const FROZEN_MODULE_LEVEL_LETS = new Map([
  ['entry/src/main/ets/infrastructure/AppServices.ets', new Set(['started'])],
  ['entry/src/main/ets/infrastructure/FontScaleAdapter.ets', new Set(['systemScale', 'hasAppliedScale', 'currentChoice'])],
  ['entry/src/main/ets/infrastructure/LunarCalendar.ets', new Set(['shared'])],
  ['entry/src/main/ets/infrastructure/WidgetCards.ets', new Set(['bindingSeq'])],
]);

export const BUILD_PROFILE_DEBUG_OWNERS = new Set([
  'entry/src/main/ets/entryability/EntryAbility.ets',
]);

export function checkGlobalStateAndDebugGate(
  files,
  moduleLets = FROZEN_MODULE_LEVEL_LETS,
  debugOwners = BUILD_PROFILE_DEBUG_OWNERS,
  enforceBidirectional = true,
) {
  const errors = [];
  const seenLets = new Map();
  const seenDebug = new Set();

  for (const { rel, source } of files) {
    const sf = parseArkTs(rel, source);
    for (const stmt of sf.statements) {
      if (ts.isVariableStatement(stmt)) {
        const flags = stmt.declarationList.flags;
        const isLet = Boolean(flags & ts.NodeFlags.Let);
        const isConst = Boolean(flags & ts.NodeFlags.Const);
        const isVar = !isLet && !isConst;
        for (const decl of stmt.declarationList.declarations) {
          const name = ts.isIdentifier(decl.name) ? decl.name.text : decl.name.getText(sf);
          if (isVar) {
            errors.push(`${rel}:${lineOf(sf, decl)}: module-level "var ${name}" is forbidden`);
          } else if (isLet) {
            if (!seenLets.has(rel)) seenLets.set(rel, new Set());
            seenLets.get(rel).add(name);
            const allowed = moduleLets.get(rel);
            if (!allowed || !allowed.has(name)) {
              errors.push(`${rel}:${lineOf(sf, decl)}: unregistered module-level mutable "let ${name}" (avoid hidden global state)`);
            }
          }
        }
      }
    }

    function visit(node) {
      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'BuildProfile' &&
        node.name.text === 'DEBUG'
      ) {
        seenDebug.add(rel);
        if (!debugOwners.has(rel)) {
          errors.push(`${rel}:${lineOf(sf, node)}: BuildProfile.DEBUG is only allowed in BUILD_PROFILE_DEBUG_OWNERS`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }

  if (enforceBidirectional) {
    for (const [rel, names] of moduleLets) {
      const actual = seenLets.get(rel) ?? new Set();
      for (const name of names) {
        if (!actual.has(name)) errors.push(`stale FROZEN_MODULE_LEVEL_LETS entry: ${rel} no longer defines let ${name}`);
      }
    }
    for (const rel of debugOwners) {
      if (!seenDebug.has(rel)) errors.push(`stale BUILD_PROFILE_DEBUG_OWNERS entry: ${rel} no longer references BuildProfile.DEBUG`);
    }
  }
  return errors;
}

// ===========================================================================
// Guard 5: Raw `(error as Error).message` cast ratchet (zero new raw casts)
// ===========================================================================
export const FROZEN_RAW_ERROR_CASTS = new Map([
  ['entry/src/main/ets/application/BackupInspect.ts', 1],
  ['entry/src/main/ets/application/BackupService.ts', 2],
  ['entry/src/main/ets/backupextability/EntryBackupAbility.ets', 1],
  ['entry/src/main/ets/domain/DatasetCheck.ts', 3],
  ['entry/src/main/ets/entryability/EntryAbility.ets', 2],
  ['entry/src/main/ets/formability/TodayFormAbility.ets', 1],
  ['entry/src/main/ets/infrastructure/Feedback.ets', 1],
  ['entry/src/main/ets/infrastructure/FeedbackLink.ets', 2],
  ['entry/src/main/ets/infrastructure/SafeAreaSignal.ets', 2],
  ['entry/src/main/ets/infrastructure/WidgetCards.ets', 1],
  ['entry/src/main/ets/infrastructure/WidgetPublisher.ets', 1],
]);

export function checkRawErrorCasts(fileRel, source, ratchets = FROZEN_RAW_ERROR_CASTS) {
  const sf = parseArkTs(fileRel, source);
  let count = 0;
  function visit(node) {
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'message' &&
      ts.isParenthesizedExpression(node.expression) &&
      ts.isAsExpression(node.expression.expression) &&
      node.expression.expression.type.getText(sf) === 'Error'
    ) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  const cap = ratchets.get(fileRel) ?? 0;
  if (count > cap) {
    return [`${fileRel}: raw "(x as Error).message" count ${count} exceeds ratchet limit ${cap} (use instanceof Error check)`];
  }
  if (ratchets.has(fileRel) && count < cap) {
    return [`${fileRel}: raw "(x as Error).message" dropped to ${count} below ratchet ${cap} — tighten FROZEN_RAW_ERROR_CASTS`];
  }
  return [];
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('canonical authority guards enforce SQL single writers, no REPLACE INTO, RDB/FS gateways, global state & debug gate', () => {
    const files = listProdFiles();
    const errors = [
      ...checkSqlTableSingleWriters(files),
      ...checkRdbExecutionOwners(files),
      ...checkFsAndPreferenceBoundaries(files),
      ...checkGlobalStateAndDebugGate(files),
    ];
    const seenFiles = new Set(files.map(f => f.rel));
    for (const { rel, source } of files) {
      errors.push(...checkRawErrorCasts(rel, source));
    }
    for (const rel of FROZEN_RAW_ERROR_CASTS.keys()) {
      if (!seenFiles.has(rel)) errors.push(`stale FROZEN_RAW_ERROR_CASTS entry: ${rel}`);
    }
    assert.deepEqual(errors, [], `canonical authority violations:\n${errors.join('\n')}`);
  });

  test('canonical authority guards catch synthetic violations (negative tests)', () => {
    const badSql = [{
      rel: 'entry/src/main/ets/pages/Bad.ets',
      source: [
        "db.run('INSERT OR REPLACE INTO task VALUES (1)');",
        "db.run('DELETE FROM daily_record');",
        'db.run(\'DELETE FROM "daily_record" WHERE id = ?\');',
        'db.run(\'INSERT INTO `task` (id) VALUES (1)\');',
        "db.run('DELETE FROM ' + tbl);",
        'db.run(`DELETE FROM ${t}`);',
      ].join('\n'),
    }];
    const sqlErrs = checkSqlTableSingleWriters(badSql, SQL_TABLE_WRITERS, false);
    const sqlText = sqlErrs.join('\n');
    assert.match(sqlText, /REPLACE/);
    assert.equal(sqlErrs.filter(e => e.includes('unauthorized SQL write to table "daily_record"')).length, 2);
    assert.equal(sqlErrs.filter(e => e.includes('unauthorized SQL write to table "task"')).length, 2);
    assert.equal(sqlErrs.filter(e => e.includes('unregistered table "<dynamic>"')).length, 2);

    const badRdb = [{ rel: 'entry/src/main/ets/pages/Bad.ets', source: 'store.beginTransaction(); relationalStore.getRdbStore(ctx, cfg);' }];
    const rdbErrs = checkRdbExecutionOwners(badRdb, RDB_EXECUTION_OWNERS, false).join('\n');
    assert.match(rdbErrs, /beginTransaction/);
    assert.match(rdbErrs, /getRdbStore/);

    const badFs = [{ rel: 'entry/src/main/ets/pages/Bad.ets', source: "fileIo.writeSync(fd, 'x'); preferences.getPreferencesSync(ctx, { name: 'p' }); AppStorage.setOrCreate('k', 1);" }];
    const fsErrs = checkFsAndPreferenceBoundaries(badFs, FS_WRITE_GATEWAYS, false).join('\n');
    assert.match(fsErrs, /unauthorized filesystem write/);
    assert.match(fsErrs, /Preferences store/);
    assert.match(fsErrs, /AppStorage\.setOrCreate/);

    const badGlobal = [{ rel: 'entry/src/main/ets/application/Bad.ts', source: 'let leaked = 0; var old = 1; const d = BuildProfile.DEBUG;' }];
    const gErrs = checkGlobalStateAndDebugGate(badGlobal, FROZEN_MODULE_LEVEL_LETS, BUILD_PROFILE_DEBUG_OWNERS, false).join('\n');
    assert.match(gErrs, /unregistered module-level mutable "let leaked"/);
    assert.match(gErrs, /module-level "var old" is forbidden/);
    assert.match(gErrs, /BuildProfile\.DEBUG/);

    assert.match(
      checkRawErrorCasts('entry/src/main/ets/application/New.ts', 'export const m = (e: unknown) => (e as Error).message;').join('\n'),
      /exceeds ratchet limit 0/,
    );
    assert.deepEqual(
      checkRawErrorCasts('entry/src/main/ets/application/New.ts', 'export const m = (e: unknown) => e instanceof Error ? e.message : "";'),
      [],
    );
  });
}
