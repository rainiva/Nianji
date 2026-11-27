import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../entry/src/main/ets/presentation/Errors.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

// ISO timestamps are displayed in the reader's local timezone, including across midnight.
const stamp = '2026-11-08T02:20:00Z';
const date = new Date(stamp);
const md = `${date.getMonth() + 1}月${date.getDate()}日`;
const hm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

test('backup filenames use the supplied practice date', async () => {
  const view = await import('../entry/src/main/ets/presentation/BackupView.ts');
  assert.equal(view.backupFileName('2026-11-08'), '念迹备份-2026-11-08.json');
});

test('export timestamp preserves the local wall clock and explicit timezone offset', async () => {
  const { backupTimestamp } = await import('../entry/src/main/ets/presentation/BackupView.ts');
  for (const at of [new Date('2026-11-08T02:20:03Z'), new Date('2026-01-01T23:59:59Z')]) {
    const actual = backupTimestamp(at);
    const pad = value => String(value).padStart(2, '0');
    const offset = -at.getTimezoneOffset();
    assert.equal(actual, `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`);
    assert.equal(Date.parse(actual), at.getTime());
  }
});

test('last export distinguishes never exported, same year and previous year', async () => {
  const view = await import('../entry/src/main/ets/presentation/BackupView.ts');
  assert.equal(view.lastExportLine(null, '2026-11-08'), '还没有导出过');
  assert.equal(view.lastExportLine(stamp, '2026-11-08'), `上次导出：${md}`);
  assert.equal(view.lastExportLine(stamp, '2027-01-01'), `上次导出：2026年${md}`);
});

test('confirmation contains local export time, grouped counts and replacement explanation', async () => {
  const view = await import('../entry/src/main/ets/presentation/BackupView.ts');
  assert.deepEqual(view.restoreSummary({ exportedAt: stamp, taskCount: 6, recordCount: 1234, scriptureCount: 2 }), [
    `备份日期：2026年${md} ${hm}`,
    '日课 6 项，记录 1,234 条',
    '恢复会替换本机全部念迹数据；恢复前会自动另存当前数据，之后可以还原',
  ]);
  assert.equal(view.beforeRestoreLine(stamp), `回到 ${md} ${hm} 恢复前的数据`);
});

test('backup refusals identify the reason and say original data is unchanged', () => {
  for (const [code, reason] of [
    ['BACKUP_NOT_JSON', '文件格式不对'],
    ['BACKUP_NOT_NIANJI', '不是念迹备份'],
    ['BACKUP_TOO_NEW', '由更新的念迹导出'],
    ['BACKUP_DAMAGED', '校验不一致'],
    ['BACKUP_INVALID', '格式或设置无效'],
    ['BACKUP_INCONSISTENT', '数据不一致'],
    ['BACKUP_SAVE_CURRENT_FAILED', '未能另存当前数据'],
  ]) {
    const text = errorMessage(new RuleViolation(code, 'internal details'), 'BACKUP');
    assert.ok(text.includes(reason), code);
    assert.ok(text.includes('原数据没有改动'), code);
    assert.ok(!text.includes('internal details'), code);
  }
});

test('backup interruption and postcommit failures never claim original data is unchanged', () => {
  const cases = [
    ['BACKUP_ROLLBACK_FAILED', '恢复中断，数据可能不完整；恢复前的数据已另存，可在设置里还原'],
    ['BACKUP_APPLY_SETTINGS_FAILED', '数据已恢复，部分显示或操作设置暂未生效，请重新打开念迹'],
    ['BACKUP_PROMOTE_FAILED', '数据已恢复，恢复前备份尚未整理完成，请重新打开念迹后核对'],
    ['BACKUP_EXPORT_FAILED', '导出没有完成，这个文件可能不完整，请重新导出'],
  ];
  for (const [code, expected] of cases) assert.equal(errorMessage(new RuleViolation(code, code), 'BACKUP'), expected);
});

test('the backup fallback is reserved for a caller with confirmed rollback', () => {
  assert.equal(errorMessage(new RuleViolation('BACKUP_RESTORE_FAILED', 'rolled back'), 'BACKUP'), '没有完成，原数据没有改动。请重试');
  assert.equal(errorMessage(new Error('confirmed rollback'), 'BACKUP'), '没有完成，原数据没有改动。请重试');
});

test('rollback plus recovery write failure never claims a recovery snapshot was saved', async () => {
  const { BackupRollbackError } = await import('../entry/src/main/ets/application/BackupService.ts');
  const { SqlRollbackError } = await import('../entry/src/main/ets/application/SqlPort.ts');
  const cause = new SqlRollbackError(new Error('commit'), new Error('rollback'));
  assert.equal(errorMessage(new BackupRollbackError(cause, false), 'BACKUP'),
    '恢复中断，数据可能不完整；恢复前的数据也未能另存，请保留已有备份并核对数据');
  assert.equal(errorMessage(new BackupRollbackError(cause, true), 'BACKUP'),
    '恢复中断，数据可能不完整；恢复前的数据已另存，可在设置里还原');
});

test('restore notes never promise a saved pre-restore copy that is still unsorted, and never repeat themselves', async () => {
  const view = await import('../entry/src/main/ets/presentation/BackupView.ts');
  const promote = new RuleViolation('BACKUP_PROMOTE_FAILED', '');
  assert.equal(view.systemRestoreNoticeText('SUCCESS', promote), '已从系统备份恢复念迹数据，但恢复前的备份尚未整理完成，请重新打开念迹后核对。');
  assert.equal(view.systemRestoreNoticeText('SUCCESS', null), '已从系统备份恢复念迹数据。恢复前的数据已另存，可在设置里还原。');
  assert.equal(view.restoreResultNote(false, false), '已恢复');
  assert.equal(view.restoreResultNote(false, false, true), '已还原');
  assert.equal(view.restoreResultNote(true, false), '数据已恢复，恢复前备份尚未整理完成，请重新打开念迹后核对');
  assert.equal(view.restoreResultNote(false, true), '数据已恢复，部分显示或操作设置暂未生效，请重新打开念迹');
  const both = view.restoreResultNote(true, true);
  assert.equal(both.split('数据已恢复').length, 2);
  assert.equal(both.split('请重新打开念迹').length, 2);
  assert.deepEqual([view.restoreButtonLabel(true, false), view.restoreButtonLabel(true, true), view.restoreButtonLabel(false, false)], ['还原', '正在还原…', '恢复']);
  assert.equal(view.EXPORT_DONE_NOTE, '已导出。文件含修习记录且未加密，请妥善保管');
  assert.deepEqual([view.EXPORT_DONE_NOTE, '已恢复', '已还原', both].map(view.backupNoteIsError), [false, false, false, true]);
});
