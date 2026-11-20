import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from '../scripts/impact-git.mjs';
import { loadSources } from '../scripts/affected.mjs';

test('source loading follows Git: ignored folders such as a nested worktree are not read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-sources-'));
  try {
    const run = args => git(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], dir);
    run(['init', '-q']);
    mkdirSync(join(dir, '_archive'));
    writeFileSync(join(dir, '.gitignore'), '/local/\n');
    writeFileSync(join(dir, 'A.ts'), 'export const a = 1;\n');
    writeFileSync(join(dir, '_archive', 'Old.ts'), 'export const old = 1;\n');
    writeFileSync(join(dir, 'D.ts'), 'export const d = 1;\n');
    run(['add', '.']);
    run(['commit', '-q', '-m', 'base']);
    // 已提交又删掉的跳过；未提交的新文件读入；被忽略的目录（如嵌套的工作树）与 _archive 不读。
    rmSync(join(dir, 'D.ts'));
    writeFileSync(join(dir, 'B.ts'), 'export const b = 1;\n');
    mkdirSync(join(dir, 'local', 'copy'), { recursive: true });
    writeFileSync(join(dir, 'local', 'copy', 'C.ts'), 'export const c = 1;\n');
    assert.deepEqual(Object.keys(loadSources(dir)).sort(), ['.gitignore', 'A.ts', 'B.ts']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
