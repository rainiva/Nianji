import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const helper = new URL('../entry/src/ohosTest/ets/test/HistoryDates.ts', import.meta.url);
test('device dates come from practice-day UI titles and handle month/year boundaries', async () => {
  assert.equal(existsSync(helper), true, 'pure UI date helper must exist');
  const { historyDates } = await import(helper.href);
  assert.deepEqual(historyDates('2027年2月', '2月1日 周一 · 今天'), { today: '2027-02-01', yesterday: '2027-01-31' });
  assert.deepEqual(historyDates('2027年1月', '1月1日 周五 · 今天'), { today: '2027-01-01', yesterday: '2026-12-31' });
  assert.deepEqual(historyDates('2024年3月', '3月1日 周五 · 今天'), { today: '2024-03-01', yesterday: '2024-02-29' });
});

test('device dates fail clearly when practice today changes or titles disagree', async () => {
  assert.equal(existsSync(helper), true, 'pure UI date helper must exist');
  const { historyDates } = await import(helper.href);
  assert.throws(() => historyDates('2027年2月', '2月1日 周一', '2027-02-01'), /修习日.*变化/);
  assert.throws(() => historyDates('2027年2月', '2月2日 周二 · 今天', '2027-02-01'), /修习日.*变化/);
  assert.throws(() => historyDates('2027年1月', '2月1日 周一 · 今天'), /标题/);
  assert.throws(() => historyDates('2027年2月', '2月30日 周二 · 今天'), /标题/);
});
