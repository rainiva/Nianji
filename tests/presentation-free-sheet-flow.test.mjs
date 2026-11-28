import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeSheetFlow } from '../entry/src/main/ets/presentation/FreeSheetFlow.ts';
import { FREE_STALE_RECORD } from '../entry/src/main/ets/presentation/FreePanel.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const D = '2026-11-07';

test('future sheets offer only recorded scriptures and allow versioned edits and deletion', async () => {
  const s = sheet({}, { date: '2026-11-08', initialScriptureId: 'b' });
  await s.flow.start();
  assert.deepEqual(s.flow.state.scriptures.map(s => s.id), ['a']);
  await s.flow.selectScripture('b');
  assert.equal(s.flow.state.scriptureId, 'a');
  s.flow.toggle('a1'); await s.flow.primary();
  assert.deepEqual(s.writes[0][1], { scriptureId: 'a', date: '2026-11-08', expected: day().version });
  s.flow.requestDelete(); await s.flow.confirmDelete();
  assert.equal(s.writes[1][0], 'delete');
});

test('a vanished future record cannot become a new save after initial read or stale reread', async () => {
  for (const stale of [false, true]) {
    const s = sheet({}, { date: '2026-11-08' });
    if (!stale) s.services.getFreeChapterDay = async () => null;
    await s.flow.start();
    if (stale) {
      s.services.replaceFreeChapterDay = async () => { throw new RuleViolation('STALE_RECORD', 'gone'); };
      s.services.getFreeChapterDay = async () => null;
      await s.flow.primary();
    }
    assert.equal(s.flow.state.action.enabled, false);
    assert.match(s.flow.state.failure, /已有记录.*不存在|记录.*删除/);
    s.flow.toggle('a1'); await s.flow.primary();
    assert.equal(s.flow.state.action.enabled, false);
    assert.match(s.flow.state.failure, /已有记录.*不存在|记录.*删除/);
    assert.deepEqual(s.writes, []);
  }
});
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const book = id => ({ id, title: id, segmentUnit: '品', chapters: [1, 2].map(n => ({ id: `${id}${n}`, ordinal: n, title: `第${n}品` })) });
const day = (id = 'a', revision = 1) => ({ version: { id: 'row', revision }, items: [{ chapterId: `${id}2`, repeatCount: 3 }] });
function sheet(overrides = {}, context = {}) {
  const states = [], done = [], writes = [], reads = [];
  const services = {
    listScriptures: async () => ['a', 'b', 'c'].map(book), scripturesByRecentUse: async () => ['b'],
    getFreeChapterDay: async (id, date) => { reads.push([id, date]); return id === 'a' ? day() : null; },
    replaceFreeChapterDay: async (...args) => { writes.push(['save', ...args]); },
    deleteFreeChapterDay: async (...args) => { writes.push(['delete', ...args]); }, ...overrides,
  };
  const flow = new FreeSheetFlow({ date: D, today: D, dayScriptureIds: ['a'], initialScriptureId: null, session: 7, ...context },
    services, (...args) => done.push(args), state => states.push(state));
  return { flow, services, states, done, writes, reads };
}

test('start sorts day/recent/remaining scriptures, selects first and prefills a replacement state', async () => {
  const s = sheet(); await s.flow.start();
  assert.deepEqual(s.flow.state.scriptures.map(s => s.id), ['a', 'b', 'c']);
  assert.equal(s.flow.state.scriptureId, 'a');
  assert.deepEqual(s.reads, [['a', D]]);
  assert.deepEqual(s.flow.state.existing, day());
  assert.deepEqual([...s.flow.state.counts], [['a2', 3]]);
  assert.equal(s.flow.state.totalText, '共 3 品次');
  assert.equal(s.flow.state.busy, false);
  assert.notEqual(s.states[0], s.states.at(-1));
  const preferred = sheet({}, { initialScriptureId: 'c' }); await preferred.flow.start();
  assert.equal(preferred.flow.state.scriptureId, 'c');
  const missing = sheet({}, { initialScriptureId: 'gone' }); await missing.flow.start();
  assert.equal(missing.flow.state.scriptureId, 'a');
});

test('empty library has no selection and cannot save', async () => {
  const s = sheet({ listScriptures: async () => [] }); await s.flow.start(); await s.flow.primary();
  assert.equal(s.flow.state.empty, true); assert.equal(s.flow.state.scriptureId, null);
  assert.equal(s.flow.state.action.enabled, false); assert.deepEqual(s.reads, []); assert.deepEqual(s.writes, []);
});

