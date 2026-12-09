import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from '../entry/src/main/ets/domain/Schema.ts';

// SQLite 参考约束；不代表 HarmonyOS ArkData 已验证（见技术设计“平台待核验”）。
function open() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const statement of SCHEMA_STATEMENTS) db.exec(statement);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S1','测试经',8,1)");
  run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S2','另一经',2,1)");
  for (let i = 1; i <= 8; i++) run('INSERT INTO scripture_chapter VALUES (?,?,?,?)', `C${i}`, 'S1', i, `第${i}品`);
  run("INSERT INTO scripture_chapter VALUES ('X1','S2',1,'第1品')");
  run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('TCOUNT','COUNT','念佛','声','2026-11-01',1,1)");
  return { db, run };
}

const rejects = fn => assert.throws(fn, /constraint failed/);
const insertTask = (run, id, kind, unit, scripture = null, chapter = null) => run(
  "INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES (?,?,'任务',?,?,?,'2026-11-01',1,1)",
  id, kind, unit, scripture, chapter);
const insertRecord = (run, id, date, mode = 'DIRECT', quantity = 5) => run(
  "INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,'TCOUNT',?,?,?,1,1)",
  id, date, mode, quantity);

test('schema records its version and enables foreign keys', () => {
  const { db } = open();
  assert.equal(db.prepare("SELECT value FROM app_meta WHERE key='schema_version'").get().value, String(SCHEMA_VERSION));
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
});

test('chapter ordinals are unique within a scripture', () => {
  const { run } = open();
  rejects(() => run("INSERT INTO scripture_chapter VALUES ('CX','S1',1,'重复第1品')"));
});

test('sequential tasks take their unit from the scripture', () => {
  const { run } = open();
  run("UPDATE scripture SET segment_unit='卷' WHERE id='S2'");
  insertTask(run, 'TSEQ', 'SEQUENTIAL', null, 'S1');
  rejects(() => insertTask(run, 'TSEQ2', 'SEQUENTIAL', '卷', 'S2'));
  rejects(() => insertTask(run, 'TC2', 'COUNT', null));
});

test('a fixed chapter must belong to its scripture', () => {
  const { run } = open();
  insertTask(run, 'TFIX', 'COUNT', '次', 'S1', 'C3');
  rejects(() => insertTask(run, 'BAD', 'COUNT', '次', 'S2', 'C3'));
});

test('dates must be real calendar dates', () => {
  const { run } = open();
  for (const bad of ['2026-02-30', '2026/11/4', '2026-11-5']) rejects(() => insertRecord(run, `R-${bad}`, bad));
  rejects(() => run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('TB','COUNT','x','声','2026-02-30',1,1)"));
  rejects(() => run("INSERT INTO task_goal_version VALUES ('G','TCOUNT','2026/11/01',500,'[]',1)"));
});

test('one record per task and day; zero is not a record', () => {
  const { run } = open();
  insertRecord(run, 'R1', '2026-11-05', 'DIRECT', 320);
  rejects(() => insertRecord(run, 'R2', '2026-11-05', 'DIRECT', 500));
  rejects(() => insertRecord(run, 'RZ', '2026-11-06', 'DIRECT', 0));
});

test('row revision supports optimistic updates', () => {
  const { db, run } = open();
  insertRecord(run, 'R1', '2026-11-05', 'DIRECT', 320);
  run("UPDATE daily_record SET actual_quantity=500,row_revision=row_revision+1 WHERE id='R1' AND row_revision=1");
  assert.deepEqual({ ...db.prepare("SELECT actual_quantity,row_revision FROM daily_record WHERE id='R1'").get() },
    { actual_quantity: 500, row_revision: 2 });
  assert.equal(run("UPDATE daily_record SET actual_quantity=999 WHERE id='R1' AND row_revision=1").changes, 0);
});

test('subtask details hold per-item quantities and reject negatives', () => {
  const { db, run } = open();
  insertRecord(run, 'RS', '2026-11-06', 'SUBTASK', null);
  run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
  run("INSERT INTO daily_subtask_detail VALUES ('RS','evening','晚课',120)");
  assert.equal(db.prepare("SELECT SUM(actual_quantity) AS total FROM daily_subtask_detail WHERE record_id='RS'").get().total, 320);
  rejects(() => run("INSERT INTO daily_subtask_detail VALUES ('RS','bad','坏值',-1)"));
});

test('free chapter items belong to their scripture and are unique per day', () => {
  const { run } = open();
  run("INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) VALUES ('F1','S1','2026-11-05',1,1)");
  run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)");
  rejects(() => run("INSERT INTO free_chapter_item VALUES ('F1','S1','X1',2)"));
  rejects(() => run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)"));
});

