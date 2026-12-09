import test from 'node:test';
import assert from 'node:assert/strict';
import {
  editInitial, buildTaskEdit, startDateNote, baselineChanged, ARCHIVE_NOTE, archiveNote, unarchiveNote, archiveConfirm,
  archivedSummary, editConfirmTitle, editConfirmButton, editConfirmNote, deleteNote, deleteRequiresHold, editActions,
  isArchivedEdit, afterBaselineSaved,
} from '../entry/src/main/ets/presentation/TaskEditForm.ts';

const view = (changes = {}) => ({
  task: { id: 't', activeFrom: '2026-11-03', archivedFrom: null, sortOrder: 0, recordRevision: 0,
    definition: { kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
      longGoal: 1000000, baselineQuantity: 3000, baselineBooks: 0, baselineProgress: 0 } },
  goals: [
    { effectiveFrom: '2026-11-03', dailyTarget: 100, subtasks: [] },
    { effectiveFrom: '2026-11-08', dailyTarget: 500, subtasks: [{ key: 'k1', name: '早课', target: 200 }, { key: 'k2', name: '晚课', target: 300 }] },
  ], recordCount: 3, lastRecordDate: '2026-11-05', ...changes,
});
const draft = (v = view()) => {
  const initial = editInitial(v, null);
  return { initial, count: structuredClone(initial.count), sequence: structuredClone(initial.sequence), goalStart: 'TOMORROW', unitConfirmed: false };
};
const build = d => buildTaskEdit(d, '2026-11-07');

test('count edit prefills details and the latest goal, with keys carried by rows', () => {
  const initial = editInitial(view(), null);
  assert.equal(initial.kind, 'COUNT');
  assert.equal(initial.recordCount, 3);
  assert.equal(initial.sequence, null);
  assert.deepEqual(initial.count, { name: '念佛', unit: '声', longGoal: '1000000', baseline: '3000', activeFrom: '2026-11-03', dailyTarget: '500',
    schedule: { kind: 'EVERY_DAY' },
    subtasks: [{ key: 'k1', name: '早课', target: '200' }, { key: 'k2', name: '晚课', target: '300' }] });
});

test('schedule-only and combined goal+schedule edits surface the right effectiveStartTitle', () => {
  const onlySched = draft();
  onlySched.count.schedule = { kind: 'LUNAR_TEN_FAST' };
  const r1 = build(onlySched);
  assert.equal(r1.showGoalStart, true);
  assert.equal(r1.effectiveStartTitle, '新周期生效');
  assert.deepEqual(r1.edit.schedule, { spec: { kind: 'LUNAR_TEN_FAST' }, start: 'TOMORROW' });

  const both = draft();
  both.count.dailyTarget = '600';
  both.count.subtasks.push({ key: null, name: '加课', target: '100' });
  both.count.schedule = { kind: 'WEEKLY', weekdays: [6, 7] };
  both.goalStart = 'TODAY';
  const r2 = build(both);
  assert.equal(r2.showGoalStart, true);
  assert.equal(r2.effectiveStartTitle, '新设置生效');
  assert.deepEqual(r2.edit.schedule, { spec: { kind: 'WEEKLY', weekdays: [6, 7] }, start: 'TODAY' });
});

test('renaming alone does not create a goal or start-date change', () => {
  const d = draft(); d.count.name = '念佛号';
  const result = build(d);
  assert.equal(result.edit.details.name, '念佛号');
  assert.equal(result.edit.goal, null);
  assert.equal(result.edit.activeFrom, null);
  assert.equal(result.showGoalStart, false);
  assert.equal(d.initial.count.name, '念佛');
});

test('changed goals use the selected start and preserve existing and new row keys', () => {
  const d = draft(); d.count.dailyTarget = '600';
  d.count.subtasks.push({ key: null, name: '加课', target: '100' });
  for (const start of ['TOMORROW', 'TODAY']) {
    d.goalStart = start;
    const result = build(d);
    assert.equal(result.showGoalStart, true);
    assert.deepEqual(result.edit.goal, { start, goal: { dailyTarget: 600, subtasks: [
      { key: 'k1', name: '早课', target: 200 }, { key: 'k2', name: '晚课', target: 300 }, { key: null, name: '加课', target: 100 },
    ] } });
  }
});

