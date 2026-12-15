import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');

export function resolveActiveRepoRoot(cwd = process.cwd(), fallbackRoot = DEFAULT_REPO_ROOT) {
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
    if (top) {
      const normalizedTop = resolve(top);
      if (existsSync(join(normalizedTop, 'scripts/doc-sync-check.mjs'))) return normalizedTop;
    }
  } catch {
    // Non-git cwd or git unavailable: fall back to script's own repository root.
  }
  return fallbackRoot;
}

export const DIFF_TRIM_LINE_THRESHOLD = 200;
export const DIFF_TRIM_FILE_THRESHOLD = 3;

function stripWrappedQuotes(value) {
  let text = String(value ?? '').trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed === 'string') text = parsed.trim();
    } catch {
      text = text.slice(1, -1).trim();
    }
  }
  return text;
}

function sanitizeRelPath(rel) {
  const collapsed = posix.normalize(rel.replace(/^\/+/, ''));
  if (!collapsed || collapsed === '.' || collapsed === '..' || collapsed.startsWith('../')) return '';
  return collapsed;
}

export function normalizePath(rawPath, repoRoot = '') {
  const cleaned = stripWrappedQuotes(rawPath).replaceAll('\\', '/');
  if (!cleaned) return '';

  const isAbsolute = /^[a-zA-Z]:\//.test(cleaned) || cleaned.startsWith('/');
  if (isAbsolute) {
    if (!repoRoot) return '';
    const normAbs = /^[a-zA-Z]:\//.test(cleaned)
      ? `${cleaned.slice(0, 2)}${posix.normalize(cleaned.slice(2))}`
      : posix.normalize(cleaned);
    const rawRoot = repoRoot.replaceAll('\\', '/').replace(/\/+$/, '');
    const rootSlash = /^[a-zA-Z]:\//.test(rawRoot)
      ? `${rawRoot.slice(0, 2)}${posix.normalize(rawRoot.slice(2))}`
      : posix.normalize(rawRoot);
    const lowerPath = normAbs.toLowerCase();
    const lowerPrefix = `${rootSlash.toLowerCase()}/`;
    if (lowerPath.startsWith(lowerPrefix)) {
      return sanitizeRelPath(normAbs.slice(lowerPrefix.length));
    }
    return '';
  }

  return sanitizeRelPath(cleaned.replace(/^\.\//, ''));
}

export function isProductionSourcePath(path) {
  return /^entry\/src\/main\/ets\/.+\.(?:ts|ets)$/i.test(path) ||
    /^android\/[^/]+\/src\/main\/.+\.(?:kt|java)$/i.test(path) ||
    /^server\/feedback\/[^/]+\.mjs$/i.test(path);
}

export function isCoreNonUiLogicPath(path) {
  return /^entry\/src\/main\/ets\/(?:domain|application|infrastructure|backupextability|formability)\/.+\.(?:ts|ets)$/i.test(path) ||
    /^android\/(?:core-domain|core-application|app\/src\/main\/kotlin\/[^/]+\/[^/]+\/[^/]+\/infrastructure)\/.+\.kt$/i.test(path) ||
    /^server\/feedback\/[^/]+\.mjs$/i.test(path);
}

export function isTestPath(path) {
  return /^tests\/.+\.test\.mjs$/.test(path) ||
    /^entry\/src\/ohosTest\/ets\/test\/.+\.test\.ets$/.test(path) ||
    /^android\/[^/]+\/src\/(?:test|androidTest)\/.+\.kt$/.test(path);
}

export function isL7AgentRulePath(path) {
  return /^(?:AGENTS|CLAUDE|GEMINI)\.md$/i.test(path) ||
    /^\.agents\/(?:rules|skills)(?:\/.+|\.json)$/i.test(path);
}

function isGuardOrTestPath(path) {
  return isTestPath(path) ||
    /^tests\/(?:helpers|evals)\/.+\.(?:mjs|json)$/.test(path) ||
    /^scripts\/.+\.(?:mjs|js|ps1)$/.test(path) ||
    /^\.githooks\/.+/.test(path);
}

export function isHighRiskInvariantPath(path) {
  if (!isProductionSourcePath(path)) return false;
  return /(?:^|\/)(?:Schema|DatabaseSetup|SerialDatabase|RdbDatabase|ReadOnlyRdbDatabase|BackupService|SystemBackup|SequenceService|TaskService|SheetSessions|LatestRead|SequenceSheetFlow|FreeSheetFlow|AndroidSqliteDatabase)\.(?:ts|ets|kt)$/.test(path);
}

export function summarizeFiles(files) {
  const sample = files.slice(0, 3).join('、');
  return files.length > 3 ? `${sample} 等 ${files.length} 个文件` : sample;
}

/**
 * Evaluates high-signal, non-blocking high-leverage & deterministic-first reminders.
 */
export function evaluateHighLeverage(rawPaths, options = {}) {
  const repoRoot = options.repoRoot ?? '';
  const addedLines = typeof options.addedLines === 'number' && Number.isFinite(options.addedLines)
    ? options.addedLines
    : 0;

  const normalized = [];
  const seen = new Set();
  for (const raw of rawPaths ?? []) {
    const p = normalizePath(raw, repoRoot);
    if (!p || seen.has(p)) continue;
    seen.add(p);
    normalized.push(p);
  }
  if (normalized.length === 0) return [];

  const prodFiles = normalized.filter(isProductionSourcePath);
  const l7RuleFiles = normalized.filter(isL7AgentRulePath);
  if (prodFiles.length === 0 && l7RuleFiles.length === 0) return [];

  const coreLogicFiles = prodFiles.filter(isCoreNonUiLogicPath);
  const hasTestChange = normalized.some(isTestPath);
  const hasGuardOrTestChange = normalized.some(isGuardOrTestPath);
  const highRiskFiles = prodFiles.filter(isHighRiskInvariantPath);

  const reminders = [];

  if (coreLogicFiles.length > 0 && !hasTestChange) {
    reminders.push({
      id: 'bug-to-property-test',
      title: '句 1（L1→L3 下沉与防假绿）',
      summary: '改动了核心逻辑但未同步变更测试：若属非纯视觉 Bug 修复，请核对能否下沉为类型约束 / AST 守卫 / 固定种子属性或事件交错测试，并确认回退修复后该测试会红',
      matchedFiles: coreLogicFiles,
    });
  }

  if (highRiskFiles.length > 0) {
    reminders.push({
      id: 'implicit-invariants',
      title: '句 2（L4/L5 机检与 Review Proof）',
      summary: '触及高危路径（Schema/事务/备份恢复/顺序并发/面板状态机）：请核对二阶故障表、并发 ≥2 入口前置 BFS/交错机检与关键运行时断言，按 Review Proof 交付可复现证据',
      matchedFiles: highRiskFiles,
    });
  }

  if (prodFiles.length >= DIFF_TRIM_FILE_THRESHOLD || addedLines >= DIFF_TRIM_LINE_THRESHOLD) {
    const scaleHint = addedLines >= DIFF_TRIM_LINE_THRESHOLD
      ? `生产源码新增约 ${addedLines} 行`
      : `触及 ${prodFiles.length} 个生产源码文件`;
    reminders.push({
      id: 'diff-trim-3b',
      title: '句 3B（L1 挤水分与旧范式清零）',
      summary: `${scaleHint}：请快速扫一遍本次新增抽象/中间态/分支有无可删薄的冗余，并确认被替代的旧路径、死代码与遗留 API 已在同任务物理删除`,
      matchedFiles: prodFiles,
    });
  }

  if (l7RuleFiles.length > 0 && !hasGuardOrTestChange) {
    reminders.push({
      id: 'l7-rule-pushdown',
      title: 'L7 规则极薄与下沉自检',
      summary: '改动了规则/技能文件但未同步补强 L1~L6 守卫或测试：请确认能否下沉为类型/AST 守卫/测试；确需留 L7 时保持极薄并评估实证收益',
      matchedFiles: l7RuleFiles,
    });
  }

  return reminders;
}

export function formatHighLeverageStopReason(reminders) {
  if (!reminders || reminders.length === 0) return '';
  return [
    '【高杠杆自检提醒】本轮改动命中以下高信号工程复核条件（仅提醒，如不适用简短说明即可结束）：',
    ...reminders.map(item => `- ${item.title}：${item.summary}（涉及：${summarizeFiles(item.matchedFiles)}）`),
  ].join('\n');
}

export function formatHighLeverageGitNotice(reminders) {
  if (!reminders || reminders.length === 0) return '';
  return [
    '[high-leverage] 轻量提醒（不阻断提交）：本次暂存改动命中以下复核信号：',
    ...reminders.map(item => `  - ${item.title}：${item.summary}（涉及：${summarizeFiles(item.matchedFiles)}）`),
    '  （如已核对或不适用请忽略。）',
  ].join('\n');
}

export function countProdAddedLinesFromNumstat(numstatText, allowedPaths = null) {
  let total = 0;
  for (const line of String(numstatText ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const added = Number(parts[0]);
    if (!Number.isFinite(added)) continue;
    const path = normalizePath(parts.slice(2).join('\t'));
    if (!isProductionSourcePath(path)) continue;
    if (allowedPaths && !allowedPaths.has(path)) continue;
    total += added;
  }
  return total;
}

export function readStdinText() {
  try { return readFileSync(0, 'utf8'); }
  catch { return ''; }
}

export function readGitStagedPaths(repoRoot) {
  try {
    const out = execFileSync(
      'git',
      ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--no-renames'],
      { cwd: repoRoot, encoding: 'utf8', timeout: 15000 },
    );
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

export function readGitStagedProdAddedLines(repoRoot, normalizedPaths) {
  try {
    const out = execFileSync(
      'git',
      ['-c', 'core.quotepath=false', 'diff', '--cached', '--numstat', '--no-renames'],
      { cwd: repoRoot, encoding: 'utf8', timeout: 15000 },
    );
    const allowed = new Set(normalizedPaths.map(p => normalizePath(p, repoRoot)));
    return countProdAddedLinesFromNumstat(out, allowed);
  } catch {
    return 0;
  }
}

function main() {
  const mode = process.argv[2] ?? '--git-staged';
  const repoRoot = process.argv[3] ? resolve(process.argv[3]) : resolveActiveRepoRoot(process.cwd(), DEFAULT_REPO_ROOT);
  const paths = mode === '--staged-stdin'
    ? readStdinText().split(/\r?\n/).filter(Boolean)
    : readGitStagedPaths(repoRoot);

  const addedLines = readGitStagedProdAddedLines(repoRoot, paths);
  const reminders = evaluateHighLeverage(paths, { addedLines });
  if (reminders.length > 0) {
    process.stderr.write(`${formatHighLeverageGitNotice(reminders)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
