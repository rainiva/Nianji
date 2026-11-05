"""SQLite 离线模式约束校验，不属于鸿蒙生产代码。"""
import sqlite3
from pathlib import Path

con=sqlite3.connect(':memory:')
con.executescript(Path(__file__).with_name('schema_v1.sql').read_text('utf8'))
assert con.execute('PRAGMA foreign_keys').fetchone()[0]==1

def fail(sql, params):
    try:
        con.execute(sql,params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(f'expected integrity error: {sql}')

con.execute('INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES (?,?,?,?)',('S1','测试经',8,1))
con.execute('INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES (?,?,?,?)',('S2','另一经',2,1))
for i in range(1,9):
    con.execute('INSERT INTO scripture_chapter VALUES (?,?,?,?)',(f'C{i}','S1',i,f'第{i}品'))
con.execute('INSERT INTO scripture_chapter VALUES (?,?,?,?)',('X1','S2',1,'第1品'))
fail('INSERT INTO scripture_chapter VALUES (?,?,?,?)',('CX','S1',1,'重复第1品'))
con.execute('INSERT INTO task(id,kind,name,unit,scripture_id,active_from,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?,?)',('TSEQ','SEQUENTIAL','顺序诵经','品','S1','2026-11-01',1,1))
con.execute('INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?)',('TCOUNT','COUNT','念佛','声','2026-11-01',1,1))
con.execute('INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?)',('TFIX','COUNT','固定品','次','S1','C3','2026-11-01',1,1))
fail('INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?)',('BAD','COUNT','错误品','次','S2','C3','2026-11-01',1,1))
con.execute('INSERT INTO task_goal_version VALUES (?,?,?,?,?,?)',('G1','TCOUNT','2026-11-01',500,'[]',1))
con.execute('INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?)',('R1','TCOUNT','2026-11-05','DIRECT',320,1,1))
fail('INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?)',('R2','TCOUNT','2026-11-05','DIRECT',500,1,1))
fail('INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?)',('RZ','TCOUNT','2026-11-06','DIRECT',0,1,1))
con.execute('UPDATE daily_record SET actual_quantity=?,row_revision=row_revision+1 WHERE task_id=? AND local_date=? AND row_revision=?',(500,'TCOUNT','2026-11-05',1))
assert con.execute("SELECT actual_quantity,row_revision FROM daily_record WHERE id='R1'").fetchone()==(500,2)
assert con.execute('UPDATE daily_record SET actual_quantity=999 WHERE id=? AND row_revision=?',('R1',1)).rowcount==0
con.execute('INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?)',('RS','TCOUNT','2026-11-06','SUBTASK',None,1,1))
con.execute('INSERT INTO daily_subtask_detail VALUES (?,?,?,?)',('RS','morning','早课',200))
con.execute('INSERT INTO daily_subtask_detail VALUES (?,?,?,?)',('RS','evening','晚课',120))
assert con.execute("SELECT SUM(actual_quantity) FROM daily_subtask_detail WHERE record_id='RS'").fetchone()[0]==320
fail('INSERT INTO daily_subtask_detail VALUES (?,?,?,?)',('RS','bad','坏值',-1))
con.execute('INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?)',('F1','S1','2026-11-05',1,1))
con.execute('INSERT INTO free_chapter_item VALUES (?,?,?,?)',('F1','S1','C3',2))
fail('INSERT INTO free_chapter_item VALUES (?,?,?,?)',('F1','S1','X1',2))
fail('INSERT INTO free_chapter_item VALUES (?,?,?,?)',('F1','S1','C3',2))
con.commit()
print('PASS: 9-table SQLite schema + FK/UNIQUE/CHECK/CAS constraints smoke tests')
