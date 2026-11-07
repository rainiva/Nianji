import test from 'node:test';
import assert from 'node:assert/strict';
import { SheetSessions } from '../entry/src/main/ets/presentation/SheetSessions.ts';
import { SequenceSheetFlow } from '../entry/src/main/ets/presentation/SequenceSheetFlow.ts';
import { FreeSheetFlow } from '../entry/src/main/ets/presentation/FreeSheetFlow.ts';
import { openServices } from './support/fixture.mjs';

const request = (id, kind = 'TASK') => ({
  id, kind, date: '2026-11-07', task: null, scriptureId: kind === 'FREE' ? 'lotus' : null,
  dayScriptureIds: ['lotus'],
});

test('each opening gets a new session, including reopening the same request', () => {
  const sheets = new SheetSessions();
  const first = sheets.open(request(1));
  assert.equal(first, 1);
  assert.equal(sheets.shown, true);
  assert.equal(sheets.close(first), true);
  assert.equal(sheets.shown, false);
  assert.equal(sheets.disappear(first, () => {}), null);
  assert.equal(sheets.open(request(1)), 2);
});

test('sequence to free consumes pending only after the old sheet cleanup', () => {
  const sheets = new SheetSessions();
  const first = sheets.open(request(1));
  const free = request(2, 'FREE');
  assert.equal(sheets.open(free), null);
  assert.equal(sheets.shown, false);
  let cleaned = false;
  const pending = sheets.disappear(first, () => {
    assert.equal(sheets.current, first);
    assert.equal(sheets.pending, free);
    cleaned = true;
  });
  assert.equal(cleaned, true);
  assert.equal(pending, free);
  assert.equal(sheets.pending, null);
  assert.equal(sheets.current, null);
  const second = sheets.open(pending);
  assert.equal(second, 2);
  assert.equal(sheets.shown, true);
});

test('late done and disappear from the old sheet cannot close or clean the new sheet', () => {
  const sheets = new SheetSessions();
  const old = sheets.open(request(1));
  sheets.open(request(2, 'FREE'));
  const pending = sheets.disappear(old, () => {});
  const current = sheets.open(pending);
  assert.equal(sheets.close(old), false);
  assert.equal(sheets.disappear(old, () => assert.fail('old cleanup ran')), null);
  assert.equal(sheets.current, current);
  assert.equal(sheets.shown, true);
  assert.equal(sheets.close(current), true);
});

test('a late disappearance cannot consume a newer pending request', () => {
  const sheets = new SheetSessions();
  const old = sheets.open(request(1));
  sheets.disappear(old, () => {});
  const current = sheets.open(request(2));
  const free = request(3, 'FREE');
  sheets.open(free);
  assert.equal(sheets.disappear(old, () => assert.fail('old cleanup ran')), null);
  assert.equal(sheets.pending, free);
  assert.equal(sheets.disappear(current, () => {}), free);
});

test('requests during closing replace pending and never skip cleanup', () => {
  const sheets = new SheetSessions();
  const current = sheets.open(request(1));
  sheets.close(current);
  sheets.open(request(2));
  const latest = request(3, 'FREE');
  sheets.open(latest);
  assert.equal(sheets.current, current);
  assert.equal(sheets.disappear(current, () => {}), latest);
});

test('switching an old sequential day to free preserves its date, scripture and all sequential records', async () => {
  const services = await openServices();
  const date = '2026-11-01', later = '2026-11-02';
  const titles = ['序品', '方便品', '譬喻品'];
  const scriptureId = await services.scriptures.createScripture({ title: '经', segmentUnit: '品', chapterTitles: titles });
  const taskId = await services.tasks.createTask({
    definition: { kind: 'SEQUENTIAL', name: '经', unit: null, scriptureId, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: date, goal: { dailyTarget: null, subtasks: [] }, newScripture: null,
  });
  for (const [day, quantity] of [[date, 2], [later, 1]]) {
    await services.sequences.confirmEdit(await services.sequences.previewDay(taskId, day, quantity), false);
  }
  const before = await services.days.dayView(date), after = await services.days.dayView(later);
  const sheets = new SheetSessions();
  const old = sheets.open({ ...request(1), date, task: before.tasks[0] });
  const sequence = new SequenceSheetFlow({ task: before.tasks[0], date, today: '2026-11-05',
    titles, scriptureTitle: '经', session: old }, {
    previewDay: (...args) => services.sequences.previewDay(...args),
    confirmEdit: (...args) => services.sequences.confirmEdit(...args),
    dayView: day => services.days.dayView(day), schedule: () => 1, cancel: () => {},
  }, () => assert.fail('switch must not save or finish the sequence'), () => {}, (day, id) => {
    assert.equal(sheets.open({ ...request(2, 'FREE'), date: day, scriptureId: id }), null);
  });
  sequence.changeQuantity('1'); await sequence.save();
  assert.equal(sequence.state.view, 'IMPACT');
  assert.equal(sequence.state.impact.needsReaffirmation, true);
  sequence.switchToFree();
  const pending = sheets.disappear(old, () => sequence.dispose());
  assert.equal(pending.date, date);
  assert.equal(pending.scriptureId, scriptureId);
  const current = sheets.open(pending);
  let saved = false;
  const free = new FreeSheetFlow({ date: pending.date, today: '2026-11-05', session: current,
    initialScriptureId: pending.scriptureId, dayScriptureIds: pending.dayScriptureIds }, {
    listScriptures: async () => (await services.scriptures.listScriptures()).map(({ scripture }) => scripture),
    scripturesByRecentUse: () => services.freeDays.scripturesByRecentUse(),
    getFreeChapterDay: (...args) => services.freeDays.getFreeChapterDay(...args),
    replaceFreeChapterDay: (...args) => services.freeDays.replaceFreeChapterDay(...args),
    deleteFreeChapterDay: (...args) => services.freeDays.deleteFreeChapterDay(...args),
  }, (didSave, session) => { saved = didSave; sheets.close(session); }, () => {});
  await free.start();
  assert.equal(free.state.scriptureId, scriptureId);
  assert.equal(sheets.close(old), false);
  sheets.disappear(old, () => assert.fail('late cleanup must not dispose the free flow'));
  assert.equal(sheets.shown, true);
  free.toggle(free.state.chapters[0].id); await free.primary();
  assert.equal(saved, true);
  assert.equal((await services.freeDays.getFreeChapterDay(scriptureId, date)).items[0].repeatCount, 1);
  assert.equal(await services.freeDays.getFreeChapterDay(scriptureId, '2026-11-05'), null);
  assert.deepEqual((await services.days.dayView(date)).tasks, before.tasks);
  assert.deepEqual((await services.days.dayView(later)).tasks, after.tasks);
  free.dispose();
  services.db.close();
});
