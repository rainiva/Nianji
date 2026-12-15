import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  LOC_MARGIN_FREEZE_LINES,
  resolveControlledLocLimit,
} from './architecture-ratchets.mjs';
import {
  collectProdTsGuardViolationsAst,
  collectTestGuardViolationsAst,
} from '../tests/helpers/arkts-ast.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = resolve(SCRIPT_DIR, '..');

const FORBIDDEN_EXACT_PATHS = new Set([
  'build-profile.json5',
  'build-profile.local.json5',
  'local.properties',
  'android/local.properties',
  'android/keystore.properties',
]);

const FORBIDDEN_SECRET_EXTENSIONS = new Set([
  '.p12', '.p7b', '.cer', '.csr', '.p8', '.jks', '.keystore', '.pem', '.key',
]);

const FORBIDDEN_BINARY_EXTENSIONS = new Set([
  '.hap', '.hsp', '.app', '.apk', '.aab', '.ipa', '.mp4', '.mov', '.avi', '.mkv',
  '.zip', '.tar', '.gz', '.7z', '.so', '.dll', '.exe',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts', '.ets', '.js', '.mjs', '.cjs', '.py', '.kt', '.kts', '.java', '.swift',
  '.xml', '.gradle', '.properties', '.toml', '.pro', '.json', '.json5', '.md', '.ps1', '.sh',
  '.txt', '.yml', '.yaml', '.svg', '.css', '.html',
]);

const PRODUCTION_PREFIXES = [
  'entry/src/main/ets/',
  'android/',
];

const STRICT_MAX_BYTES = 1 * 1024 * 1024;       // 1 MiB for app source & general assets
const FONT_SUBSET_MAX_BYTES = 5 * 1024 * 1024;  // 5 MiB for bundled WenKai subset .ttf
const GENERAL_MAX_BYTES = 3 * 1024 * 1024;      // 3 MiB for docs/brand assets

const SECRET_LINE_PATTERNS = [
  { name: 'private key header', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'signing password literal', re: /"(?:storePassword|keyPassword)"\s*:\s*"[^"]+"/ },
  { name: 'Android keystore password', re: /^\s*(?:storePassword|keyPassword)\s*=\s*\S+/ },
  { name: 'Alibaba Cloud AccessKey ID', re: /\bLTAI[A-Za-z0-9]{12,24}\b/ },
  { name: 'AWS AccessKey ID', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'API secret key (sk-)', re: /\bsk-(?:proj-)?[A-Za-z0-9]{20,}\b/ },
];

