// 判定 `aa test` 输出的 Hypium 汇总；用法：node scripts/device-summary.mjs <预期用例数> <输出文件>
import { readFileSync } from 'node:fs';

const PATTERN = /OHOS_REPORT_RESULT: stream=Tests run: (\d+), Failure: (\d+), Error: (\d+), Pass: (\d+), Ignore: (\d+)/g;

export function judgeSummary(output, expected) {
  // Each aa test invocation may emit interim summaries; only its final totals count.
  const marker = /^==> aa test invocation\r?\n/m;
  const runs = marker.test(output) ? output.split(marker).slice(1) : [output];
  const totals = [0, 0, 0, 0, 0];
  for (const runOutput of runs) {
    const summaries = [...runOutput.matchAll(PATTERN)];
    if (summaries.length === 0) return { ok: false, reason: 'No test summary in an invocation output' };
    summaries.at(-1).slice(1).map(Number).forEach((value, index) => { totals[index] += value; });
  }
  const [run, failure, error, pass, ignore] = totals;
  const ok = run === expected && pass === expected && failure === 0 && error === 0 && ignore === 0;
  const summary = `Tests run: ${run}, Failure: ${failure}, Error: ${error}, Pass: ${pass}, Ignore: ${ignore}`;
  return { ok, reason: ok ? summary : `Expected ${expected} passing cases, got: ${summary}` };
}

if (process.argv[1]?.endsWith('device-summary.mjs')) {
  const [expected, file] = process.argv.slice(2);
  const verdict = judgeSummary(readFileSync(file, 'utf8'), Number(expected));
  console.log(verdict.reason);
  process.exit(verdict.ok ? 0 : 1);
}
