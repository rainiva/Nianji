import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from '../scripts/impact-git.mjs';

// 提交钩子会把 GIT_DIR、GIT_INDEX_FILE 传给子进程；在工作树里提交时，下面的临时仓库曾因此把 init/add/commit
// 写进真实仓库（core.bare 被改成 true、分支上多出一个 base 提交）。帮助函数必须按给定目录找仓库。
test('git helper ignores repository variables inherited from a hook and works in the folder it is given', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-gitenv-'));
  const decoy = mkdtempSync(join(tmpdir(), 'nianji-gitenv-decoy-'));
  const saved = { GIT_DIR: process.env.GIT_DIR, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE, GIT_WORK_TREE: process.env.GIT_WORK_TREE };
  try {
    git(['init', '-q'], dir);
    process.env.GIT_DIR = join(decoy, 'git');
    process.env.GIT_INDEX_FILE = join(decoy, 'index');
    process.env.GIT_WORK_TREE = decoy;
    writeFileSync(join(dir, 'a.txt'), 'a\n');
    git(['add', '.'], dir);
    assert.equal(git(['ls-files'], dir).trim(), 'a.txt');
    assert.equal(existsSync(join(decoy, 'git')), false);
    assert.equal(existsSync(join(decoy, 'index')), false);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
    rmSync(decoy, { recursive: true, force: true });
  }
});