test('selected scripture unit follows startup and scripture changes for chapter labels', async () => {
  const volume = { ...book('v'), segmentUnit: '卷', chapters: [{ id: 'v1', ordinal: 1, title: '第1卷' }] };
  const s = sheet({ listScriptures: async () => [book('a'), volume] }, { initialScriptureId: 'v' });
  await s.flow.start();
  assert.equal(s.flow.state.segmentUnit, '卷');
  assert.equal(s.flow.state.maxChapters, 2);
  await s.flow.selectScripture('a');
  assert.equal(s.flow.state.segmentUnit, '品');
  assert.equal(s.flow.state.maxChapters, 2);
});

test('selection discards drafts and drops late successful and failed reads', async () => {
  const s = sheet(); await s.flow.start(); s.flow.toggle('a1');
  const p = deferred(); s.services.getFreeChapterDay = () => p.promise;
  const first = s.flow.selectScripture('b');
  assert.equal(s.flow.state.action.enabled, false);
  s.services.getFreeChapterDay = async () => null;
  await s.flow.selectScripture('c'); s.flow.toggle('c1');
  p.resolve(day('b')); await first;
  assert.equal(s.flow.state.scriptureId, 'c'); assert.deepEqual([...s.flow.state.counts], [['c1', 1]]);
  const late = deferred(); s.services.getFreeChapterDay = () => late.promise;
  const second = s.flow.selectScripture('b'); s.services.getFreeChapterDay = async () => null;
  await s.flow.selectScripture('c'); late.reject(new Error('late')); await second;
  assert.equal(s.flow.state.failure, null);
});

test('toggle and step publish copied counts, totals and versioned save inputs in chapter order', async () => {
  const s = sheet(); await s.flow.start(); const previous = s.states.at(-1);
  s.flow.toggle('a1'); s.flow.step('a1', 2); s.flow.step('a2', -9);
  assert.deepEqual([...previous.counts], [['a2', 3]]);
  assert.equal(s.flow.state.totalText, '共 4 品次');
  await s.flow.primary();
  assert.deepEqual(s.writes, [['save', { scriptureId: 'a', date: D, expected: day().version }, [
    { chapterId: 'a1', repeatCount: 3 }, { chapterId: 'a2', repeatCount: 1 },
  ]]]); assert.deepEqual(s.done, [[true, 7]]);
  const fresh = sheet({}, { initialScriptureId: 'b' }); await fresh.flow.start();
  fresh.flow.toggle('b1'); await fresh.flow.primary(); assert.equal(fresh.writes[0][1].expected, null);
});

test('clearing disables save instead of deleting, while requestDelete enters confirmation and cancellation preserves draft', async () => {
  const s = sheet(); await s.flow.start();
  assert.equal(s.flow.state.existingInstances, 3);
  s.flow.toggle('a2');
  assert.equal(s.flow.state.action.enabled, false);
  assert.equal(s.flow.state.action.danger, false);
  await s.flow.primary();
  assert.equal(s.flow.state.view, 'EDIT'); assert.deepEqual(s.writes, []);
  s.flow.requestDelete();
  assert.equal(s.flow.state.view, 'CONFIRM_DELETE'); assert.deepEqual(s.writes, []);
  s.flow.cancelDelete(); assert.equal(s.flow.state.view, 'EDIT');
  assert.equal(s.flow.state.counts.size, 0);
  await s.flow.confirmDelete(); assert.deepEqual(s.writes, []);
  s.flow.requestDelete(); await s.flow.confirmDelete();
  assert.deepEqual(s.writes, [['delete', { scriptureId: 'a', date: D, expected: day().version }]]);
  assert.deepEqual(s.done, [[true, 7]]);
});

test('read and write failures expose retry only for operational errors and retry the failed operation', async () => {
  const s = sheet({ listScriptures: async () => { throw new Error('disk'); } });
  await s.flow.start(); assert.equal(s.flow.state.canRetry, true);
  assert.equal(s.flow.state.failure, '没有保存成功，原记录没有改动');
  s.services.listScriptures = async () => [book('a')]; await s.flow.retry();
  s.services.getFreeChapterDay = async () => { throw new Error('read'); };
  await s.flow.selectScripture('a'); assert.equal(s.flow.state.canRetry, true);
  s.services.getFreeChapterDay = async () => day(); await s.flow.retry();
  s.services.replaceFreeChapterDay = async () => { throw new Error('write'); };
  await s.flow.primary(); assert.equal(s.flow.state.canRetry, true); assert.deepEqual(s.done, []);
  s.services.replaceFreeChapterDay = async (...args) => s.writes.push(['save', ...args]);
  await s.flow.retry(); assert.deepEqual(s.done, [[true, 7]]);
  s.services.replaceFreeChapterDay = async () => { throw new RuleViolation('FUTURE_DATE', 'future'); };
  await s.flow.primary(); assert.equal(s.flow.state.canRetry, false);
  assert.equal(s.flow.state.failure, '不能记录未来的日期，原记录没有改动');
});