const PROD_LOCAL_ENV_PATTERNS = [
  { name: 'local Windows user path', re: /[A-Za-z]:\\Users\\[^\\\s'"]+/i },
  { name: 'local macOS user path', re: /\/Users\/[A-Za-z0-9._-]+\// },
  { name: 'LAN debug URL', re: /https?:\/\/(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?\b/i },
];

const CONFLICT_MARKER_RE = /^(?:<{7}(?: |$)|={7}$|>{7}(?: |$))/;

export function normalizeRepoPath(rawPath) {
  return String(rawPath ?? '').replaceAll('\\', '/').replace(/^\.\//, '');
}

function isProductionSource(path) {
  const lower = path.toLowerCase();
  if (lower.startsWith('entry/src/main/ets/') && /\.(?:ts|ets)$/.test(lower)) return true;
  if (/^android\/[^/]+\/src\/main\/.+\.(?:kt|java)$/.test(lower)) return true;
  return false;
}

function isTestFile(path) {
  const lower = path.toLowerCase();
  return /^tests\/(?:.+\.test\.mjs|helpers\/.+\.mjs)$/.test(lower) ||
    /^entry\/src\/ohostest\/ets\/test\/.+\.test\.ets$/.test(lower);
}

function isNoticeOrLicenseFile(path) {
  return /(?:^|\/)(?:OFL\.txt|.*-LICENSE\.txt|.*-NOTICE\.txt|LICENSE|NOTICE)$/i.test(path);
}

function isEnvSecretFile(path) {
  const base = (path.split('/').at(-1) ?? '').toLowerCase();
  if (base === '.env') return true;
  if (!base.startsWith('.env.')) return false;
  return !/\.(?:example|template|sample)$/i.test(base);
}

function isHookOrShellScript(path) {
  const lower = path.toLowerCase();
  return lower.startsWith('.githooks/') || lower.endsWith('.sh') || /(?:^|\/)gradlew$/.test(lower);
}

function isTextCheckedFile(path) {
  if (isHookOrShellScript(path)) return true;
  if (isNoticeOrLicenseFile(path)) return false;
  return TEXT_EXTENSIONS.has(extname(path).toLowerCase());
}

function maxBytesForPath(path) {
  const lower = path.toLowerCase();
  if (lower.endsWith('.ttf') && (lower.includes('/fonts/') || lower.includes('/font/'))) {
    return FONT_SUBSET_MAX_BYTES;
  }
  if (PRODUCTION_PREFIXES.some(prefix => lower.startsWith(prefix)) || lower.startsWith('entry/')) {
    return isNoticeOrLicenseFile(path) ? GENERAL_MAX_BYTES : STRICT_MAX_BYTES;
  }
  return GENERAL_MAX_BYTES;
}

export function checkStagedPathPolicy(path, sizeBytes) {
  const norm = normalizeRepoPath(path);
  const lower = norm.toLowerCase();
  const errors = [];
  if (FORBIDDEN_EXACT_PATHS.has(lower) || lower.startsWith('signing.local/') || isEnvSecretFile(norm)) {
    errors.push(`${norm}: 禁止提交本地签名/构建私有配置文件`);
  }
  if (lower.startsWith('.scratch/') || lower.startsWith('local/')) {
    errors.push(`${norm}: 禁止提交本地临时目录文件`);
  }
  const ext = extname(lower);
  if (FORBIDDEN_SECRET_EXTENSIONS.has(ext)) {
    errors.push(`${norm}: 禁止提交密钥或证书文件 (${ext})`);
  }
  if (FORBIDDEN_BINARY_EXTENSIONS.has(ext)) {
    errors.push(`${norm}: 禁止提交重型二进制或构建产物 (${ext})`);
  }
  if (typeof sizeBytes === 'number') {
    const limit = maxBytesForPath(norm);
    if (sizeBytes > limit) {
      const kb = (sizeBytes / 1024).toFixed(1);
      const limitKb = (limit / 1024).toFixed(0);
      errors.push(`${norm}: 暂存体积 ${kb} KB 超过上限 ${limitKb} KB，请压缩或移出仓库`);
    }
  }
  return errors;
}

export function checkFileBytesHygiene(path, buffer) {
  const norm = normalizeRepoPath(path);
  const errors = [];
  if (!isTextCheckedFile(norm)) return errors;
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    errors.push(`${norm}: 禁止包含 UTF-8 BOM 头`);
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    errors.push(`${norm}: 非法 UTF-8 编码字节`);
    return errors;
  }
  if (isHookOrShellScript(norm) && buffer.includes(0x0d)) {
    errors.push(`${norm}: Shell/Git 钩子必须使用 LF 行尾（检测到 CR/CRLF）`);
  }
  if (norm.toLowerCase().endsWith('.ps1')) {
    for (const byte of buffer) {
      if (byte >= 0x80) {
        errors.push(`${norm}: PowerShell 脚本必须仅包含 ASCII 字符（Windows PowerShell 5.1 编码要求）`);
        break;
      }
    }
  }
  return errors;
}

export function parseAddedLinesFromUnifiedDiff(diffText) {
  const added = [];
  let inHunk = false;
  let lineNo = 0;
  for (const rawLine of String(diffText ?? '').split(/\r?\n/)) {
    if (rawLine.startsWith('diff --git ')) {
      inHunk = false;
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine);
    if (hunk) {
      inHunk = true;
      lineNo = Number(hunk[1]);
      continue;
    }
    if (!inHunk) continue;
    if (rawLine.startsWith('+')) {
      added.push({ line: lineNo, text: rawLine.slice(1) });
      lineNo += 1;
    } else if (rawLine.startsWith(' ')) {
      lineNo += 1;
    }
  }
  return added;
}

function isCommentOnlyLine(text) {
  const trimmed = text.trim();
  return trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('#');
}

function formatAstGuardError(norm, line, violation) {
  const detail = violation.detail ?? violation.message;
  if (violation.kind === 'ts-suppression') {
    return `${norm}:${line}: 生产代码禁止新增类型检查逃生舱（${violation.directive}）`;
  }
  if (violation.kind === 'debugger') {
    return `${norm}:${line}: 生产代码禁止残留 debugger 语句`;
  }
  if (violation.kind === 'focus') {
    return `${norm}:${line}: 禁止提交聚焦测试（${detail}），会导致其余测试静默跳过`;
  }
  if (violation.kind === 'skip') {
    return `${norm}:${line}: 禁止新增无条件跳过测试（${detail}）`;
  }
  return `${norm}:${line}: 测试代码禁止使用非确定性随机源（${detail}），请改用固定种子 PRNG 保证可复现`;
}

export function checkAddedLines(path, addedLines, options = {}) {
  const norm = normalizeRepoPath(path);
  const lower = norm.toLowerCase();
  const errors = [];
  const skipSecretScan = isNoticeOrLicenseFile(norm);
  const prod = isProductionSource(norm);
  const isJsTsProd = prod && /\.(?:ts|ets)$/.test(lower);
  const testFile = isTestFile(norm);
  const fullSource = typeof options.fullSource === 'string' ? options.fullSource : null;

  for (const { line, text } of addedLines) {
    if (CONFLICT_MARKER_RE.test(text)) {
      errors.push(`${norm}:${line}: 检测到未解决的 Git 合并冲突标记`);
    }
    if (!skipSecretScan) {
      for (const { name, re } of SECRET_LINE_PATTERNS) {
        if (re.test(text)) {
          errors.push(`${norm}:${line}: 疑似硬编码敏感凭据（${name}）`);
        }
      }
    }
    if (prod && !isCommentOnlyLine(text)) {
      for (const { name, re } of PROD_LOCAL_ENV_PATTERNS) {
        if (re.test(text)) {
          errors.push(`${norm}:${line}: 生产代码禁止硬编码环境地址或本地路径（${name}）`);
        }
      }
    }
    if (fullSource === null) {
      if (isJsTsProd) {
        const trimmed = text.trim();
        const snippet = /^\*+(?:\s|$)/.test(trimmed) && !trimmed.startsWith('*/') ? `/*\n${text}\n*/` : text;
        for (const v of collectProdTsGuardViolationsAst(norm, snippet, { includeDebugger: true })) {
          errors.push(formatAstGuardError(norm, line, v));
        }
      }
      if (testFile) {
        for (const v of collectTestGuardViolationsAst(norm, text)) {
          errors.push(formatAstGuardError(norm, line, v));
        }
      }
    }
  }

  if (fullSource !== null && addedLines.length > 0) {
    const addedLineNos = new Set(addedLines.map(item => item.line));
    if (isJsTsProd) {
      for (const v of collectProdTsGuardViolationsAst(norm, fullSource, { includeDebugger: true })) {
        if (addedLineNos.has(v.line)) errors.push(formatAstGuardError(norm, v.line, v));
      }
    }
    if (testFile) {
      for (const v of collectTestGuardViolationsAst(norm, fullSource)) {
        if (addedLineNos.has(v.line)) errors.push(formatAstGuardError(norm, v.line, v));
      }
    }
  }
  return errors;
}

export function extractSchemaSignature(source) {
  const verMatch = /\b(?:export\s+const|const\s+val)\s+SCHEMA_VERSION(?:\s*:\s*(?:number|Int))?\s*=\s*(\d+)/.exec(source);
  const version = verMatch ? Number(verMatch[1]) : null;
  const ddlMatches = [];
  for (const re of [/`([\s\S]*?)`/g, /"""([\s\S]*?)"""/g, /'([^'\\]*(?:\\.[^'\\]*)*)'/g, /"([^"\\]*(?:\\.[^"\\]*)*)"/g]) {
    for (const m of source.matchAll(re)) {
      const normalized = m[1].replace(/\s+/g, ' ').trim();
      if (/^CREATE\s+(?:TABLE|INDEX)\b/i.test(normalized)) {
        ddlMatches.push(normalized);
      }
    }
  }
  return { version, statements: ddlMatches.sort() };
}

export function checkSchemaVersionBump(oldSource, newSource, fileRel = 'entry/src/main/ets/domain/Schema.ts') {
  if (!oldSource || !newSource) return [];
  const prev = extractSchemaSignature(oldSource);
  const next = extractSchemaSignature(newSource);
  if (prev.version === null) return [];
  if (next.version === null) {
    return [`${fileRel}: 缺少 SCHEMA_VERSION 数值定义`];
  }
  const ddlChanged = JSON.stringify(prev.statements) !== JSON.stringify(next.statements);
  if (ddlChanged && next.version <= prev.version) {
    return [
      `${fileRel}: CREATE TABLE/INDEX 结构已修改，但 SCHEMA_VERSION 未递增（仍为 ${next.version}），老用户升级将缺少迁移`,
    ];
  }
  return [];
}

export function checkLocMarginFreeze(
  path,
  oldSource,
  newSource,
  maxLoc = resolveControlledLocLimit(path),
  marginLines = LOC_MARGIN_FREEZE_LINES,
) {
  if (maxLoc === null || typeof newSource !== 'string') return [];
  const norm = normalizeRepoPath(path);
  const newLoc = newSource.split(/\r?\n/).length;
  if (typeof oldSource !== 'string') {
    const remaining = maxLoc - newLoc;
    if (remaining < marginLines) {
      return [
        `${norm}: 新增受控文件 ${newLoc} 行距 LOC 棘轮上限 ${maxLoc} 余量不足 ${marginLines} 行，请按变化轴拆分后再提交`,
      ];
    }
    return [];
  }
  const oldLoc = oldSource.split(/\r?\n/).length;
  const delta = newLoc - oldLoc;
  if (delta <= 0) return [];
  const remainingBefore = maxLoc - oldLoc;
  const remainingAfter = maxLoc - newLoc;
  if (remainingBefore < marginLines || remainingAfter < marginLines) {
    return [
      `${norm}: 受控文件距 LOC 棘轮上限 ${maxLoc} 余量不足 ${marginLines} 行` +
      `（原 ${oldLoc} → 现 ${newLoc}，净增 +${delta}），禁止净增行数，请先按变化轴做真拆解并下调棘轮`,
    ];
  }
  return [];
}

function gitRun(repoRoot, args, options = {}) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: repoRoot,
    encoding: options.encoding === undefined ? 'utf8' : options.encoding,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15000,
  });
}

function listStagedEntries(repoRoot) {
  const raw = gitRun(repoRoot, ['diff', '--cached', '--name-status', '--no-renames', '-z']);
  const tokens = raw.split('\0').filter(t => t.length > 0);
  const entries = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    entries.push({ status: tokens[i], path: tokens[i + 1] });
  }
  return entries;
}

function listStagedRenames(repoRoot) {
  const renames = new Map();
  let raw = '';
  try { raw = gitRun(repoRoot, ['diff', '--cached', '--name-status', '-M', '-z']); }
  catch { return renames; }
  const tokens = raw.split('\0').filter(t => t.length > 0);
  for (let i = 0; i < tokens.length;) {
    const status = tokens[i];
    if (/^[RC]\d*$/.test(status) && i + 2 < tokens.length) {
      renames.set(tokens[i + 2], tokens[i + 1]);
      i += 3;
    } else if (i + 1 < tokens.length) i += 2;
    else break;
  }
  return renames;
}

function readGitObject(repoRoot, spec) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', 'cat-file', '-p', spec], {
      cwd: repoRoot,
      encoding: null,
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 32 * 1024 * 1024,
      timeout: 15000,
    });
  } catch {
    return null;
  }
}

