import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeChapterService } from '../entry/src/main/ets/application/FreeChapterService.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const stale = violation('STALE_RECORD');
const on = (scriptureId, date, expected = null) => ({ scriptureId, date, expected });
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;

async function scripture(services, count = 8, title = '法华经') {
  const id = await services.scriptures.createScripture({ title, segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
  return { id, chapters: (await services.scriptures.getScripture(id)).scripture.chapters.map(chapter => chapter.id) };
}

// 当天汇总的版本号与明细；行身份由数据库生成，不在断言里比较。
async function saved(freeDays, scriptureId, date) {
  const view = await freeDays.getFreeChapterDay(scriptureId, date);
  return view === null ? null : { revision: view.version.revision, items: view.items };
}

const versionOf = async (freeDays, scriptureId, date) => (await freeDays.getFreeChapterDay(scriptureId, date)).version;

test('a free-chapter day keeps a count per chapter in chapter order', async () => {
  const services = await openServices();
  const { id, chapters } = await scripture(services);
  await services.freeDays.replaceFreeChapterDay(on(id, D), [
    { chapterId: chapters[4], repeatCount: 1 }, { chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 },
  ]);
  assert.deepEqual(await saved(services.freeDays, id, D), {
    revision: 1,
    items: [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }, { chapterId: chapters[4], repeatCount: 1 }],
  });
  assert.equal((await services.scriptures.getScripture(id)).locked, true);
});

test('saving again replaces the day, and clearing it deletes the day', async () => {
  const services = await openServices();
  const { db, freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  await freeDays.replaceFreeChapterDay(on(id, D, await versionOf(freeDays, id, D)), [{ chapterId: chapters[1], repeatCount: 3 }]);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 2, items: [{ chapterId: chapters[1], repeatCount: 3 }] });
  assert.equal(await tableCount(db, 'free_chapter_day'), 1);
  await freeDays.replaceFreeChapterDay(on(id, D, await versionOf(freeDays, id, D)), []);
  assert.equal(await saved(freeDays, id, D), null);
  assert.equal(await tableCount(db, 'free_chapter_day'), 0);
  assert.equal(await tableCount(db, 'free_chapter_item'), 0);
});

test('a free-chapter day left on "tomorrow" by a later day start can still be changed or cleared, but not created', async () => {
  const services = await openServices({ year: 2026, month: 11, day: 6, hour: 4 });
  const { freeDays, settings } = services;
  const date = '2026-11-06';
  const { id, chapters } = await scripture(services);
  const empty = await scripture(services, 2, '金刚经');
  await freeDays.replaceFreeChapterDay(on(id, date), [{ chapterId: chapters[0], repeatCount: 1 }]);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  await freeDays.replaceFreeChapterDay(on(id, date, await versionOf(freeDays, id, date)), [{ chapterId: chapters[1], repeatCount: 3 }]);
  assert.deepEqual(await saved(freeDays, id, date), { revision: 2, items: [{ chapterId: chapters[1], repeatCount: 3 }] });
  await freeDays.replaceFreeChapterDay(on(id, date, await versionOf(freeDays, id, date)), []);
  assert.equal(await saved(freeDays, id, date), null);
  await assert.rejects(
    freeDays.replaceFreeChapterDay(on(empty.id, date), [{ chapterId: empty.chapters[0], repeatCount: 1 }]), violation('FUTURE_DATE'));
});

