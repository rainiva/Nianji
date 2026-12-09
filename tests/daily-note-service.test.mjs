import test from 'node:test';
import assert from 'node:assert/strict';
import { openServices } from './support/fixture.mjs';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const violates = code => err => err instanceof RuleViolation && err.code === code;

test('DailyNoteService reads, updates, clears-as-delete, deletes idempotently and enforces length/date rules', async () => {
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 10 });
  assert.equal(await s.notes.getNote('2026-11-05'), null);
  assert.equal((await s.days.dayView('2026-11-05')).note, null);

  assert.equal(await s.notes.setNote('2026-11-05', '  愿以此功德  '), '愿以此功德');
  assert.equal(await s.notes.getNote('2026-11-05'), '愿以此功德');
  assert.equal((await s.days.dayView('2026-11-05')).note, '愿以此功德');

  // 覆盖更新与 100 码点边界
  const exact100 = '🙏'.repeat(100);
  assert.equal(await s.notes.setNote('2026-11-05', exact100), exact100);
  await assert.rejects(s.notes.setNote('2026-11-05', '🙏'.repeat(101)), violates('NOTE_TOO_LONG'));

  // 未来日期拒绝新建
  await assert.rejects(s.notes.setNote('2026-11-06', '明天'), violates('FUTURE_DATE'));
  await assert.rejects(s.notes.setNote('2026-02-30', '无效'), violates('INVALID_DATE'));

  // 清空保存即删行；再次删除幂等
  assert.equal(await s.notes.setNote('2026-11-05', '   '), null);
  assert.equal(await s.notes.getNote('2026-11-05'), null);
  await s.notes.deleteNote('2026-11-05');
  assert.equal(await s.notes.getNote('2026-11-05'), null);
});

test('a note written before dayStartHour moved later can still be edited or deleted on the now-future day', async () => {
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 4 });
  await s.notes.setNote('2026-11-05', '早课回向');
  await s.settings.setDayStartHour(6); // today 回退到 2026-11-04
  assert.equal(await s.settings.today(), '2026-11-04');
  assert.equal(await s.notes.setNote('2026-11-05', '更正后的回向'), '更正后的回向');
  await s.notes.deleteNote('2026-11-05');
  assert.equal(await s.notes.getNote('2026-11-05'), null);
  // 删除后若重新新建则仍按未来日期拒绝
  await assert.rejects(s.notes.setNote('2026-11-05', '再写'), violates('FUTURE_DATE'));
});

test('daily notes never count as recordedDays, reachedDays or recordedDates', async () => {
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 10 });
  await s.notes.setNote('2026-11-03', '只写备注');
  await s.notes.setNote('2026-11-05', '今日回向');
  assert.deepEqual(await s.days.recordedDates('2026-11-01', '2026-11-05'), []);
  const overview = await s.stats.overview();
  assert.equal(overview.recordedDays, 0);
  assert.equal(overview.reachedDays, 0);
  assert.deepEqual(await s.notes.listNotesBetween('2026-11-01', '2026-11-05'), [
    { date: '2026-11-03', content: '只写备注' },
    { date: '2026-11-05', content: '今日回向' },
  ]);
});