test('deleting, inserting blank rows, reusing a name and renaming do not reassign keys', () => {
  const d = draft(); d.count.subtasks.shift();
  assert.deepEqual(build(d).edit.goal.goal.subtasks, [{ key: 'k2', name: '晚课', target: 300 }]);
  d.count.subtasks.unshift({ key: null, name: '', target: '' });
  d.count.subtasks.push({ key: null, name: '早课', target: '200' });
  d.count.subtasks[1].name = '晚功课';
  assert.deepEqual(build(d).edit.goal.goal.subtasks, [{ key: 'k2', name: '晚功课', target: 300 }, { key: null, name: '早课', target: 200 }]);
});

test('unit changes require a second save only when records exist', () => {
  const d = draft(); d.count.unit = '遍';
  assert.equal(build(d).edit, null);
  assert.equal(build(d).unitConfirmLine, '已有 3 天记录，单位从「声」改为「遍」只改显示，不换算数量');
  d.unitConfirmed = true;
  assert.notEqual(build(d).edit, null); assert.equal(build(d).unitConfirmLine, null);
  const empty = draft(view({ recordCount: 0 })); empty.count.unit = '遍';
  assert.notEqual(build(empty).edit, null); assert.equal(build(empty).unitConfirmLine, null);
});

test('start-date changes explain which earlier days the baseline represents', () => {
  const d = draft(); d.count.activeFrom = '2026-11-01';
  assert.equal(build(d).edit.activeFrom, '2026-11-01');
  assert.equal(startDateNote('2026-11-01', '2026-11-03'), '使用前累计变为 11月1日 之前的累计');
  assert.equal(startDateNote('2026-11-03', '2026-11-03'), null);
});

const sequentialDraft = () => {
  const v = view(); v.task.definition = { ...v.task.definition, kind: 'SEQUENTIAL', unit: null, scriptureId: 's', baselineQuantity: 0, baselineBooks: 3, baselineProgress: 6, longGoal: 10 };
  v.goals = [{ effectiveFrom: '2026-11-03', dailyTarget: 2, subtasks: [] }];
  const initial = editInitial(v, { scripture: { id: 's', title: '法华经', segmentUnit: '品', chapters: Array.from({ length: 8 }, (_, i) => ({ id: String(i), ordinal: i + 1, title: '' })) }, locked: true });
  return { initial, count: null, sequence: structuredClone(initial.sequence), goalStart: 'TOMORROW', unitConfirmed: false };
};

test('sequence edits keep scripture outside the details write and return valid baseline changes for unified save', () => {
  const d = sequentialDraft();
  assert.equal(d.initial.sequence.scriptureId, 's'); assert.equal(d.initial.sequence.chapterCount, 8);
  assert.equal(baselineChanged(d), false);
  d.sequence.name = '法华经'; d.sequence.dailyTarget = '3'; d.sequence.longGoal = '20'; d.sequence.activeFrom = '2026-11-01';
  const detailsOnly = build(d);
  assert.deepEqual(detailsOnly.edit, { details: { name: '法华经', unit: null, longGoal: 20, baselineQuantity: 0 }, activeFrom: '2026-11-01', goal: { start: 'TOMORROW', goal: { dailyTarget: 3, subtasks: [] } } });
  assert.equal(detailsOnly.baseline, null);
  d.sequence.baselineBooks = '4';
  assert.equal(baselineChanged(d), true);
  const withBooks = build(d);
  assert.deepEqual(withBooks.errors, []);
  assert.notEqual(withBooks.edit, null);
  assert.deepEqual(withBooks.baseline, { completedBooks: 4, progressChapters: 6 });
  // 改回原值算没有改动，不附带基线变更。
  d.sequence.baselineBooks = '3';
  assert.equal(baselineChanged(d), false);
  assert.equal(build(d).baseline, null);
  assert.deepEqual(build(d).errors, []);
  d.sequence.baselineProgress = '1';
  assert.equal(baselineChanged(d), true);
  const withProgress = build(d);
  assert.deepEqual(withProgress.errors, []);
  assert.deepEqual(withProgress.baseline, { completedBooks: 3, progressChapters: 1 });
});

