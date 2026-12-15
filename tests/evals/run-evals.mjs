#!/usr/bin/env node
/**
 * Deterministic Rule-to-Guard Eval Harness.
 *
 * Scores real regression scenarios directly against the repository's executable AST
 * guardrails to verify each pushed-down rule genuinely catches violations with zero
 * false positives on compliant code.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

export async function runRuleEvals() {
  const tasks = JSON.parse(readFileSync(join(HERE, 'tasks.json'), 'utf8'));
  const cache = new Map();
  let prodClassMethods = null;

  const loadGuard = async relPath => {
    if (!cache.has(relPath)) {
      const url = `${pathToFileURL(resolve(ROOT, relPath)).href}?guard-only=1`;
      cache.set(relPath, await import(url));
    }
    return cache.get(relPath);
  };

  const results = [];
  for (const task of tasks) {
    const mod = await loadGuard(task.guardModule);
    const fn = mod[task.guardFn];
    if (typeof fn !== 'function') {
      throw new Error(`Eval ${task.id}: guard function ${task.guardFn} not found in ${task.guardModule}`);
    }

    let badErrs;
    let goodErrs;
    if (task.mode === 'files-nonbi') {
      badErrs = fn([{ rel: task.fileRel, source: task.badSnippet }], undefined, false);
      goodErrs = fn([{ rel: task.fileRel, source: task.goodSnippet }], undefined, false);
    } else if (task.mode === 'files-global-nonbi') {
      badErrs = fn([{ rel: task.fileRel, source: task.badSnippet }], undefined, undefined, false);
      goodErrs = fn([{ rel: task.fileRel, source: task.goodSnippet }], undefined, undefined, false);
    } else if (task.mode === 'comment-hygiene') {
      badErrs = fn(task.fileRel, task.badSnippet, { activeLeases: new Map() });
      goodErrs = fn(task.fileRel, task.goodSnippet, { activeLeases: new Map() });
    } else if (task.guardFn === 'checkTestQuality') {
      if (!prodClassMethods) prodClassMethods = mod.collectProductionClassMethods(ROOT);
      badErrs = fn(task.fileRel, task.badSnippet, prodClassMethods);
      goodErrs = fn(task.fileRel, task.goodSnippet, prodClassMethods);
    } else {
      badErrs = fn(task.fileRel, task.badSnippet);
      goodErrs = fn(task.fileRel, task.goodSnippet);
    }

    const patterns = task.expectErrorPatterns ?? [];
    if (patterns.length === 0) {
      throw new Error(`Eval ${task.id}: must declare non-empty expectErrorPatterns`);
    }
    const missing = patterns.filter(p => !badErrs.some(e => new RegExp(p, 'i').test(e)));
    const badCaught = missing.length === 0;
    const goodClean = goodErrs.length === 0;
    let detail = `badErrs=${badErrs.length}, matched=${patterns.length - missing.length}/${patterns.length}, goodErrs=${goodErrs.length}`;
    if (missing.length > 0) detail += ` missing=[${missing.join(', ')}]`;

    results.push({
      id: task.id,
      ruleRef: task.ruleRef,
      passed: badCaught && goodClean,
      badCaught,
      goodClean,
      detail,
    });
  }

  const passed = results.filter(r => r.passed).length;
  return { total: results.length, passed, score: passed / Math.max(1, results.length), results };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await runRuleEvals();
  for (const r of report.results) {
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.id} (${r.ruleRef}) -> ${r.detail}`);
  }
  console.log(`\nDeterministic Guard Coverage Score: ${report.passed}/${report.total} (${Math.round(report.score * 100)}%)`);
  if (report.passed !== report.total) process.exit(1);
}
