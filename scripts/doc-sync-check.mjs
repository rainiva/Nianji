import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  evaluateHighLeverage,
  formatHighLeverageGitNotice,
  formatHighLeverageStopReason,
  isProductionSourcePath,
  normalizePath,
  readGitStagedPaths,
  readGitStagedProdAddedLines,
  readStdinText,
  resolveActiveRepoRoot,
  summarizeFiles,
} from './high-leverage-check.mjs';

export { normalizePath, resolveActiveRepoRoot };

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');

const WRITE_TOOLS = new Set([
  'edit_file',
  'write_file',
  'replace_file_content',
  'multi_replace_file_content',
  'write_to_file',
  'create_file',
]);

export const DOC_SYNC_RULES = [
  {
    id: 'architecture-contract',
    matches: path =>
      path === 'entry/src/main/ets/domain/Schema.ts' ||
      path === 'entry/src/main/module.json5' ||
      path === 'entry/oh-package.json5' ||
      path === 'AppScope/app.json5' ||
      path === 'android/settings.gradle.kts' ||
      path === 'android/app/src/main/AndroidManifest.xml' ||
      /^android\/core-domain\/src\/main\/.+\/Schema\.kt$/.test(path) ||
      /^build-profile[^/]*\.json5$/.test(path),
    docs: ['ARCHITECTURE.md', 'docs/technical-design.md'],
    summary: '数据库结构、跨端模块边界或清单有改动，请核对 ARCHITECTURE.md 与 docs/technical-design.md',
  },
  {
    id: 'design-source',
    matches: path =>
      path === 'scripts/design-tokens.mjs' ||
      path === 'docs/design/design.css' ||
      path.startsWith('entry/src/main/resources/base/element/') ||
      path.startsWith('entry/src/main/resources/dark/element/') ||
      path.endsWith('/NianjiColors.kt'),
    docs: ['docs/design/README.md', 'docs/design/design.css'],
    summary: '视觉令牌或色值资源有改动，请确认真源 docs/design/design.css 已同步且已运行 scripts/design-tokens.mjs',
  },
  {
    id: 'tooling-hooks',
    matches: path =>
      (path.startsWith('scripts/') && path !== 'scripts/design-tokens.mjs') ||
      path.startsWith('.githooks/') ||
      path.startsWith('.agents/') ||
      path.startsWith('hvigor/') ||
      path === 'hvigorfile.ts' ||
      path === 'oh-package.json5',
    docs: ['README.md', 'AGENTS.md'],
    summary: '脚本、构建或钩子配置有改动，请核对 README.md 或 AGENTS.md（命令、环境或门禁说明）',
  },
];

export function validateDocSyncRules(repoRoot = DEFAULT_REPO_ROOT, rules = DOC_SYNC_RULES) {
  const problems = [];
  for (const rule of rules) {
    if (!Array.isArray(rule.docs) || rule.docs.length === 0) {
      problems.push(`${rule.id}: rule has no target docs`);
      continue;
    }
    for (const doc of rule.docs) {
      if (!existsSync(join(repoRoot, doc))) {
        problems.push(`${rule.id}: target doc missing (${doc})`);
      }
    }
  }
  return problems;
}

export function evaluateDocSync(rawPaths, repoRoot = '') {
  const normalized = [];
  const seen = new Set();
  for (const raw of rawPaths) {
    const path = normalizePath(raw, repoRoot);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    normalized.push(path);
  }

  const reminders = [];
  for (const rule of DOC_SYNC_RULES) {
    const matchedFiles = normalized.filter(rule.matches);
    if (matchedFiles.length === 0) continue;
    const hasDocUpdate = rule.docs.some(doc => seen.has(doc));
    if (hasDocUpdate) continue;
    reminders.push({
      id: rule.id,
      summary: rule.summary,
      matchedFiles,
      suggestedDocs: rule.docs,
    });
  }
  return reminders;
}

function parseTranscriptEntries(transcriptText) {
  const entries = [];
  for (const line of String(transcriptText ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try { entries.push(JSON.parse(trimmed)); }
    catch { /* ignore malformed lines */ }
  }
  return entries;
}

function latestUserTurnStart(entries) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.type === 'USER_INPUT') return i + 1;
  }
  return 0;
}

function countLines(text) {
  if (typeof text !== 'string' || text.length === 0) return 0;
  return text.split(/\r?\n/).length;
}

export function extractTurnEditedFiles(transcriptText, repoRoot = DEFAULT_REPO_ROOT) {
  const entries = parseTranscriptEntries(transcriptText);
  const startIndex = latestUserTurnStart(entries);

  const edited = [];
  const seen = new Set();
  for (let i = startIndex; i < entries.length; i += 1) {
    const toolCalls = entries[i]?.tool_calls;
    if (!Array.isArray(toolCalls)) continue;
    for (const call of toolCalls) {
      if (!WRITE_TOOLS.has(call?.name)) continue;
      const args = call?.args;
      if (!args || typeof args !== 'object') continue;
      const candidate = args.Path ?? args.TargetFile ?? args.path ?? args.file_path;
      const normalized = normalizePath(candidate, repoRoot);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      edited.push(normalized);
    }
  }
  return edited;
}

