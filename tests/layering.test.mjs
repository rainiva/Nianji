import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const studio = process.env.DEVECO_HOME ?? 'D:/Apps/DevEco Studio';
const ts = require(join(studio, 'sdk/default/openharmony/ets/build-tools/ets-loader/node_modules/typescript'));
const ETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'entry', 'src', 'main', 'ets');

const ALLOWED = {
  domain: ['domain'], application: ['domain', 'application'], presentation: ['domain', 'application', 'presentation'],
};
const PURE = new Set(['domain', 'application', 'presentation']);
const MAY_IMPORT_PAGES = new Set(['pages', 'entryability']);
// 桌面卡片在桌面进程里渲染，只取共用的字号与尺寸，不引用应用页面与组件。
const WIDGET_MAY_IMPORT = new Set(['pages/Theme']);

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (name.endsWith('.ts') || name.endsWith('.ets')) out.push(full);
  }
  return out;
}

function specifiers(file) {
  const parsed = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = [];
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) found.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0]) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return found;
}

export function layerViolations(root) {
  const problems = [];
  for (const file of sourceFiles(root)) {
    const name = relative(root, file).split(sep).join('/');
    const layer = name.split('/')[0];
    for (const spec of specifiers(file)) {
      if (!spec.startsWith('.')) {
        if (PURE.has(layer)) problems.push(`${name}: ${layer} imports platform module ${spec}`);
        continue;
      }
      const path = relative(root, resolve(dirname(file), spec)).split(sep).join('/');
      const target = path.split('/')[0];
      if (ALLOWED[layer] && !ALLOWED[layer].includes(target)) problems.push(`${name}: ${layer} imports ${target}`);
      const widgetShared = layer === 'widget' && WIDGET_MAY_IMPORT.has(path);
      if (target === 'pages' && !MAY_IMPORT_PAGES.has(layer) && !widgetShared) problems.push(`${name}: ${layer} imports pages`);
    }
  }
  return problems;
}

test('layers import only inward and pure layers stay platform-free', () => {
  assert.deepEqual(layerViolations(ETS), []);
});

test('the checker reports each kind of violation', () => {
  const root = mkdtempSync(join(tmpdir(), 'layering-'));
  try {
    for (const dir of ['domain', 'application', 'presentation', 'infrastructure', 'pages', 'widget', 'formability']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'widget', 'W.ets'), "import { FS } from '../pages/Theme';\nimport { L } from '../pages/today/LotusMark';\n");
    writeFileSync(join(root, 'formability', 'F.ets'), "import { P } from '../pages/P';\n");
    writeFileSync(join(root, 'presentation', 'V.ts'), "import { c } from '../infrastructure/C';\nimport { y } from '@kit.ArkUI';\n");
    writeFileSync(join(root, 'domain', 'A.ts'), "import { b } from '../application/B';\nimport { x } from '@kit.ArkUI';\n");
    writeFileSync(join(root, 'application', 'B.ts'), "import { c } from '../infrastructure/C';\nexport const b = 1;\n");
    writeFileSync(join(root, 'infrastructure', 'C.ets'), "import { P } from '../pages/P';\nexport const c = 1;\n");
    writeFileSync(join(root, 'pages', 'P.ets'), "import { a } from '../domain/A';\n");
    assert.deepEqual(layerViolations(root).sort(), [
      'application/B.ts: application imports infrastructure',
      'domain/A.ts: domain imports application',
      'domain/A.ts: domain imports platform module @kit.ArkUI',
      'formability/F.ets: formability imports pages',
      'infrastructure/C.ets: infrastructure imports pages',
      'presentation/V.ts: presentation imports infrastructure',
      'presentation/V.ts: presentation imports platform module @kit.ArkUI',
      'widget/W.ets: widget imports pages',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