for (const deletion of [false, true]) test(`stale ${deletion ? 'delete' : 'save'} rereads the version and clears unsaved choices`, async () => {
  const s = sheet(); await s.flow.start(); s.flow.toggle('a1');
  if (deletion) s.flow.requestDelete();
  s.services[deletion ? 'deleteFreeChapterDay' : 'replaceFreeChapterDay'] = async () => { throw new RuleViolation('STALE_RECORD', 'stale'); };
  s.services.getFreeChapterDay = async () => day('a', 2);
  await (deletion ? s.flow.confirmDelete() : s.flow.primary());
  assert.equal(FREE_STALE_RECORD, '这一天的自由选品刚在别处改过，已重新读取，请核对后再保存');
  assert.equal(s.flow.state.failure, FREE_STALE_RECORD); assert.equal(s.flow.state.canRetry, false);
  assert.equal(s.flow.state.view, 'EDIT'); assert.deepEqual(s.flow.state.existing, day('a', 2));
  assert.deepEqual([...s.flow.state.counts], [['a2', 3]]); assert.deepEqual(s.done, []);
});

test('failed stale reread clears old data and retry only rereads instead of replaying a write', async () => {
  const s = sheet(); await s.flow.start(); let attempts = 0;
  s.services.replaceFreeChapterDay = async () => { attempts++; throw new RuleViolation('STALE_RECORD', 'stale'); };
  s.services.getFreeChapterDay = async () => { throw new Error('read'); };
  await s.flow.primary(); assert.equal(s.flow.state.canRetry, true);
  assert.equal(s.flow.state.existing, null); assert.equal(s.flow.state.counts.size, 0);
  assert.equal(s.flow.state.action.enabled, false);
  s.services.getFreeChapterDay = async () => null; await s.flow.retry();
  assert.equal(attempts, 1); assert.equal(s.flow.state.failure, FREE_STALE_RECORD);
});

test('closing drops startup and selection reads, including errors, without more publications', async () => {
  for (const startup of [true, false]) {
    for (const fails of [true, false]) {
      const p = deferred(); const s = sheet();
      if (!startup) await s.flow.start();
      if (startup) s.services.listScriptures = () => p.promise;
      else s.services.getFreeChapterDay = () => p.promise;
      const reading = startup ? s.flow.start() : s.flow.selectScripture('b');
      s.flow.close(); const published = s.states.length;
      if (fails) p.reject(new Error('late'));
      else p.resolve(startup ? [book('a')] : day('b'));
      await reading;
      assert.equal(s.states.length, published); assert.deepEqual(s.done, [[false, 7]]);
    }
  }
});

for (const deletion of [false, true]) test(`closing during ${deletion ? 'delete' : 'save'} still refreshes original session without closing a new sheet`, async () => {
  const p = deferred(); const s = sheet(); await s.flow.start();
  if (deletion) s.flow.requestDelete();
  s.services[deletion ? 'deleteFreeChapterDay' : 'replaceFreeChapterDay'] = () => p.promise;
  const writing = deletion ? s.flow.confirmDelete() : s.flow.primary();
  s.flow.toggle('a1'); await s.flow.selectScripture('b');
  assert.equal(s.flow.state.scriptureId, 'a');
  s.flow.close(); const published = s.states.length;
  let activeSession = 8, refreshes = 0;
  const newer = sheet({}, { session: activeSession }); await newer.flow.start();
  p.resolve(); await writing;
  for (const [saved, session] of s.done) { if (saved) refreshes++; if (session === activeSession) activeSession = null; }
  assert.deepEqual(s.done, [[false, 7], [true, 7]]); assert.equal(refreshes, 1); assert.equal(activeSession, 8);
  assert.equal(s.states.length, published);
});

test('busy text says reading, saving or deleting by the running operation', async () => {
  const s = sheet();
  const starting = s.flow.start();
  assert.equal(s.flow.state.busyText, '正在读取…');
  await starting;
  let release;
  s.services.deleteFreeChapterDay = () => new Promise(resolve => { release = resolve; });
  s.flow.requestDelete();
  const removing = s.flow.confirmDelete();
  assert.equal(s.flow.state.busyText, '正在删除…');
  release(); await removing;
});
