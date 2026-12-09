/** 合法备份数据始终经与界面相同的服务入口建立。 */
export async function populateBackup(s) {
  const date = '2026-11-05';
  const scriptureId = await s.scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: ['序品', '方便品', '譬喻品'] });
  const chapters = (await s.scriptures.getScripture(scriptureId)).scripture.chapters.map(c => c.id);
  const definition = { kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null, baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null };
  const countId = await s.tasks.createTask({ definition, activeFrom: '2026-11-01', goal: { dailyTarget: 5, subtasks: [{ key: null, name: '早课', target: 5 }] }, newScripture: null });
  await s.tasks.changeGoal(countId, { dailyTarget: 8, subtasks: [{ key: null, name: '晚课', target: 8 }] }, 'TODAY');
  // 改过一次长期目标，备份里才有一行被替换的旧目标。
  await s.tasks.updateDetails(countId, { name: '念佛', unit: '声', longGoal: 1000, baselineQuantity: 0 });
  await s.tasks.updateDetails(countId, { name: '念佛', unit: '声', longGoal: 5000, baselineQuantity: 0 });
  const goal = (await s.tasks.getTask(countId)).goals.at(-1);
  await s.records.replaceDailySubtasks({ taskId: countId, date, expected: null }, [{ key: goal.subtasks[0].key, quantity: 3 }]);
  const sequenceId = await s.tasks.createTask({ definition: { ...definition, kind: 'SEQUENTIAL', name: '通读', unit: null, scriptureId }, activeFrom: '2026-11-01', goal: { dailyTarget: null, subtasks: [] }, newScripture: null });
  await s.sequences.confirmEdit(await s.sequences.previewDay(sequenceId, date, 2), true);
  await s.freeDays.replaceFreeChapterDay({ scriptureId, date, expected: null }, [{ chapterId: chapters[0], repeatCount: 2 }]);
  // V1.1 三表（重复周期、暂停区间与每日回向备注）同样经规范用例写入，保证备份导出覆盖全部业务表。
  await s.tasks.changeSchedule(countId, { kind: 'WEEKLY', weekdays: [1, 3, 5] }, 'TOMORROW');
  await s.tasks.pauseTask(sequenceId, '2026-11-06', '2026-11-10');
  await s.notes.setNote(date, '愿以此功德，庄严佛净土。');
  await s.settings.setDayStartHour(4); await s.settings.setColorMode('DARK');
  return { date, scriptureId, chapters, countId, sequenceId };
}
