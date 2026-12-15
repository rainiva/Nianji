#!/usr/bin/env node
/**
 * Targeted AST Mutation Testing Runner.
 *
 * Applies high-signal comparison/boundary/logical mutations in an isolated OS temp
 * file (zero writes to repository source files), verifies an unmutated baseline
 * preflight BEFORE testing mutants, and enforces strict per-mutant timeouts.
 *
 * Usage:
 *   node scripts/mutation-test.mjs
 *   node scripts/mutation-test.mjs --file Sequential.ts --max 12
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ts } from '../tests/helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const DEFAULT_MIN_OVERALL_PCT = 80;
const DEFAULT_MIN_FILE_PCT = 60;

const TARGETS = [
  { file: 'entry/src/main/ets/domain/LocalDate.ts', tests: ['tests/local-date.test.mjs'] },
  { file: 'entry/src/main/ets/domain/Sequential.ts', tests: ['tests/sequential.test.mjs'] },
  { file: 'entry/src/main/ets/domain/Goals.ts', tests: ['tests/daily-rules.test.mjs', 'tests/task-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/DailyRecord.ts', tests: ['tests/daily-rules.test.mjs', 'tests/daily-record-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/TaskRules.ts', tests: ['tests/daily-rules.test.mjs', 'tests/task-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/Schedule.ts', tests: ['tests/schedule-rules.test.mjs', 'tests/task-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/Stats.ts', tests: ['tests/daily-rules.test.mjs', 'tests/stats-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/RangeStats.ts', tests: ['tests/range-stats.test.mjs', 'tests/review-service.test.mjs'] },
  { file: 'entry/src/main/ets/domain/CountCircles.ts', tests: ['tests/count-circles.test.mjs'] },
  { file: 'entry/src/main/ets/domain/LotusPond.ts', tests: ['tests/lotus-pond.test.mjs', 'tests/presentation-stats.test.mjs'] },
  { file: 'entry/src/main/ets/domain/DatasetCheck.ts', tests: ['tests/backup-dataset.test.mjs'] },
  { file: 'entry/src/main/ets/presentation/SheetSessions.ts', tests: ['tests/presentation-sheet-sessions.test.mjs', 'tests/protocol-bfs-model-check.test.mjs'] },
  { file: 'entry/src/main/ets/application/SequenceService.ts', tests: ['tests/sequence-service.test.mjs'] },
  { file: 'entry/src/main/ets/application/BackupService.ts', tests: ['tests/backup-service.test.mjs', 'tests/system-backup.test.mjs'] },
  { file: 'entry/src/main/ets/application/TaskService.ts', tests: ['tests/task-service.test.mjs'] },
  { file: 'entry/src/main/ets/application/DailyRecordService.ts', tests: ['tests/daily-record-service.test.mjs'] },
];

const OPERATOR_MUTATIONS = new Map([
  [ts.SyntaxKind.LessThanToken, '<='],
  [ts.SyntaxKind.LessThanEqualsToken, '<'],
  [ts.SyntaxKind.GreaterThanToken, '>='],
  [ts.SyntaxKind.GreaterThanEqualsToken, '>'],
  [ts.SyntaxKind.EqualsEqualsEqualsToken, '!=='],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, '==='],
  [ts.SyntaxKind.AmpersandAmpersandToken, '||'],
  [ts.SyntaxKind.BarBarToken, '&&'],
]);

function collectMutants(filePath, source, maxMutants) {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const all = [];

  function visit(node) {
    if (ts.isBinaryExpression(node)) {
      const rep = OPERATOR_MUTATIONS.get(node.operatorToken.kind);
      if (rep) {
        const start = node.operatorToken.getStart(sf);
        const end = node.operatorToken.getEnd();
        const orig = source.slice(start, end);
        const line = sf.getLineAndCharacterOfPosition(start).line + 1;
        all.push({
          line,
          desc: `${orig} -> ${rep}`,
          mutated: source.slice(0, start) + rep + source.slice(end),
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (all.length <= maxMutants) return all;
  const picked = [];
  for (let i = 0; i < maxMutants; i++) {
    picked.push(all[Math.floor((i * all.length) / maxMutants)]);
  }
  return picked;
}

const PRELOAD_HOOK = `
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const targetPath = resolve(process.env.NIANJI_MUTANT_FILE);
const samePath = p => process.platform === 'win32' ? resolve(p).toLowerCase() === targetPath.toLowerCase() : resolve(p) === targetPath;
const mutantJs = readFileSync(process.env.NIANJI_MUTANT_TMP_JS, 'utf8');
registerHooks({
  load(url, context, next) {
    const clean = url.split('?')[0];
    if (clean.startsWith('file:') && samePath(fileURLToPath(clean))) {
      return { format: 'module', shortCircuit: true, source: mutantJs };
    }
    return next(url, context);
  },
});
`;

const PRELOAD_URL = 'data:text/javascript,' + encodeURIComponent(PRELOAD_HOOK);

function transpileMutant(source, filePath) {
  const res = ts.transpileModule(source, {
    fileName: filePath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Remove,
      verbatimModuleSyntax: false,
    },
  });
  return res.outputText;
}

function verifyBaseline(target) {
  const res = spawnSync(
    process.execPath,
    ['--no-warnings', '--import', './tests/register-ets.mjs', '--test', '--test-timeout=15000', ...target.tests],
    { cwd: ROOT, encoding: 'utf8', timeout: 25000 },
  );
  if (res.error || res.status !== 0) {
    console.error(`[mutation] BASELINE PREFLIGHT FAILED for ${target.file}:`);
    if (res.error) console.error(res.error);
    console.error(res.stdout || '');
    console.error(res.stderr || '');
    throw new Error(`BASELINE_PREFLIGHT_FAILED: ${target.file}`);
  }
}

function runMutant(absFile, mutantSource, testFiles, scratchDir) {
  const tmpJs = join(scratchDir, 'mutant.mjs');
  writeFileSync(tmpJs, transpileMutant(mutantSource, absFile), 'utf8');

  const res = spawnSync(
    process.execPath,
    ['--no-warnings', '--import', './tests/register-ets.mjs', '--import', PRELOAD_URL, '--test', '--test-timeout=12000', ...testFiles],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 18000,
      env: {
        ...process.env,
        NIANJI_MUTANT_FILE: absFile,
        NIANJI_MUTANT_TMP_JS: tmpJs,
      },
    },
  );
  if (res.error) {
    if (res.error.code === 'ETIMEDOUT') return 'timeout-killed';
    throw new Error(`Mutant execution harness error: ${res.error.message}`);
  }
  if (res.signal) return 'timeout-killed';
  return res.status === 0 ? 'survived' : 'killed';
}

function parseNumberFlag(name, raw, min, max) {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n < min || n > max) {
    console.error(`[mutation] Invalid value for ${name}: "${raw ?? ''}" (expected number in [${min}, ${max}])`);
    process.exit(2);
  }
  return n;
}

function main() {
  const args = process.argv.slice(2);
  let filter = '';
  let maxPerFile = 10;
  let minOverall = DEFAULT_MIN_OVERALL_PCT;
  let minFile = DEFAULT_MIN_FILE_PCT;
  let hasExplicitMinOverall = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file') {
      if (!args[i + 1]) { console.error('[mutation] Missing value for --file'); process.exit(2); }
      filter = args[++i];
    } else if (args[i] === '--max') {
      maxPerFile = Math.floor(parseNumberFlag('--max', args[++i], 1, 1000));
    } else if (args[i] === '--min-overall') {
      minOverall = parseNumberFlag('--min-overall', args[++i], 0, 100);
      hasExplicitMinOverall = true;
    } else if (args[i] === '--min-file') {
      minFile = parseNumberFlag('--min-file', args[++i], 0, 100);
    } else {
      console.error(`[mutation] Unknown argument: ${args[i]}`);
      process.exit(2);
    }
  }
  const selected = filter ? TARGETS.filter(t => t.file.includes(filter)) : TARGETS;
  if (selected.length === 0) {
    console.error(`No mutation target matched "${filter}"`);
    process.exit(2);
  }
  const effectiveMinOverall = (filter && !hasExplicitMinOverall) ? minFile : minOverall;

  const scratchDir = mkdtempSync(join(tmpdir(), 'nianji-mutation-'));
  let totalMutants = 0;
  let totalKilled = 0;
  const survivors = [];
  const underThresholdFiles = [];
  let baselineFailed = false;

  try {
    for (const target of selected) {
      try {
        verifyBaseline(target);
      } catch {
        baselineFailed = true;
        break;
      }

      const absFile = resolve(ROOT, target.file);
      const source = readFileSync(absFile, 'utf8');
      const mutants = collectMutants(absFile, source, maxPerFile);
      let killed = 0;
      const fileSurvivors = [];
      for (const m of mutants) {
        totalMutants += 1;
        const verdict = runMutant(absFile, m.mutated, target.tests, scratchDir);
        if (verdict === 'survived') {
          fileSurvivors.push(m);
          survivors.push({ file: target.file, line: m.line, desc: m.desc });
        } else {
          killed += 1;
          totalKilled += 1;
        }
      }
      const pct = mutants.length ? (killed / mutants.length) * 100 : 100;
      console.log(`[mutation] ${target.file}: ${killed}/${mutants.length} killed (${Math.round(pct)}%)`);
      for (const s of fileSurvivors) {
        console.log(`   SURVIVED L${s.line}: ${s.desc}`);
      }
      if (pct < minFile) {
        underThresholdFiles.push({ file: target.file, pct: pct.toFixed(1) });
      }
    }
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }
  if (baselineFailed) process.exit(1);
  const overallNum = totalMutants ? (totalKilled / totalMutants) * 100 : 100;
  const overall = overallNum.toFixed(1);
  console.log(`\n[mutation] TOTAL: ${totalKilled}/${totalMutants} killed (${overall}%), ${survivors.length} survived (threshold: overall>=${effectiveMinOverall}%, file>=${minFile}%)`);
  if (overallNum < effectiveMinOverall || underThresholdFiles.length > 0) {
    if (overallNum < effectiveMinOverall) {
      console.error(`[mutation] FAIL: overall kill rate ${overall}% < ${effectiveMinOverall}%`);
    }
    for (const bad of underThresholdFiles) {
      console.error(`[mutation] FAIL: ${bad.file} kill rate ${bad.pct}% < ${minFile}%`);
    }
    process.exit(1);
  }
}

main();
