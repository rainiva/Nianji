#!/usr/bin/env node
// CLI and filesystem boundary. Analysis/selection live in pure, separately testable modules.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDiff, parseCases } from './impact-source.mjs';
import { selectAffected, deviceEntries, countCases, runGroups } from './impact-select.mjs';
import { git } from './impact-git.mjs';
import { NEAR_FULL_RATIO } from './impact-map.mjs';
export { classifyPage, parseCases, changedLines, changedSymbols, layoutLines, importsOf, parseDiff } from './impact-source.mjs';
export { selectAffected, categoryOf, deviceEntries, countCases, runGroups, collapseReasons } from './impact-select.mjs';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const isTextPath = path => /\.(?:mjs|ts|ets|json|json5|md|ps1|txt|css|html)$/.test(path) || path.startsWith('.githooks/') || /^\.git(?:attributes|ignore)$/.test(path);

const SKIPPED_DIRS = ['.git', 'node_modules', 'oh_modules', 'build', '.hvigor', '_archive', '.idea'];

export function loadSources(root = ROOT) {
  // The file list comes from Git so ignored folders (such as a worktree under local/) are never read.
  const sources = {};
  const paths = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], root).split('\0').filter(Boolean);
  for (const path of paths) {
    if (path.split('/').some(segment => SKIPPED_DIRS.includes(segment))) continue;
    if (!isTextPath(path) || !existsSync(join(root, path))) continue;
    sources[path] = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(join(root, path)));
  }
  return sources;
}

export function gitChanges(base = 'HEAD', root = ROOT) {
  // Validate revision once; a missing old blob then means an added file, not an invalid base.
  git(['rev-parse', '--verify', `${base}^{commit}`], root);
  const tracked = git(['diff', '-w', '--no-renames', '--name-only', '-z', base, '--'], root).split('\0').filter(Boolean);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], root).split('\0').filter(Boolean);
  const oldPaths = new Set(git(['ls-tree', '-r', '--name-only', '-z', base], root).split('\0'));
  return [...new Set([...tracked, ...untracked])].sort().map(path => {
    // Binary assets are registered by path; their bytes do not enter source classification.
    const textual = isTextPath(path);
    const oldText = textual && oldPaths.has(path) ? git(['show', `${base}:${path}`], root) : '';
    const newText = textual && existsSync(join(root, path)) ? new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(join(root, path))) : '';
    // Non-source files (e.g. brand .py) have no text here, so line ranges from Git would point past it.
    const diff = !textual ? { removed: [], added: [] } : untracked.includes(path) || !existsSync(join(root, path))
      ? { removed: oldText ? oldText.split('\n').map((_, i) => i + 1) : [], added: newText ? newText.split('\n').map((_, i) => i + 1) : [] }
      : parseDiff(git(['diff', '-w', '-U0', '--no-color', '--no-renames', base, '--', path], root));
    return { path, oldText, newText, diff };
  });
}

export function deviceCommand(result) {
  const cases = [...result.deviceCases, ...result.shotCases];
  if (!cases.length) return '(none)';
  return `scripts/device-test.ps1 -Target <id> -Cases "${deviceEntries(cases.map(c => c.id)).join(',')}"`;
}

export function humanSummary(result) {
  const out = ['变更文件'];
  for (const f of result.files) out.push(`  ${f.path}: ${f.category}${f.kind ? ` / ${f.kind}` : ''}`);
  if (!result.files.length) out.push('  无');
  out.push('', '电脑端');
  out.push(...(result.nodeTests.length ? result.nodeTests.map(p => `  ${p}`) : ['  Node 测试: 无']));
  out.push(`  tsc: ${result.tsc ? '是' : '否'}`, `  compile main: ${result.compile.main ? '是' : '否'}`, `  compile test: ${result.compile.test ? '是' : '否'}`);
  out.push('', `设备用例 (${result.deviceCases.length})`);
  let suite = '';
  for (const c of result.deviceCases) {
    const [name, test] = c.id.split('#');
    if (suite !== name) { suite = name; out.push(`  ${suite}`); }
    out.push(`    ${test}: ${c.reasons.join('; ')}`);
  }
  if (!result.deviceCases.length) out.push('  无');
  out.push('', '截图（默认与最大字号，测试库）');
  out.push(...(result.shotCases.length ? result.shotCases.map(c => `  ${c.id}: ${c.reasons.join('; ')}`) : ['  无']));
  out.push(`  ${deviceCommand(result)}`);
  out.push('', `全量（存储底座）: ${result.full || '否'}`);
  if (result.nearFull) out.push(`提示: 已选择至少 ${NEAR_FULL_RATIO * 100}% 的设备用例，接近全量。`);
  if (result.files.some(f => f.category === 'brand')) out.push('品牌源稿只有 gen_logo.py 的缝宽由 presentation-lotus 核对；应用输出按页面/资源规则检查，字体清单按 font-coverage 检查。');
  return out.join('\n');
}

/** Windows PowerShell 5 decodes native pipes using its console code page. */
export function jsonSummary(result) {
  return JSON.stringify({ ...result, deviceCommand: deviceCommand(result) }, null, 2)
    .replace(/[\u007f-\uffff]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function main(args) {
  let base = 'HEAD', json = false, count, runs;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') json = true;
    else if (args[i] === '--base' && args[i + 1]) base = args[++i];
    else if (args[i] === '--count' && args[i + 1]) count = args[++i];
    else if (args[i] === '--runs' && args[i + 1]) runs = args[++i];
    else throw new Error(`Unknown or incomplete argument: ${args[i]}`);
  }
  const sources = loadSources();
  if (count !== undefined || runs !== undefined) {
    const cases = Object.entries(sources).filter(([p]) => /^entry\/src\/ohosTest\/ets\/test\/[^/]+\.test\.ets$/.test(p)).flatMap(([, t]) => parseCases(t));
    console.log(runs !== undefined ? runGroups(runs, cases).join('\n') : countCases(count, cases));
    return;
  }
  const result = selectAffected(gitChanges(base), sources);
  console.log(json ? jsonSummary(result) : humanSummary(result));
}

if (process.argv[1] && relative(ROOT, resolve(process.argv[1])).replaceAll('\\', '/') === 'scripts/affected.mjs') {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 2; }
}
