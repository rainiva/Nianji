import test from 'node:test';
import assert from 'node:assert/strict';
import * as reads from '../entry/src/main/ets/presentation/TodayView.ts';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

test('today reads suppress stale success and stale failure, including pending connection', async () => {
  assert.equal(typeof reads.TodayRead, 'function');
  for (const fail of [false, true]) for (const pendingConnect of [false, true]) {
    const reader = new reads.TodayRead();
    const slow = deferred(), started = deferred();
    const port = value => ({ today: async () => '2026-11-07', dayView: async () => value });
    const old = reader.read(async () => {
      if (pendingConnect) { started.resolve(); return slow.promise; }
      return { ...port(null), dayView: async () => { started.resolve(); return slow.promise; } };
    });
    await started.promise;
    const latest = { date: '2026-11-07', tasks: [] };
    assert.equal(await reader.read(async () => port(latest)), latest);
    if (fail) slow.reject(new Error('obsolete'));
    else slow.resolve(pendingConnect ? port({ date: 'old' }) : { date: 'old' });
    assert.equal(await old, null);
  }
});

test('today current failures propagate and retry returns the new practice day', async () => {
  assert.equal(typeof reads.TodayRead, 'function');
  const reader = new reads.TodayRead();
  await assert.rejects(reader.read(async () => { throw new Error('current'); }), /current/);
  assert.deepEqual(await reader.read(async () => ({ today: async () => '2026-11-08', dayView: async date => ({ date }) })),
    { date: '2026-11-08' });
});
