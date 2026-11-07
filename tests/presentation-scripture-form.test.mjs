import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEGMENT_UNITS, buildScriptureSpec, lockHint, pastedTitles, pasteMismatch, resizeTitles
} from '../entry/src/main/ets/presentation/ScriptureForm.ts';

test('the segment shortcuts are the four common units', () => {
  assert.deepEqual(SEGMENT_UNITS, ['品', '卷', '分', '章']);
});

test('changing the count or the unit regenerates only the untouched titles', () => {
  assert.deepEqual(resizeTitles({ titles: [], edited: [] }, 3, '品'),
    { titles: ['第1品', '第2品', '第3品'], edited: [false, false, false] });
  const named = { titles: ['序品', '第2品', '第3品'], edited: [true, false, false] };
  assert.deepEqual(resizeTitles(named, 2, '卷'), { titles: ['序品', '第2卷'], edited: [true, false] });
  assert.deepEqual(resizeTitles(named, 0, '品'), { titles: [], edited: [] });
});

test('pasted names are one per line and blank lines are ignored', () => {
  assert.deepEqual(pastedTitles(' 序品\r\n\n方便品 \n  \n譬喻品'), ['序品', '方便品', '譬喻品']);
});

test('the form becomes a scripture spec or points at the field to fix', () => {
  assert.deepEqual(buildScriptureSpec('法华经', '品', '2', ['序品', '方便品']),
    { spec: { title: '法华经', segmentUnit: '品', chapterTitles: ['序品', '方便品'] }, error: null });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '', []), { spec: null, error: { field: 'count', message: '请填写段数' } });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '1001', []),
    { spec: null, error: { field: 'count', message: '段数须是 1 到 1,000 之间的整数' } });
  assert.deepEqual(buildScriptureSpec('', '品', '2', ['序品', '方便品']), { spec: null, error: { field: 'title', message: '请填写名称' } });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '2', ['序品', ' ']), { spec: null, error: { field: 'chapters', message: '第2段的名称不能为空' } });
});

test('a referenced scripture explains what is locked', () => {
  assert.equal(lockHint(true), '已有记录引用：段数与顺序已锁定，只能改名称');
  assert.equal(lockHint(false), null);
});

test('a paste into a locked structure names the required line count', () => {
  assert.equal(pasteMismatch(28), '粘贴的行数须等于 28');
  assert.equal(pasteMismatch(1000), '粘贴的行数须等于 1000');
});
