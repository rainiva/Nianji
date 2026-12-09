import test from 'node:test';
import assert from 'node:assert/strict';
import {
  noteSheetTitle,
  noteCharCount,
  noteCountText,
  isNoteOverLimit,
  noteDeleteConfirm,
} from '../entry/src/main/ets/presentation/NoteSheetView.ts';

test('noteSheetTitle distinguishes today and historical dates', () => {
  assert.equal(noteSheetTitle('2026-12-09', '2026-12-09'), '今日回向与备注');
  assert.equal(noteSheetTitle('2026-12-05', '2026-12-09'), '12月5日 回向与备注');
});

test('noteCharCount and limit checks count Unicode code points', () => {
  assert.equal(noteCharCount('  愿以此功德  '), 5);
  assert.equal(noteCountText('🙏'.repeat(10)), '10 / 100');
  assert.equal(isNoteOverLimit('🙏'.repeat(100)), false);
  assert.equal(isNoteOverLimit('🙏'.repeat(101)), true);
});

test('noteDeleteConfirm formats single title, quote and left/right button labels', () => {
  assert.deepEqual(noteDeleteConfirm('2026-12-09', '2026-12-09', '  回向法界众生  '), {
    title: '删除今日回向与备注？',
    quote: '回向法界众生',
    confirmLabel: '确认删除',
    cancelLabel: '取消',
  });
  assert.deepEqual(noteDeleteConfirm('2026-12-01', '2026-12-09', '清净念佛'), {
    title: '删除12月1日回向与备注？',
    quote: '清净念佛',
    confirmLabel: '确认删除',
    cancelLabel: '取消',
  });
});
