"""SQLite 参考模式的约束测试；不代表 HarmonyOS ArkData 已验证。"""
import sqlite3
import unittest
from pathlib import Path

SCHEMA = Path(__file__).resolve().parent.parent / 'reference' / 'schema.sql'


class SchemaTest(unittest.TestCase):
    def setUp(self):
        self.con = sqlite3.connect(':memory:')
        self.con.executescript(SCHEMA.read_text('utf8'))
        ex = self.con.execute
        ex("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S1','测试经',8,1)")
        ex("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S2','另一经',2,1)")
        for i in range(1, 9):
            ex('INSERT INTO scripture_chapter VALUES (?,?,?,?)', (f'C{i}', 'S1', i, f'第{i}品'))
        ex("INSERT INTO scripture_chapter VALUES ('X1','S2',1,'第1品')")
        ex("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) "
           "VALUES ('TCOUNT','COUNT','念佛','声','2026-11-01',1,1)")

    def rejects(self, sql, params=()):
        with self.assertRaises(sqlite3.IntegrityError, msg=sql):
            self.con.execute(sql, params)

    def insert_task(self, task_id, kind, unit, scripture=None, chapter=None):
        self.con.execute(
            'INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) '
            "VALUES (?,?,?,?,?,?,'2026-11-01',1,1)", (task_id, kind, '任务', unit, scripture, chapter))

    def insert_record(self, record_id, date, mode='DIRECT', quantity=5, task='TCOUNT'):
        self.con.execute(
            'INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) '
            'VALUES (?,?,?,?,?,1,1)', (record_id, task, date, mode, quantity))

    def test_foreign_keys_enabled(self):
        self.assertEqual(self.con.execute('PRAGMA foreign_keys').fetchone()[0], 1)

    def test_chapter_ordinal_unique(self):
        self.rejects("INSERT INTO scripture_chapter VALUES ('CX','S1',1,'重复第1品')")

    def test_sequential_unit_comes_from_scripture(self):
        self.con.execute("UPDATE scripture SET segment_unit='卷' WHERE id='S2'")
        self.insert_task('TSEQ', 'SEQUENTIAL', None, 'S1')
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_task('TSEQ2', 'SEQUENTIAL', '卷', 'S2')
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_task('TC2', 'COUNT', None)

    def test_fixed_chapter_must_belong_to_scripture(self):
        self.insert_task('TFIX', 'COUNT', '次', 'S1', 'C3')
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_task('BAD', 'COUNT', '次', 'S2', 'C3')

    def test_dates_must_be_real(self):
        for bad in ('2026-02-30', '2026/11/4', '2026-11-5'):
            with self.assertRaises(sqlite3.IntegrityError, msg=bad):
                self.insert_record(f'R-{bad}', bad)
        self.rejects("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) "
                     "VALUES ('TB','COUNT','x','声','2026-02-30',1,1)")
        self.rejects("INSERT INTO task_goal_version VALUES ('G','TCOUNT','2026/11/01',500,'[]',1)")

    def test_one_record_per_task_and_day(self):
        self.insert_record('R1', '2026-11-05', quantity=320)
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_record('R2', '2026-11-05', quantity=500)

    def test_zero_is_not_a_record(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_record('RZ', '2026-11-06', quantity=0)

    def test_optimistic_revision_update(self):
        self.insert_record('R1', '2026-11-05', quantity=320)
        ex = self.con.execute
        ex("UPDATE daily_record SET actual_quantity=500,row_revision=row_revision+1 WHERE id='R1' AND row_revision=1")
        self.assertEqual(ex("SELECT actual_quantity,row_revision FROM daily_record WHERE id='R1'").fetchone(), (500, 2))
        self.assertEqual(ex("UPDATE daily_record SET actual_quantity=999 WHERE id='R1' AND row_revision=1").rowcount, 0)

    def test_subtask_details(self):
        self.insert_record('RS', '2026-11-06', mode='SUBTASK', quantity=None)
        self.con.execute("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)")
        self.con.execute("INSERT INTO daily_subtask_detail VALUES ('RS','evening','晚课',120)")
        total = self.con.execute("SELECT SUM(actual_quantity) FROM daily_subtask_detail WHERE record_id='RS'").fetchone()[0]
        self.assertEqual(total, 320)
        self.rejects("INSERT INTO daily_subtask_detail VALUES ('RS','bad','坏值',-1)")

    def test_free_items_belong_to_their_scripture(self):
        self.con.execute("INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) "
                         "VALUES ('F1','S1','2026-11-05',1,1)")
        self.con.execute("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)")
        self.rejects("INSERT INTO free_chapter_item VALUES ('F1','S1','X1',2)")
        self.rejects("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)")


if __name__ == '__main__':
    unittest.main()
