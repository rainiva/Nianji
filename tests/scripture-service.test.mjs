import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { ScriptureService } from '../entry/src/main/ets/application/ScriptureService.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const violation = code => error => error.code === code;
const spec = (count, unit = '品', title = '法华经') => ({ title, segmentUnit: unit, chapterTitles: defaultChapterTitles(count, unit) });
const titles = view => view.scripture.chapters.map(chapter => chapter.title);
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;

test('an unreferenced scripture is deleted with its chapters', async () => {
  const { db, scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(3, '品', '测试经'));
  await scriptures.deleteScripture(id);
  assert.equal((await scriptures.listScriptures()).some(view => view.scripture.id === id), false);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM scripture_chapter WHERE scripture_id = ?', [id]), [{ n: 0 }]);
});

test('a scripture used by a task, even an archived one, cannot be deleted', async () => {
  const { scriptures, tasks } = await openServices();
  const id = await scriptures.createScripture(spec(3, '品', '测试经'));
  const taskId = await tasks.createTask({
    definition: { kind: 'SEQUENTIAL', name: '通读', unit: null, scriptureId: id, fixedChapterId: null,
      longGoal: null, baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0 },
    activeFrom: '2026-11-01', goal: { dailyTarget: null, subtasks: [] }, newScripture: null,
  });
  assert.deepEqual(await scriptures.getUsage(id),
    { tasks: [{ name: '通读', window: { kind: 'SEQUENTIAL', activeFrom: '2026-11-01', archivedFrom: null } }], freeDays: 0 });
  const before = await scriptures.getScripture(id);
  await assert.rejects(scriptures.deleteScripture(id), violation('SCRIPTURE_REFERENCED'));
  await tasks.archiveTask(taskId, '2026-11-05');
  assert.deepEqual((await scriptures.getUsage(id)).tasks.map(use => use.window.archivedFrom), ['2026-11-05']);
  await assert.rejects(scriptures.deleteScripture(id), violation('SCRIPTURE_REFERENCED'));
  assert.deepEqual(await scriptures.getScripture(id), before);
});

const freeRows = async (db, scriptureId) => ({
  days: (await db.query('SELECT COUNT(*) AS n FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]))[0].n,
  items: (await db.query('SELECT COUNT(*) AS n FROM free_chapter_item WHERE scripture_id = ?', [scriptureId]))[0].n,
  chapters: (await db.query('SELECT COUNT(*) AS n FROM scripture_chapter WHERE scripture_id = ?', [scriptureId]))[0].n,
  scripture: (await db.query('SELECT COUNT(*) AS n FROM scripture WHERE id = ?', [scriptureId]))[0].n,
});

async function freeDaysOn(freeDays, scriptures, scriptureId, dates) {
  const [first, second] = (await scriptures.getScripture(scriptureId)).scripture.chapters;
  for (const date of dates) {
    await freeDays.replaceFreeChapterDay({ scriptureId, date, expected: null },
      [{ chapterId: first.id, repeatCount: 1 }, { chapterId: second.id, repeatCount: 2 }]);
  }
}

test('a scripture used only by free-chapter records is deleted together with them', async () => {
  const { db, scriptures, freeDays } = await openServices();
  const id = await scriptures.createScripture(spec(3, '品', '测试经'));
  const other = await scriptures.createScripture(spec(3, '品', '另一经'));
  await freeDaysOn(freeDays, scriptures, id, ['2026-11-03', '2026-11-04']);
  await freeDaysOn(freeDays, scriptures, other, ['2026-11-04']);
  const otherBefore = await freeRows(db, other);
  assert.deepEqual(await scriptures.getUsage(id), { tasks: [], freeDays: 2 });
  assert.deepEqual(await freeRows(db, id), { days: 2, items: 4, chapters: 3, scripture: 1 });
  await scriptures.deleteScripture(id);
  assert.deepEqual(await freeRows(db, id), { days: 0, items: 0, chapters: 0, scripture: 0 });
  assert.deepEqual(await freeRows(db, other), otherBefore);
});

test('a failed scripture deletion keeps its free-chapter records', async () => {
  const s = await openServices();
  const id = await s.scriptures.createScripture(spec(3, '品', '测试经'));
  await freeDaysOn(s.freeDays, s.scriptures, id, ['2026-11-03']);
  const before = await freeRows(s.db, id);
  const broken = new ScriptureService(failingAt(s.db, 'DELETE FROM scripture WHERE', 1), s.ids, s.clock);
  await assert.rejects(broken.deleteScripture(id), /INJECTED/);
  assert.deepEqual(await freeRows(s.db, id), before);
});

test('deleting a scripture that is already gone reports it as missing', async () => {
  const { scriptures } = await openServices();
  await assert.rejects(scriptures.deleteScripture('no-such-id'), violation('SCRIPTURE_NOT_FOUND'));
});
// 经自由选品服务记一品，作为对经典的引用。
async function referenceByFreeDay(freeDays, scriptures, scriptureId) {
  const chapterId = (await scriptures.getScripture(scriptureId)).scripture.chapters[0].id;
  await freeDays.replaceFreeChapterDay({ scriptureId, date: '2026-11-05', expected: null }, [{ chapterId, repeatCount: 1 }]);
}

test('a scripture is created with chapters 1..N named after its unit', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(3, '卷', ' 华严经 '));
  const view = await scriptures.getScripture(id);
  assert.equal(view.scripture.title, '华严经');
  assert.equal(view.scripture.segmentUnit, '卷');
  assert.deepEqual(view.scripture.chapters.map(chapter => chapter.ordinal), [1, 2, 3]);
  assert.deepEqual(titles(view), ['第1卷', '第2卷', '第3卷']);
  assert.equal(view.locked, false);
});

