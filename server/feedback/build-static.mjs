/**
 * 由唯一真源（site.mjs + form.mjs + rules.mjs + limits.mjs）生成 ESA Pages 静态目录 public/。
 * 每次打包或 ESA Pages 构建时运行 `node ./build-static.mjs`，确保静态产物永不漂移。
 */
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFeedbackPage, renderNotFoundPage } from './site.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(ROOT, 'public');
const STATIC_SCRIPTS = ['form.mjs', 'rules.mjs', 'limits.mjs'];

export function buildStaticAssets(outDir = OUT_DIR) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), renderFeedbackPage(), 'utf8');
  writeFileSync(join(outDir, '404.html'), renderNotFoundPage(), 'utf8');
  for (const name of STATIC_SCRIPTS) {
    copyFileSync(join(ROOT, name), join(outDir, name));
  }
  return outDir;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildStaticAssets();
}
