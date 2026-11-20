import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 提交钩子把这些变量传给子进程；留着它们，git 会无视 cwd 去改钩子所在的仓库（工作树里提交时曾把真实仓库改坏）。
const REPOSITORY_VARIABLES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX'];

function locatedByFolder() {
  const env = { ...process.env };
  for (const name of REPOSITORY_VARIABLES) delete env[name];
  return env;
}

/** File-backed stdout avoids Windows sandbox named-pipe restrictions; the repository is found from `root`. */
export function git(args, root = process.cwd()) {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-impact-'));
  const output = join(dir, 'stdout'), errors = join(dir, 'stderr');
  const stdout = openSync(output, 'w'), stderr = openSync(errors, 'w');
  try {
    try {
      execFileSync('git', args, { cwd: root, env: locatedByFolder(), stdio: ['ignore', stdout, stderr], windowsHide: true });
    } catch (error) {
      throw new Error(`git ${args[0]} failed: ${readFileSync(errors, 'utf8').trim() || error.message}`);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(output));
  } finally {
    closeSync(stdout); closeSync(stderr);
    rmSync(dir, { recursive: true, force: true });
  }
}
