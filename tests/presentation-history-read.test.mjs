import test from 'node:test';
import assert from 'node:assert/strict';
import * as history from '../entry/src/main/ets/presentation/HistoryView.ts';

const day = date => ({ date, tasks: [], freeDays: [], summary: { recorded: 0, total: 0, reached: 0, targeted: 0 } });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const port = (changes = {}) => ({
  today: async () => '2026-11-07',
  recordedDates: async () => [],
  dayView: async date => day(date), ...changes,
});

test('history reads recorded dates before the day, for a week or the whole month', async () => {
  assert.equal(typeof history.HistoryRead, 'function');
  const reader = new history.HistoryRead();
  for (const [expanded, range] of [[false, ['2026-11-02', '9999-12-31']], [true, ['2026-11-01', '9999-12-31']]]) {
    const calls = [];
    const result = await reader.read('2026-11-04', expanded, async () => port({
      recordedDates: async (...args) => { calls.push(args); return ['2026-11-04']; },
      dayView: async date => { calls.push(date); return day(date); },
    }));
    assert.deepEqual(calls, [range, '2026-11-04']);
    assert.equal(result.date, '2026-11-04');
    assert.equal(result.today, '2026-11-07');
    assert.deepEqual(result.recordedDates, ['2026-11-04']);
  }
  assert.equal((await reader.read('', false, async () => port())).date, '2026-11-07');
});

test('latest history read wins, including same-date refresh and obsolete failures', async () => {
  assert.equal(typeof history.HistoryRead, 'function');
  for (const fail of [false, true]) {
    const reader = new history.HistoryRead();
    const slow = deferred();
    const started = deferred();
    const old = reader.read('2026-11-04', false, async () => port({
      dayView: async () => { started.resolve(); return slow.promise; },
    }));
    await started.promise;
    const latest = await reader.read('2026-11-04', true, async () => port());
    if (fail) slow.reject(new Error('obsolete'));
    else slow.resolve(day('2026-11-04'));
    assert.equal(await old, null);
    assert.equal(latest.date, '2026-11-04');
  }
});

test('current read failures propagate and a subsequent retry succeeds', async () => {
  assert.equal(typeof history.HistoryRead, 'function');
  const reader = new history.HistoryRead();
  await assert.rejects(reader.read('2026-11-04', false, async () => port({
    recordedDates: async () => { throw new Error('read failed'); },
    dayView: async () => assert.fail('must not read day after range failure'),
  })), /read failed/);
  assert.equal((await reader.read('2026-11-04', false, async () => port())).date, '2026-11-04');
});

test('changing dates while a range is pending discards that range without reading its day', async () => {
  const reader = new history.HistoryRead();
  const slow = deferred();
  const started = deferred();
  const old = reader.read('2026-11-03', false, async () => port({
    recordedDates: async () => { started.resolve(); return slow.promise; },
    dayView: async () => assert.fail('obsolete date must not request its day'),
  }));
  await started.promise;
  const latest = await reader.read('2026-11-04', false, async () => port());
  slow.resolve(['2026-11-03']);
  assert.equal(await old, null);
  assert.equal(latest.view.date, '2026-11-04');
});

test('date cells expose record state and selection to screen readers', () => {
  assert.equal(typeof history.dayCellText, 'function');
  const cells = history.weekStrip('2026-11-04', '2026-11-07', ['2026-11-04']).days;
  assert.equal(history.dayCellText(cells[2]), '11月4日 周三，已记录，已选中');
  assert.equal(history.dayCellText(cells[1]), '11月3日 周二，没有记录');
  assert.equal(history.dayCellText(cells[6]), '11月8日 周日，未来日期，不可选');
  const future = history.weekStrip('2026-11-08', '2026-11-07', ['2026-11-08']).days[6];
  assert.equal(history.dayCellText(future), '11月8日 周日，已记录，仅可修改已有记录，已选中');
});

test('future history days expose only existing task records, including zero', () => {
  assert.equal(typeof history.historyTasks, 'function');
  const tasks = [{ taskId: 'missing', actual: null }, { taskId: 'zero', actual: 0 }, { taskId: 'saved', actual: 3 }];
  assert.deepEqual(history.historyTasks({ ...day('2026-11-08'), tasks }, '2026-11-07'), tasks.slice(1));
  assert.deepEqual(history.historyTasks({ ...day('2026-11-07'), tasks }, '2026-11-07'), tasks);
});
