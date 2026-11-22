import { readFileSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SCRIPT), '../..');
const allow = () => ({ decision: null, reason: '' });
const deny = reason => ({ decision: 'deny', reason });
const fullRunReason = '全量设备测试需审批，先逐条选定用例并用 -Cases 定向；规则见 docs/quality.md 最小充分回归。';

// Keep quoted paths together; evaluate each pipeline/chain member independently so
// flags on a later command cannot authorize an earlier destructive invocation.
function commands(raw) {
  const result = [[]];
  for (const token of raw.match(/"[^"]*"|'[^']*'|&&|[;|\r\n]|[^\s;|&]+|&/g) ?? []) {
    if (/^(?:&&|[;|\r\n])$/.test(token)) result.push([]);
    else result.at(-1).push(token.replace(/^(['"])(.*)\1$/, '$2'));
  }
  return result.filter(tokens => tokens.length);
}

function archiveWrite(tokens) {
  const text = tokens.join(' ');
  if (!/_archive/i.test(text)) return false;
  const archive = path => /(?:^|[\\/])_archive(?:[\\/]|$)/i.test(path);
  if (/>>?\s*[^\r\n>]*_archive/i.test(text)) return true;
  if (/^(?:cat|grep|ls|Get-Content|git\s+log)\b/i.test(text)) return false;
  if (/\b(?:sed\s+-i\b|rm\s|mv\s|tee\s|Set-Content\b|Add-Content\b|Out-File\b|Remove-Item\b|Move-Item\b|New-Item\b|git\s+(?:rm|mv)\b)/i.test(text)) return true;
  if (/\bcp\s/i.test(text) && archive(tokens.at(-1))) return true;
  const destination = tokens.findIndex(token => /^-Destination$/i.test(token));
  return /\bCopy-Item\b/i.test(text) && destination >= 0 && archive(tokens[destination + 1] ?? '');
}

function hdcSubcommandArgs(tokens, hdcIndex) {
  let i = hdcIndex + 1;
  while (i < tokens.length && tokens[i].startsWith('-')) {
    if (/^-(?:t|l|s|p)$/i.test(tokens[i])) i += 2;
    else i += 1;
  }
  return tokens.slice(i).join(' ');
}

function hasNonEmptyCases(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (/^-Cases$/i.test(tokens[i])) {
      const value = (tokens[i + 1] ?? '').trim();
      if (value.length > 0 && !value.startsWith('-')) return true;
    } else if (/^-Cases:/i.test(tokens[i])) {
      const value = tokens[i].slice('-Cases:'.length).replace(/^(['"])(.*)\1$/, '$2').trim();
      if (value.length > 0) return true;
    }
  }
  return false;
}

/** Inspect raw shell text only; never execute or expand variables from a hook. */
export function checkShell(command) {
  let result = allow();
  for (const tokens of commands(command)) {
    if (archiveWrite(tokens)) return deny('禁止写入冻结的 _archive/ 原稿；请在维护中的源码或文档目录修改。');
    const hdc = tokens.findIndex(token => /(?:^|[\\/])hdc(?:\.exe)?$/i.test(token) || /^\$hdc$/i.test(token));
    const args = hdc < 0 ? '' : hdcSubcommandArgs(tokens, hdc);
    if (/^uninstall\b/i.test(args) || /^shell\s+bm\s+(?:uninstall|clean)\b/i.test(args)) {
      return deny('禁止卸载应用或清除应用数据、缓存，手机保存着用户的真实修习记录；请使用 install -r 覆盖安装并保留数据，测试使用独立测试数据库。');
    }
    if (/^shell\b[\s\S]*\brm(?:\s|$)/i.test(args)) {
      return deny('禁止通过 hdc shell 执行 rm，可能删除真实修习记录；请使用只读检查，测试清理由测试数据库入口处理。');
    }
    if (/^file\s+send\b/i.test(args) && /^\/data\/(?:app|storage)(?:\/|$)/i.test(tokens.at(-1))) {
      return deny('禁止向 /data/app/ 或 /data/storage/ 发送文件并覆盖应用数据；请发送到 /data/local/tmp/，测试使用独立测试数据库。');
    }
    if (/^shell\s+aa\s+start\b/i.test(args) && /(?:^|\s)-b\s+com\.app\.nianji(?:\s|$)/i.test(args)
        && !/(?:^|\s)--ps\s+nianji\.uitestDatabase\s+nianji-uitest[^\s]*\.db(?:\s|$)/i.test(args)) {
      result = { decision: 'ask', reason: '手工检查必须使用测试数据库，请添加 --ps nianji.uitestDatabase nianji-uitest-manual.db；只有用户明确要求打开真实数据时才可批准。' };
    }
    if ((tokens.some(token => /(?:^|[\\/])device-test\.ps1$/i.test(token)) && !hasNonEmptyCases(tokens))
        || (/^shell\s+aa\s+test\b/i.test(args) && !/(?:^|\s)-s\s+class(?:\s|$)/i.test(args))) {
      result = { decision: 'ask', reason: fullRunReason };
    }
  }
  return result;
}

function projectPath(filePath, cwd = ROOT) {
  return resolve(cwd.replace(/[\\/]/g, sep), filePath.replace(/[\\/]/g, sep));
}

function inside(path, directory) {
  if (process.platform === 'win32') {
    path = path.toLowerCase();
    directory = directory.toLowerCase();
  }
  return path === directory || path.startsWith(directory + sep);
}

/** Resolve the tool's path against its cwd, protecting the project archive only. */
export function checkWritePath(filePath, cwd = ROOT) {
  return inside(projectPath(filePath, cwd), resolve(ROOT, '_archive'))
    ? deny('禁止修改冻结的 _archive/ 原稿；请在维护中的源码或文档目录编辑副本。') : allow();
}

const textExtensions = new Set('.ets .ts .mjs .js .cjs .json .json5 .md .ps1 .sh .txt .html .css .py .yml .yaml .gitattributes .gitignore'.split(' '));

function encodingFailure(filePath, bytes, offset, problem) {
  const prefix = new TextDecoder('utf-8').decode(bytes.subarray(0, offset));
  const lines = prefix.split('\n');
  return { decision: 'block', reason: `${filePath}：第${lines.length}行，第${Array.from(lines.at(-1)).length + 1}列${problem}；请精确修复为 UTF-8 无 BOM，.ps1 必须仅含 ASCII。` };
}

/** Validate bytes without reading or rewriting files; columns count Unicode characters. */
export function checkEncoding(filePath, buffer) {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const extension = extname(normalized) || normalized.split('/').at(-1);
  if (!textExtensions.has(extension) && !/(?:^|\/)\.githooks\//.test(normalized)) return allow();
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return encodingFailure(filePath, buffer, 0, '存在 UTF-8 BOM');
  }
  let invalid = buffer.length;
  try { new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch {
    // Streaming decoding locates the start of the first malformed sequence,
    // including an incomplete sequence at EOF; no replacement-text guesswork.
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let start = 0;
    try {
      for (let i = 0; i < buffer.length; i++) {
        if (decoder.decode(buffer.subarray(i, i + 1), { stream: true })) start = i + 1;
      }
      decoder.decode();
    } catch { invalid = start; }
  }
  const nonAscii = extension === '.ps1' ? buffer.findIndex(byte => byte > 0x7f) : -1;
  if (nonAscii >= 0 && nonAscii <= invalid) return encodingFailure(filePath, buffer, nonAscii, '含非 ASCII 字节');
  return invalid < buffer.length ? encodingFailure(filePath, buffer, invalid, '存在无效 UTF-8') : allow();
}

function run(mode, input) {
  const { tool_name: tool, tool_input: data = {}, cwd = ROOT } = input;
  let result = allow();
  if (mode === 'pre-shell' && ['Bash', 'PowerShell'].includes(tool)) result = checkShell(data.command ?? '');
  if (mode === 'pre-write' && ['Edit', 'Write', 'NotebookEdit'].includes(tool)) {
    result = checkWritePath(data.file_path ?? data.notebook_path ?? '', cwd);
  }
  if (mode === 'post-write' && ['Edit', 'Write'].includes(tool) && data.file_path) {
    const path = projectPath(data.file_path, cwd);
    if (!inside(path, ROOT)) return;
    let bytes;
    try { bytes = readFileSync(path); }
    catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return;
      throw error;
    }
    result = checkEncoding(path, bytes);
    if (result.decision) return result;
  } else if (result.decision) {
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: result.decision, permissionDecisionReason: result.reason } };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === SCRIPT) {
  const output = run(process.argv[2], JSON.parse(readFileSync(0, 'utf8')));
  if (output) process.stdout.write(JSON.stringify(output));
}