function readGitBlobSize(repoRoot, spec) {
  try {
    const n = Number(gitRun(repoRoot, ['cat-file', '-s', spec]).trim());
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function runFastGate(repoRoot = DEFAULT_REPO_ROOT) {
  const errors = [];

  try {
    gitRun(repoRoot, ['diff', '--cached', '--check']);
  } catch (err) {
    const detail = String(err?.stdout ?? err?.stderr ?? '').trim();
    const conflictLines = detail.split(/\r?\n/).filter(line => /leftover conflict marker/i.test(line));
    for (const line of conflictLines) errors.push(`git diff --check: ${line}`);
  }

  const entries = listStagedEntries(repoRoot);
  const renames = listStagedRenames(repoRoot);
  for (const { status, path } of entries) {
    if (status.startsWith('D')) continue;
    const norm = normalizeRepoPath(path);
    const size = readGitBlobSize(repoRoot, `:${path}`);
    errors.push(...checkStagedPathPolicy(norm, size));

    const content = readGitObject(repoRoot, `:${path}`);
    if (content) errors.push(...checkFileBytesHygiene(norm, content));

    if (isHookOrShellScript(norm)) {
      const worktreePath = join(repoRoot, path);
      try {
        if (existsSync(worktreePath) && lstatSync(worktreePath).isFile()) {
          const diskBuf = readFileSync(worktreePath);
          if (diskBuf.includes(0x0d) && !(content && content.includes(0x0d))) {
            errors.push(`${norm}: 工作区 Shell/Git 钩子包含 CRLF 行尾，Windows Git Bash 执行会失败（请转为 LF）`);
          }
        }
      } catch { /* ignore */ }
    }

    if (isTextCheckedFile(norm)) {
      let diffText = '';
      try { diffText = gitRun(repoRoot, ['diff', '--cached', '--no-ext-diff', '--no-textconv', '-U0', '--', path]); }
      catch { diffText = ''; }
      const fullSource = content ? content.toString('utf8') : undefined;
      errors.push(...checkAddedLines(norm, parseAddedLinesFromUnifiedDiff(diffText), { fullSource }));
    }

    if ((norm === 'entry/src/main/ets/domain/Schema.ts' || norm.endsWith('/Schema.kt')) && content) {
      const headBuf = readGitObject(repoRoot, `HEAD:${path}`);
      if (headBuf) {
        errors.push(...checkSchemaVersionBump(headBuf.toString('utf8'), content.toString('utf8'), norm));
      }
    }

    const locLimit = resolveControlledLocLimit(norm);
    if (locLimit !== null && content) {
      const prevPath = status.startsWith('A') ? renames.get(path) : path;
      const headBuf = prevPath ? readGitObject(repoRoot, `HEAD:${prevPath}`) : null;
      const effectiveLimit = prevPath && prevPath !== path
        ? Math.min(locLimit, resolveControlledLocLimit(normalizeRepoPath(prevPath)) ?? locLimit)
        : locLimit;
      errors.push(
        ...checkLocMarginFreeze(
          norm,
          headBuf ? headBuf.toString('utf8') : null,
          content.toString('utf8'),
          effectiveLimit,
        ),
      );
    }
  }

  return errors;
}

function main() {
  const repoRoot = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_REPO_ROOT;
  const errors = runFastGate(repoRoot);
  if (errors.length > 0) {
    process.stderr.write('pre-commit fast-gate 拦截到以下必须先处理的问题：\n');
    for (const err of errors) process.stderr.write(`  - ${err}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
