// 判定 `aa test` 输出的 Hypium 汇总；用法：node scripts/device-summary.mjs <预期用例数> <输出文件>
import { readFileSync } from 'node:fs';

const PATTERN = /OHOS_REPORT_RESULT: stream=Tests run: (\d+), Failure: (\d+), Error: (\d+), Pass: (\d+), Ignore: (\d+)/g;

export function judgeSummary(output, expected) {
  const summaries = [...output.matchAll(PATTERN)];
  if (summaries.length === 0) return { ok: false, reason: 'No test summary in the output' };
  const last = summaries[summaries.length - 1];
  const [run, failure, error, pass, ignore] = last.slice(1).map(Number);
  const ok = run === expected && pass === expected && failure === 0 && error === 0 && ignore === 0;
  return { ok, reason: ok ? last[0] : `Expected ${expected} passing cases, got: ${last[0]}` };
}

if (process.argv[1]?.endsWith('device-summary.mjs')) {
  const [expected, file] = process.argv.slice(2);
  const verdict = judgeSummary(readFileSync(file, 'utf8'), Number(expected));
  console.log(verdict.reason);
  process.exit(verdict.ok ? 0 : 1);
}