export function extractTurnProdAddedLines(transcriptText, repoRoot = DEFAULT_REPO_ROOT) {
  const entries = parseTranscriptEntries(transcriptText);
  const startIndex = latestUserTurnStart(entries);
  let total = 0;

  for (let i = startIndex; i < entries.length; i += 1) {
    const toolCalls = entries[i]?.tool_calls;
    if (!Array.isArray(toolCalls)) continue;
    for (const call of toolCalls) {
      if (!WRITE_TOOLS.has(call?.name)) continue;
      const args = call?.args;
      if (!args || typeof args !== 'object') continue;
      const candidate = args.Path ?? args.TargetFile ?? args.path ?? args.file_path;
      const normalized = normalizePath(candidate, repoRoot);
      if (!normalized || !isProductionSourcePath(normalized)) continue;

      if (typeof args.Content === 'string') {
        total += countLines(args.Content);
      } else if (typeof args.Replacement === 'string') {
        const delta = countLines(args.Replacement) - countLines(args.Target ?? '');
        if (delta > 0) total += delta;
      } else if (Array.isArray(args.Edits)) {
        for (const edit of args.Edits) {
          if (!edit || typeof edit !== 'object') continue;
          const delta = countLines(edit.Replacement ?? '') - countLines(edit.Target ?? '');
          if (delta > 0) total += delta;
        }
      }
    }
  }
  return total;
}

export function hasPriorStopReminderInTurn(transcriptText) {
  const entries = parseTranscriptEntries(transcriptText);
  const startIndex = latestUserTurnStart(entries);
  for (let i = startIndex; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry?.type !== 'SYSTEM_MESSAGE') continue;
    const text = String(entry.content ?? entry.text ?? '');
    if (text.includes('Stop hook blocked termination:') &&
        (text.includes('【文档同步提醒】') || text.includes('【高杠杆自检提醒】'))) {
      return true;
    }
  }
  return false;
}

export function formatStopReason(reminders) {
  return [
    '【文档同步提醒】本轮修改涉及慢变量契约或工具链，但对应活文档尚未在本轮核对更新：',
    ...reminders.map(item => `- ${item.summary}（涉及：${summarizeFiles(item.matchedFiles)}）`),
    '请核对 ARCHITECTURE.md / docs/technical-design.md / docs/design/README.md / README.md / AGENTS.md：确需同步的请立即更新；若未改变对外契约，在回复中简短说明即可结束。',
  ].join('\n');
}

export function formatGitNotice(reminders) {
  return [
    '[doc-sync] 轻量提醒（不阻断提交）：本次暂存变更涉及慢变量契约或工具链，但未包含对应活文档更新：',
    ...reminders.map(item => `  - ${item.summary}（涉及：${summarizeFiles(item.matchedFiles)}）`),
    '  若未改变对外契约或命令，可忽略本提示。',
  ].join('\n');
}

export function handleStopHook(payload, options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;
  const readTranscript = options.readTranscript ?? (filePath => readFileSync(filePath, 'utf8'));

  if (!payload || typeof payload !== 'object') return {};
  if (payload.continuationActive) return {};
  if (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') return {};
  if (payload.fullyIdle === false) return {};
  if (!payload.transcriptPath) return {};

  let transcriptText;
  try { transcriptText = readTranscript(payload.transcriptPath); }
  catch { return {}; }

  if (hasPriorStopReminderInTurn(transcriptText)) return {};

  const editedFiles = extractTurnEditedFiles(transcriptText, repoRoot);
  if (editedFiles.length === 0) return {};

  const docReminders = evaluateDocSync(editedFiles, repoRoot);
  const addedLines = typeof options.addedLines === 'number'
    ? options.addedLines
    : extractTurnProdAddedLines(transcriptText, repoRoot);
  const hlReminders = evaluateHighLeverage(editedFiles, { repoRoot, addedLines });

  const sections = [];
  if (docReminders.length > 0) sections.push(formatStopReason(docReminders));
  if (hlReminders.length > 0) sections.push(formatHighLeverageStopReason(hlReminders));
  if (sections.length === 0) return {};

  return {
    decision: 'continue',
    reason: sections.join('\n\n'),
  };
}

function main() {
  const mode = process.argv[2] ?? '--git-staged';
  const activeRoot = process.argv[3] ? resolve(process.argv[3]) : resolveActiveRepoRoot(process.cwd(), DEFAULT_REPO_ROOT);
  const brokenRules = validateDocSyncRules(activeRoot);
  if (brokenRules.length > 0) {
    process.stderr.write(`[doc-sync] 警告：规则配置指向缺失活文档：${brokenRules.join('; ')}\n`);
  }
  if (mode === '--hook-stop') {
    const raw = readStdinText();
    let payload = null;
    try { payload = raw.trim() ? JSON.parse(raw) : null; }
    catch { payload = null; }
    const out = handleStopHook(payload, { repoRoot: activeRoot });
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }

  const paths = (mode === '--staged-stdin' || mode === '--pre-commit-stdin')
    ? readStdinText().split(/\r?\n/).filter(Boolean)
    : readGitStagedPaths(activeRoot);

  const reminders = evaluateDocSync(paths, activeRoot);
  if (reminders.length > 0) {
    process.stderr.write(`${formatGitNotice(reminders)}\n`);
  }
  if (mode === '--pre-commit-stdin') {
    const addedLines = readGitStagedProdAddedLines(activeRoot, paths);
    const hlReminders = evaluateHighLeverage(paths, { repoRoot: activeRoot, addedLines });
    if (hlReminders.length > 0) {
      process.stderr.write(`${formatHighLeverageGitNotice(hlReminders)}\n`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
