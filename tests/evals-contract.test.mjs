import test from 'node:test';
import assert from 'node:assert/strict';
import { runRuleEvals } from './evals/run-evals.mjs';

test('deterministic Rule-to-Guard Eval suite achieves 100% pass rate on all pushed-down guards', async () => {
  const report = await runRuleEvals();
  assert.ok(report.total >= 8, `expected at least 8 rule evals, got ${report.total}`);
  const failed = report.results.filter(r => !r.passed);
  assert.deepEqual(failed, [], `failed evals:\n${failed.map(f => `${f.id}: ${f.detail}`).join('\n')}`);
});
