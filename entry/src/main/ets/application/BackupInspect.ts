/** 外部文件的校验边界；除摘要计算外均为纯校验，不读取数据库。 */
import { RuleViolation } from '../domain/DailyRecord';
import { isValidLocalDate } from '../domain/LocalDate';
import { SCHEMA_VERSION } from '../domain/Schema';
import { ADDED_IN_VERSION_2, ADDED_IN_VERSION_3, BACKUP_FORMAT, BACKUP_FORMAT_VERSION, BACKUP_TABLES, canonicalJson, OLDEST_READABLE_VERSION, type BackupDocument, type BackupSummary, type BackupTable } from './BackupFormat';
import type { Digest } from './BackupPorts';
import { parseSettings } from './SettingsService';

function invalid(reason: string): never { throw new RuleViolation('BACKUP_INVALID', reason); }
function objectOf(value: Object | null, label: string): Record<string, Object | null> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid(`${label} 必须是对象`);
  return value as Record<string, Object | null>;
}
/** 拒绝被自动归一化的无效日期，以及缺失时区或无效偏移。 */
export function isBackupTime(value: Object | null): boolean {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return false;
  return isValidLocalDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

function checkRows(value: Object | null, spec: BackupTable): void {
  if (!Array.isArray(value)) invalid(`缺少 ${spec.key} 数组`);
  const identities = new Set<string>();
  const positions = new Set<number>();
  for (const item of value as Object[]) {
    const row = objectOf(item, spec.key);
    for (const column of spec.columns) {
      const field = row[column.name];
      if (field === null && column.nullable && column.pk === 0) continue;
      if (column.type === 'TEXT' ? typeof field !== 'string' : typeof field !== 'number' || !Number.isSafeInteger(field)) invalid(`${spec.key}.${column.name} 类型不正确`);
      if (column.pk > 0 && (typeof field !== 'string' || field.length === 0)) invalid(`${spec.key} 主键为空`);
    }
    const primary = spec.columns.filter((column): boolean => column.pk > 0).sort((a, b): number => a.pk - b.pk);
    const identity = canonicalJson(primary.map((column): Object | null => row[column.name]));
    if (identities.has(identity)) invalid(`${spec.key} 主键重复`);
    identities.add(identity);
    if (spec.key === 'scriptures') {
      const position = row['list_position'];
      if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < 1 || positions.has(position)) invalid('经典列表顺序不正确');
      positions.add(position);
    }
  }
  if (spec.key === 'scriptures') for (let i = 1; i <= positions.size; i++) if (!positions.has(i)) invalid('经典列表顺序不连续');
}

export async function parseBackup(text: string, digest: Digest): Promise<BackupDocument> {
  let parsed: Object | null = null;
  try { parsed = JSON.parse(text) as Object; }
  catch (_) { throw new RuleViolation('BACKUP_NOT_JSON', '文件不是有效的 JSON'); }
  const doc = objectOf(parsed, '备份');
  if (doc['format'] !== BACKUP_FORMAT) throw new RuleViolation('BACKUP_NOT_NIANJI', '文件不是念迹备份');
  for (const key of ['backupFormatVersion', 'schemaVersion']) {
    const version = doc[key]; const supported = key === 'schemaVersion' ? SCHEMA_VERSION : BACKUP_FORMAT_VERSION;
    if (typeof version !== 'number' || !Number.isSafeInteger(version)) invalid(`${key} 类型不正确`);
    if (typeof version === 'number' && version > supported) throw new RuleViolation('BACKUP_TOO_NEW', '这份备份由更新的念迹导出');
    if ((version as number) < OLDEST_READABLE_VERSION) invalid(`${key} 不受支持`);
  }
  // 两个版本号一起升：版本 1/2/3 各自一致；混搭不是念迹导出的文件。
  if (doc['backupFormatVersion'] !== doc['schemaVersion']) invalid('格式版本与结构版本不一致');
  const version = doc['schemaVersion'] as number;
  const absentKeys: string[] = [];
  if (version < 2) absentKeys.push(...ADDED_IN_VERSION_2);
  if (version < 3) absentKeys.push(...ADDED_IN_VERSION_3);
  if (typeof doc['datasetId'] !== 'string' || (doc['datasetId'] as string).trim().length === 0) invalid('缺少数据集身份');
  if (!isBackupTime(doc['exportedAt'])) invalid('备份时间不正确');
  const payload = objectOf(doc['payload'], 'payload');
  if (typeof doc['payloadHashSha256'] !== 'string' || !/^[a-f0-9]{64}$/.test(doc['payloadHashSha256'] as string)) invalid('缺少有效摘要');
  let canonicalPayload: string = '';
  try { canonicalPayload = canonicalJson(payload); }
  catch (error) {
    if (error instanceof RangeError) invalid('备份内容嵌套过深');
    throw error;
  }
  if (await digest.sha256Hex(canonicalPayload) !== doc['payloadHashSha256']) throw new RuleViolation('BACKUP_DAMAGED', '备份内容与摘要不符');
  for (const spec of BACKUP_TABLES) {
    if (absentKeys.includes(spec.key)) {
      if (payload[spec.key] !== undefined) invalid(`版本 ${version} 的备份不应有 ${spec.key}`);
      continue;
    }
    checkRows(payload[spec.key], spec);
  }
  const settings = objectOf(payload['settings'], 'settings');
  try { parseSettings(settings as Record<string, string>); }
  catch (error) { invalid(`设置不正确：${error instanceof Error ? error.message : String(error)}`); }
  // 摘要已按原文核对；读入后把旧版本缺的表补成空数组，之后的恢复与比较按当前格式处理。
  for (const key of absentKeys) payload[key] = [];
  return parsed as BackupDocument;
}

export function backupSummary(backup: BackupDocument): BackupSummary {
  return { exportedAt: backup.exportedAt, taskCount: backup.payload.tasks.length,
    recordCount: backup.payload.dailyRecords.length + backup.payload.freeDays.length, scriptureCount: backup.payload.scriptures.length };
}
