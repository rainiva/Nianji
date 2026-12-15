import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 只检查维护中的文档；_archive/ 是冻结的历史原稿，保留原有链接。
function maintainedDocs(root) {
  const walkMd = dir => {
    const abs = join(root, dir);
    if (!existsSync(abs)) return [];
    const out = [];
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) out.push(...walkMd(rel));
      else if (entry.name.endsWith('.md')) out.push(rel);
    }
    return out;
  };
  return ['AGENTS.md', 'ARCHITECTURE.md', 'CLAUDE.md', 'EXCEPTIONS.md', 'README.md', ...walkMd('docs')];
}

// GitHub 标题锚点：小写，去掉标点（含全角），空格变连字符，重复标题加 -1、-2。
function headingAnchors(text) {
  const anchors = new Set();
  const seen = new Map();
  for (const line of stripCode(text).split('\n')) {
    const match = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const base = match[1].toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
    const count = seen.get(base) ?? 0;
    anchors.add(count === 0 ? base : `${base}-${count}`);
    seen.set(base, count + 1);
  }
  return anchors;
}

function stripCode(text) {
  return text.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
}

function decodeStrict(bytes) {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function checkDocs(root, files) {
  const problems = [];
  const texts = new Map();
  const read = file => {
    if (!texts.has(file)) texts.set(file, decodeStrict(readFileSync(join(root, file))));
    return texts.get(file);
  };
  for (const file of files) {
    const bytes = readFileSync(join(root, file));
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) problems.push(`${file}: UTF-8 BOM`);
    let text;
    try { text = read(file); } catch { problems.push(`${file}: invalid UTF-8`); continue; }
    for (const [, target] of stripCode(text).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const [rawPath, rawAnchor] = target.split('#');
      const path = decodeURIComponent(rawPath);
      const resolved = path ? resolve(root, dirname(file), path) : resolve(root, file);
      if (relative(root, resolved).startsWith('..')) continue;
      if (!existsSync(resolved)) { problems.push(`${file}: missing ${target}`); continue; }
      if (rawAnchor === undefined || !resolved.endsWith('.md')) continue;
      const linked = relative(root, resolved).split(sep).join('/');
      let linkedText;
      try { linkedText = read(linked); } catch { continue; }
      if (!headingAnchors(linkedText).has(decodeURIComponent(rawAnchor).toLowerCase())) {
        problems.push(`${file}: missing anchor ${target}`);
      }
    }
  }
  return problems;
}

test('maintained documents have valid encoding, local links and anchors', () => {
  assert.deepEqual(checkDocs(ROOT, maintainedDocs(ROOT)), []);
});

test('the checker reports BOM, invalid UTF-8, missing files and missing anchors', () => {
  const root = mkdtempSync(join(tmpdir(), 'docs-check-'));
  try {
    writeFileSync(join(root, 'target.md'), '# 统计计算\n\n### P-12 日界时间\n\n## 目标、基线、开始日期与归档\n');
    writeFileSync(join(root, 'good.md'), '[a](target.md#统计计算) [b](target.md#p-12-日界时间) [c](target.md#目标基线开始日期与归档) [d](https://example.com/x) [e](../outside.md)\n');
    writeFileSync(join(root, 'bad.md'), '[a](missing.md) [b](target.md#不存在)\n`[c](ignored.md)`\n');
    writeFileSync(join(root, 'bom.md'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('# 标题\n')]));
    writeFileSync(join(root, 'broken.md'), Buffer.from([0x23, 0x20, 0xe4, 0xb8]));
    assert.deepEqual(checkDocs(root, ['good.md', 'target.md']), []);
    assert.deepEqual(checkDocs(root, ['bad.md', 'bom.md', 'broken.md']), [
      'bad.md: missing missing.md',
      'bad.md: missing anchor target.md#不存在',
      'bom.md: UTF-8 BOM',
      'broken.md: invalid UTF-8',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
