import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normPath, parseArkTs, ts, walkFiles } from './helpers/arkts-ast.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY_ETS = join(ROOT, 'entry/src/main/ets');

// Zero tolerance for platform or clock leaks in pure TS core (domain / application / presentation).
export const FROZEN_TS_PLATFORM_LEAKS = new Map([]);

export function findPureTsPlatformLeaks(fileRel, source) {
  const sf = parseArkTs(fileRel, source);
  const hits = [];
  const lineOf = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  function visit(node) {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (/\bohos\.[a-zA-Z0-9_.-]+/.test(node.text)) {
        hits.push(`${fileRel}:${lineOf(node)}: forbidden ohos.* protocol literal "${node.text}" in pure TS core`);
      }
      if (/file:\/\//i.test(node.text)) {
        hits.push(`${fileRel}:${lineOf(node)}: forbidden "file://" URI formatting/check in pure TS core`);
      }
    }
    if (ts.isRegularExpressionLiteral(node)) {
      if (/file:\\\/\\\//i.test(node.text)) {
        hits.push(`${fileRel}:${lineOf(node)}: forbidden file:// protocol regex in pure TS core`);
      }
      if (/\bohos\\\./i.test(node.text) || /\bohos\./i.test(node.text)) {
        hits.push(`${fileRel}:${lineOf(node)}: forbidden ohos.* regex in pure TS core`);
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Date' &&
      node.expression.name.text === 'now'
    ) {
      hits.push(`${fileRel}:${lineOf(node)}: direct Date.now() in pure TS core (inject Clock port)`);
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return hits;
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('pure TS core (domain, application, presentation) blocks ohos.*, file:// and Date.now() leaks with bidirectional ratchet', () => {
    const pureFiles = [
      ...walkFiles(join(ENTRY_ETS, 'domain'), /\.(?:ts|ets)$/),
      ...walkFiles(join(ENTRY_ETS, 'application'), /\.(?:ts|ets)$/),
      ...walkFiles(join(ENTRY_ETS, 'presentation'), /\.(?:ts|ets)$/),
    ];
    const seen = new Set();
    const errors = [];

    for (const file of pureFiles) {
      const rel = normPath(relative(ROOT, file));
      seen.add(rel);
      const hits = findPureTsPlatformLeaks(rel, readFileSync(file, 'utf8'));
      const cap = FROZEN_TS_PLATFORM_LEAKS.get(rel) ?? 0;
      if (hits.length > cap) {
        errors.push(`${rel}: platform leak count ${hits.length} exceeds ratchet ${cap}:\n  ${hits.join('\n  ')}`);
      } else if (FROZEN_TS_PLATFORM_LEAKS.has(rel) && hits.length < cap) {
        errors.push(`${rel}: platform leak count dropped to ${hits.length} below ratchet ${cap} — tighten FROZEN_TS_PLATFORM_LEAKS`);
      }
    }
    for (const key of FROZEN_TS_PLATFORM_LEAKS.keys()) {
      if (!seen.has(key)) errors.push(`stale FROZEN_TS_PLATFORM_LEAKS entry: ${key}`);
    }
    assert.deepEqual(errors, []);
  });

  test('platform neutrality guard catches synthetic leaks while ignoring comments (negative tests)', () => {
    const badTs = [
      "const action = 'ohos.want.action.viewData';",
      "const uri = 'file://' + path;",
      'const re = /ohos\\.want/i;',
      'const now = Date.now();',
    ].join('\n');
    const hits = findPureTsPlatformLeaks('entry/src/main/ets/application/Bad.ts', badTs);
    assert.equal(hits.length, 4);

    const cleanTs = [
      '// ohos.want.action.viewData and file:// and Date.now() in comments are ignored',
      'export function tick(clock: () => number): number { return clock(); }',
    ].join('\n');
    assert.deepEqual(findPureTsPlatformLeaks('entry/src/main/ets/application/Clean.ts', cleanTs), []);
  });
}