test('deleting a parent with children is restricted rather than cascaded', () => {
  const { run } = open();
  insertRecord(run, 'RS', '2026-11-06', 'SUBTASK', null);
  run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
  rejects(() => run("DELETE FROM daily_record WHERE id = 'RS'"));
  run("INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) VALUES ('F1','S1','2026-11-05',1,1)");
  run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)");
  rejects(() => run("DELETE FROM free_chapter_day WHERE id = 'F1'"));
});

test('date checks force calendar normalization so older SQLite cannot pass impossible dates', () => {
  // 设备上的 SQLite 3.44 对不带修饰符的 date(x) 原样返回 2026-02-30；'+0 days' 强制按日历换算。
  const checks = SCHEMA_STATEMENTS.join('\n').match(/date\([^)]*\)/g);
  assert.ok(checks.length > 0);
  for (const check of checks) assert.match(check, /^date\(\w+, '\+0 days'\)$/, check);
});

test('v3 tables enforce schedule, pause and daily_note constraints', () => {
  assert.equal(SCHEMA_VERSION, 3);
  const { run } = open();
  // task_schedule_version
  run("INSERT INTO task_schedule_version VALUES ('SV1','TCOUNT','2026-11-01','{\"kind\":\"EVERY_DAY\"}',1)");
  rejects(() => run("INSERT INTO task_schedule_version VALUES ('SV2','TCOUNT','2026-11-01','{\"kind\":\"EVERY_DAY\"}',1)"));
  rejects(() => run("INSERT INTO task_schedule_version VALUES ('SV3','MISSING','2026-11-02','{\"kind\":\"EVERY_DAY\"}',1)"));
  rejects(() => run("INSERT INTO task_schedule_version VALUES ('SV4','TCOUNT','2026-02-30','{\"kind\":\"EVERY_DAY\"}',1)"));
  // task_pause
  run("INSERT INTO task_pause VALUES ('P1','TCOUNT','2026-12-09',NULL,1,1)");
  run("INSERT INTO task_pause VALUES ('P2','TCOUNT','2026-11-01','2026-11-05',1,1)");
  rejects(() => run("INSERT INTO task_pause VALUES ('P3','TCOUNT','2026-12-09','2026-12-09',1,1)"));
  rejects(() => run("INSERT INTO task_pause VALUES ('P4','TCOUNT','2026-12-09','2026-12-08',1,1)"));
  rejects(() => run("INSERT INTO task_pause VALUES ('P5','MISSING','2026-12-09',NULL,1,1)"));
  rejects(() => run("INSERT INTO task_pause VALUES ('P6','TCOUNT','2026-02-30',NULL,1,1)"));
  rejects(() => run("INSERT INTO task_pause VALUES ('P7','TCOUNT','2026-12-09','2026-02-30',1,1)"));
  // daily_note
  run("INSERT INTO daily_note VALUES ('2026-12-09','愿以此功德',1,1)");
  rejects(() => run("INSERT INTO daily_note VALUES ('2026-12-09','重复',1,1)"));
  rejects(() => run("INSERT INTO daily_note VALUES ('2026-02-30','坏日期',1,1)"));
  rejects(() => run("INSERT INTO daily_note VALUES ('2026-12-10','',1,1)"));
  rejects(() => run("INSERT INTO daily_note VALUES ('2026-12-10',' 有空格 ',1,1)"));
  rejects(() => run(`INSERT INTO daily_note VALUES ('2026-12-10','${'佛'.repeat(101)}',1,1)`));
});