test('foreign or repeated chapters, zero counts and future dates are refused', async () => {
  const services = await openServices();
  const lotus = await scripture(services);
  const diamond = await scripture(services, 2, '金刚经');
  const save = (items, date = D) => services.freeDays.replaceFreeChapterDay(on(lotus.id, date), items);
  await assert.rejects(
    services.freeDays.replaceFreeChapterDay(on('missing', D), [{ chapterId: lotus.chapters[0], repeatCount: 1 }]), violation('SCRIPTURE_NOT_FOUND'));
  await assert.rejects(save([{ chapterId: diamond.chapters[0], repeatCount: 1 }]), violation('UNKNOWN_CHAPTER'));
  await assert.rejects(
    save([{ chapterId: lotus.chapters[0], repeatCount: 1 }, { chapterId: lotus.chapters[0], repeatCount: 2 }]), violation('DUPLICATE_CHAPTER'));
  await assert.rejects(save([{ chapterId: lotus.chapters[0], repeatCount: 0 }]), violation('INVALID_QUANTITY'));
  await assert.rejects(save([{ chapterId: lotus.chapters[0], repeatCount: 1 }], '2026-11-06'), violation('FUTURE_DATE'));
  await assert.rejects(save([{ chapterId: lotus.chapters[0], repeatCount: 1 }], '2026-02-30'), violation('INVALID_DATE'));
  assert.equal(await tableCount(services.db, 'free_chapter_day'), 0);
});

test('the same content is accepted again; an outdated read is refused', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  const items = [{ chapterId: chapters[0], repeatCount: 1 }];
  await freeDays.replaceFreeChapterDay(on(id, D), items);
  await freeDays.replaceFreeChapterDay(on(id, D), items);
  const first = await versionOf(freeDays, id, D);
  await freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 2 }]);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 5 }]), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, first)), stale);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 2, items: [{ chapterId: chapters[0], repeatCount: 2 }] });
});

test('an old screen cannot change a free-chapter day that was deleted and created again', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const old = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, old));
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[3], repeatCount: 4 }]);
  assert.equal((await versionOf(freeDays, id, D)).revision, old.revision);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), [{ chapterId: chapters[1], repeatCount: 1 }]), stale);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), []), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, old)), stale);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 1, items: [{ chapterId: chapters[3], repeatCount: 4 }] });
});

test('saving over a free-chapter day deleted elsewhere is refused', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const old = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, old));
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), [{ chapterId: chapters[0], repeatCount: 2 }]), stale);
  assert.equal(await saved(freeDays, id, D), null);
});

test('a stale clear or delete keeps the chapter counts', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }]);
  const first = await versionOf(freeDays, id, D);
  await freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 3 }]);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, first), []), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, first)), stale);
  assert.deepEqual(await saved(freeDays, id, D), {
    revision: 2, items: [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 3 }],
  });
});

test('a failure while writing chapter counts rolls back the whole save', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, freeDays } = services;
  const { id, chapters } = await scripture(services);
  const original = [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }];
  await freeDays.replaceFreeChapterDay(on(id, D), original);
  const version = await versionOf(freeDays, id, D);
  const broken = new FreeChapterService(failingAt(db, 'INSERT INTO free_chapter_item', 2), ids, clock, settings);
  await assert.rejects(
    broken.replaceFreeChapterDay(on(id, D, version), [{ chapterId: chapters[1], repeatCount: 1 }, { chapterId: chapters[3], repeatCount: 1 }]),
    /INJECTED/);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 1, items: original });
});

test('deleting a free-chapter day is harmless when it is already gone', async () => {
  const services = await openServices();
  const { db, freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const version = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, version));
  await freeDays.deleteFreeChapterDay(on(id, D, version));
  assert.equal(await saved(freeDays, id, D), null);
  assert.equal(await tableCount(db, 'free_chapter_item'), 0);
});

test('scriptures are ordered by their latest free-chapter day, unused ones left out', async () => {
  const services = await openServices();
  const lotus = await scripture(services, 2, '法华经');
  const diamond = await scripture(services, 2, '金刚经');
  await scripture(services, 1, '心经');
  const save = (s, date) => services.freeDays.replaceFreeChapterDay(on(s.id, date), [{ chapterId: s.chapters[0], repeatCount: 1 }]);
  await save(lotus, '2026-11-03');
  await save(diamond, '2026-11-04');
  await save(lotus, '2026-11-02');
  assert.deepEqual(await services.freeDays.scripturesByRecentUse(), [diamond.id, lotus.id]);
});
