import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** File-backed stdout avoids Windows sandbox named-pipe restrictions; Git remains read-only. */
export function git(args, root = process.cwd()) {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-impact-'));
  const output = join(dir, 'stdout'), errors = join(dir, 'stderr');
  const stdout = openSync(output, 'w'), stderr = openSync(errors, 'w');
  try {
    try {
      execFileSync('git', args, { cwd: root, stdio: ['ignore', stdout, stderr], windowsHide: true });
    } catch (error) {
      throw new Error(`git ${args[0]} failed: ${readFileSync(errors, 'utf8').trim() || error.message}`);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(output));
  } finally {
    closeSync(stdout); closeSync(stderr);
    rmSync(dir, { recursive: true, force: true });
  }
}