test('saving baseline preserves other unsaved inputs and clears baseline diff', () => {
  const d = sequentialDraft(); d.sequence.name = '新名字'; d.sequence.dailyTarget = '7'; d.sequence.longGoal = '30';
  d.sequence.baselineBooks = '4'; d.sequence.baselineProgress = '1';
  const saved = afterBaselineSaved(d, { completedBooks: 4, progressChapters: 1 });
  assert.equal(saved.sequence.name, '新名字'); assert.equal(saved.sequence.dailyTarget, '7'); assert.equal(saved.sequence.longGoal, '30');
  assert.equal(saved.initial.sequence.name, '念佛'); assert.equal(saved.initial.sequence.dailyTarget, '2');
  assert.equal(baselineChanged(saved), false); assert.equal(baselineChanged(d), true);
  assert.equal(build(saved).showGoalStart, true);
  assert.notEqual(build(saved).edit, null);
  assert.equal(build(saved).baseline, null);
});

test('invalid baseline input reports field errors directly on save', () => {
  const badBooks = sequentialDraft();
  badBooks.sequence.baselineBooks = 'abc';
  assert.deepEqual(build(badBooks).errors, [{ field: 'baseline', message: '请填写整数' }]);
  assert.equal(build(badBooks).edit, null);
  assert.equal(build(badBooks).baseline, null);
  const outOfRange = sequentialDraft();
  outOfRange.sequence.baselineProgress = '8';
  assert.deepEqual(build(outOfRange).errors, [{ field: 'baseline', message: '这一轮已读的须少于 8 品' }]);
  assert.equal(build(outOfRange).edit, null);
  assert.equal(build(outOfRange).baseline, null);
});

test('edit parsing uses the existing numeric field error messages', () => {
  const d = draft(); d.count.dailyTarget = 'abc'; d.count.longGoal = '1.5'; d.count.baseline = '-1'; d.count.subtasks[0].target = '';
  assert.deepEqual(build(d).errors, [{ field: 'dailyTarget', message: '请填写整数' }, { field: 'longGoal', message: '请填写整数' },
    { field: 'baseline', message: '请填写整数' }, { field: 'subtasks', message: '子项目标请填写整数' }]);
  assert.equal(build(d).edit, null);
  const s = sequentialDraft(); s.sequence.dailyTarget = 'abc';
  assert.deepEqual(build(s).errors, [{ field: 'dailyTarget', message: '请填写整数' }]);
});

