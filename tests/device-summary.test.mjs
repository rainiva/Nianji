import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeSummary } from '../scripts/device-summary.mjs';

const line = (run, failure, error, pass, ignore) =>
  `OHOS_REPORT_RESULT: stream=Tests run: ${run}, Failure: ${failure}, Error: ${error}, Pass: ${pass}, Ignore: ${ignore}`;

test('all expected cases passing is accepted', () => {
  assert.equal(judgeSummary(`noise\n${line(8, 0, 0, 8, 0)}\nTestFinished`, 8).ok, true);
});

test('ignored, missing, failed or erroring cases are refused', () => {
  assert.equal(judgeSummary(line(8, 0, 0, 0, 8), 8).ok, false);
  assert.equal(judgeSummary(line(1, 0, 0, 1, 0), 8).ok, false);
  assert.equal(judgeSummary(line(8, 1, 0, 7, 0), 8).ok, false);
  assert.equal(judgeSummary(line(8, 0, 1, 7, 0), 8).ok, false);
  assert.equal(judgeSummary('TestFinished-ResultCode: 0', 8).ok, false);
});

test('the last summary line decides', () => {
  assert.equal(judgeSummary(`${line(8, 0, 0, 8, 0)}\n${line(8, 1, 0, 7, 0)}`, 8).ok, false);
  assert.equal(judgeSummary(`${line(8, 1, 0, 7, 0)}\n${line(8, 0, 0, 8, 0)}`, 8).ok, true);
});

test('separate invocations aggregate their final summaries without hiding failures', () => {
  const runs = (...outputs) => outputs.map(output => `==> aa test invocation\n${output}`).join('\n');
  assert.equal(judgeSummary(runs(line(8, 0, 0, 8, 0), line(2, 0, 0, 2, 0)), 10).ok, true);
  assert.equal(judgeSummary(runs(line(8, 1, 0, 7, 0), line(2, 0, 0, 2, 0)), 10).ok, false);
  assert.equal(judgeSummary(runs(line(8, 0, 0, 8, 0), 'no summary'), 8).ok, false);
  assert.equal(judgeSummary(runs('no summary', line(2, 0, 0, 2, 0)), 2).ok, false);
  assert.equal(judgeSummary(runs(`${line(1, 0, 0, 1, 0)}\n${line(8, 0, 0, 8, 0)}`,
    line(2, 0, 0, 2, 0)), 10).ok, true);
});