test('pasted chapter titles are kept', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture({ title: '金刚经', segmentUnit: '分', chapterTitles: ['法会因由分', '善现启请分'] });
  assert.deepEqual(titles(await scriptures.getScripture(id)), ['法会因由分', '善现启请分']);
});

test('an invalid scripture writes nothing', async () => {
  const { db, scriptures } = await openServices();
  await assert.rejects(scriptures.createScripture({ ...spec(2), chapterTitles: ['第1品', ''] }), violation('EMPTY_CHAPTER_TITLE'));
  assert.equal(await tableCount(db, 'scripture'), 0);
  assert.equal(await tableCount(db, 'scripture_chapter'), 0);
});

test('an unreferenced scripture can change its structure and keeps chapter ids', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(4));
  const before = (await scriptures.getScripture(id)).scripture;
  await scriptures.updateScripture(id, spec(2));
  await scriptures.updateScripture(id, { ...spec(3, '卷'), chapterTitles: ['甲', '乙', '丙'] });
  const after = (await scriptures.getScripture(id)).scripture;
  assert.equal(after.segmentUnit, '卷');
  assert.deepEqual(after.chapters.map(chapter => [chapter.ordinal, chapter.title]), [[1, '甲'], [2, '乙'], [3, '丙']]);
  assert.deepEqual(after.chapters.slice(0, 2).map(chapter => chapter.id), before.chapters.slice(0, 2).map(chapter => chapter.id));
  assert.equal(after.structureVersion, before.structureVersion + 2);
});

test('a scripture used by a free-chapter day can only be renamed', async () => {
  const { db, freeDays, scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(8));
  await referenceByFreeDay(freeDays, scriptures, id);
  const before = await scriptures.getScripture(id);
  assert.equal(before.locked, true);
  await assert.rejects(scriptures.updateScripture(id, spec(7)), violation('SCRIPTURE_LOCKED'));
  await assert.rejects(scriptures.updateScripture(id, spec(8, '卷')), violation('SCRIPTURE_LOCKED'));
  await scriptures.updateScripture(id, { ...spec(8, '品', '妙法莲华经'), chapterTitles: spec(8).chapterTitles.map(title => `${title}·改`) });
  const after = (await scriptures.getScripture(id)).scripture;
  assert.equal(after.title, '妙法莲华经');
  assert.equal(after.chapters.length, 8);
  assert.equal(after.chapters[0].title, '第1品·改');
  assert.equal(after.structureVersion, before.scripture.structureVersion);
});

test('scriptures are listed in creation order with their lock state', async () => {
  const { clock, db, freeDays, scriptures } = await openServices();
  clock.epochMs = () => 2000;
  const first = await scriptures.createScripture(spec(2, '品', '甲经'));
  clock.epochMs = () => 1000; // 时钟回拨：审计时间不决定顺序
  const second = await scriptures.createScripture(spec(2, '品', '乙经'));
  await referenceByFreeDay(freeDays, scriptures, second);
  const listed = await scriptures.listScriptures();
  assert.deepEqual(listed.map(view => [view.scripture.id, view.locked]), [[first, false], [second, true]]);
  await assert.rejects(scriptures.getScripture('missing'), violation('SCRIPTURE_NOT_FOUND'));
});
