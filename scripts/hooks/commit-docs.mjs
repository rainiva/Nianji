// 提交说明检查（git commit-msg 钩子调用）：改了代码却没改文档的提交，说明里须有一行“文档：……”，
// 写明已按 AGENTS.md 的文档对照表判断过（如“文档：无需更新”）。与写代码的是谁无关，git 层面一律检查。
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);

const CODE = /^(?:entry|android|server|scripts|tests|AppScope|hvigor|\.githooks|\.agents)\/|^[^/]+\.json5$|^hvigorfile\.ts$/;
const DOCS = /^docs\/|^[^/]+\.md$/;

/** 返回问题说明；没问题返回空串。 */
export function checkCommitMessage(stagedFiles, message) {
  if (/^(?:Merge|Revert|fixup!|squash!)/.test(message)) return '';
  if (!stagedFiles.some(file => CODE.test(file)) || stagedFiles.some(file => DOCS.test(file))) return '';
  const body = message.split('\n').filter(line => !line.startsWith('#'));
  if (body.some(line => /^文档：\S/.test(line))) return '';
  return '提交改了代码却没改文档：按 AGENTS.md 的文档对照表判断后，在提交说明里加一行“文档：无需更新”或“文档：已更新 某某”。';
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const message = readFileSync(process.argv[2], 'utf8');
  const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const problem = checkCommitMessage(staged, message);
  if (problem) {
    process.stderr.write(`commit-msg: ${problem}\n`);
    process.exit(1);
  }
}