test('archive and delete confirmations state the exact consequence', () => {
  assert.equal(ARCHIVE_NOTE, '不再出现在今日页，历史与统计保留');
  assert.equal(archiveConfirm('拜佛', '2026-11-07', '2026-11-07', null), '归档「拜佛」？今天起不再出现在今日页，历史与统计保留。');
  assert.equal(archiveConfirm('拜佛', '2026-11-08', '2026-11-07', '2026-11-07'), '归档「拜佛」？今天已有记录，明天起不再出现在今日页，历史与统计保留。');
  assert.equal(archiveConfirm('拜佛', '2026-11-08', '2026-11-07', null), '归档「拜佛」？明天起不再出现在今日页，历史与统计保留。');
  assert.equal(archiveConfirm('拜佛', '2026-11-09', '2026-11-07', '2026-11-08'), '归档「拜佛」？11月9日起不再出现在今日页，历史与统计保留。');
  const today = '2026-11-07';
  const unrecorded = view({ recordCount: 0 });
  const recorded = view({ recordCount: 1826 });
  assert.equal(archiveNote(recorded, today), '不再出现在今日页，历史与统计保留；归档后才能删除');
  assert.equal(archiveNote(unrecorded, today), '不再出现在今日页，历史与统计保留');
  const scheduled = view(); scheduled.task.archivedFrom = '2026-11-24';
  assert.equal(unarchiveNote(scheduled, today), '11月24日起归档，那天起可以删除');
  const archived = view(); archived.task.archivedFrom = today;
  assert.equal(unarchiveNote(archived, today), '恢复后可改目标等设置');
  assert.equal(editConfirmTitle('ARCHIVE', '拜佛'), '归档「拜佛」？');
  assert.equal(editConfirmTitle('UNARCHIVE', '拜佛'), '取消归档「拜佛」？');
  assert.equal(editConfirmTitle('DELETE', '拜佛'), '删除「拜佛」？');
  assert.equal(editConfirmButton('ARCHIVE'), '确认归档');
  assert.equal(editConfirmButton('UNARCHIVE'), '确认恢复');
  assert.equal(editConfirmButton('DELETE'), '确认删除');
  assert.equal(deleteRequiresHold(0), false);
  assert.equal(deleteRequiresHold(1), true);
  assert.equal(editConfirmNote('DELETE', unrecorded, '', today), '尚无记录，删除后无法恢复');
  assert.equal(editConfirmNote('DELETE', recorded, '', today), '1,826 天的记录将一并删除，无法恢复');
  assert.equal(editConfirmNote('ARCHIVE', recorded, '2026-11-07', today), '今天起不再出现在今日页，历史与统计保留');
  assert.equal(editConfirmNote('ARCHIVE', recorded, '2026-11-08', today), '明天起不再出现在今日页，历史与统计保留');
  assert.equal(editConfirmNote('ARCHIVE', recorded, '2026-11-24', today), '11月24日起不再出现在今日页，历史与统计保留');
  assert.equal(editConfirmNote('UNARCHIVE', archived, '', today), '恢复后将重新出现在今日页');
});

test('deletion is offered without records, or once the archive has taken effect', () => {
  const today = '2026-11-05';
  const v = view(); assert.deepEqual(editActions(v, today), { archive: true, unarchive: false, delete: false });
  v.task.archivedFrom = '2026-11-08';
  assert.deepEqual(editActions(v, today), { archive: false, unarchive: true, delete: false });
  v.task.archivedFrom = '2026-11-05';
  assert.deepEqual(editActions(v, today), { archive: false, unarchive: true, delete: true });
  v.task.archivedFrom = null; v.recordCount = 0; assert.equal(editActions(v, today).delete, true);
});

test('only an archive that has taken effect turns the page into the archived view', () => {
  const today = '2026-11-05';
  const v = view(); assert.equal(isArchivedEdit(v, today), false);
  v.task.archivedFrom = '2026-11-06'; assert.equal(isArchivedEdit(v, today), false);
  v.task.archivedFrom = '2026-11-05'; assert.equal(isArchivedEdit(v, today), true);
});

test('the archived view sums up the dates and record days', () => {
  const v = view(); v.task.archivedFrom = '2026-11-21'; v.recordCount = 1826;
  assert.equal(archivedSummary(v), '11月3日开始 · 11月21日起归档 · 记录 1,826 天');
  v.recordCount = 0;
  assert.equal(archivedSummary(v), '11月3日开始 · 11月21日起归档 · 没有记录');
});

test('the delete row says what goes with the task', () => {
  assert.equal(deleteNote(0), '这项日课没有记录');
  assert.equal(deleteNote(1826), '连同 1,826 天的记录一起删除');
});

test('fixed-chapter edits use count fields and never write the bound scripture or chapter', () => {
  const v = view(); v.task.definition = { ...v.task.definition, scriptureId: 's', fixedChapterId: 'c', unit: '遍' };
  const d = draft(v); assert.equal(d.count.unit, '遍');
  assert.deepEqual(Object.keys(build(d).edit.details).sort(), ['baselineQuantity', 'longGoal', 'name', 'unit']);
});
