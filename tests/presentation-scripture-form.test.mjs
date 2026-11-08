import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEGMENT_UNITS, buildScriptureSpec, lockHint, pastedTitles, pasteMismatch, resizeTitles, scriptureDeleteConfirm
} from '../entry/src/main/ets/presentation/ScriptureForm.ts';
import { openServices } from './support/fixture.mjs';

test('the segment shortcuts are the four common units', () => {
  assert.deepEqual(SEGMENT_UNITS, ['品', '卷', '分', '章']);
});

test('deleting a scripture is confirmed with its name', () => {
  assert.equal(scriptureDeleteConfirm('金刚经'), '删除「金刚经」？没有日课或记录引用它，删除后不能恢复。');
});

test('changing the count or the unit regenerates only the untouched titles', () => {
  assert.deepEqual(resizeTitles({ titles: [], edited: [] }, 3, '品'),
    { titles: ['第1品', '第2品', '第3品'], edited: [false, false, false] });
  const named = { titles: ['序品', '第2品', '第3品'], edited: [true, false, false] };
  assert.deepEqual(resizeTitles(named, 2, '卷'), { titles: ['序品', '第2卷'], edited: [true, false] });
  assert.deepEqual(resizeTitles(named, 0, '品'), named);
});

test('two custom names survive clearing and retyping the count, including invalid inputs', () => {
  const named = { titles: ['序品', '方便品'], edited: [true, true] };
  for (const count of [0, NaN, -1, 1.5, 1001]) {
    assert.equal(resizeTitles(named, count, '品'), named);
    assert.deepEqual(resizeTitles(resizeTitles(named, count, '品'), 2, '品').titles, named.titles);
  }
});

test('an existing unlocked scripture keeps edited names in its saved spec after shrinking and growing', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: ['序品', '方便品'] });
  const view = await scriptures.getScripture(id);
  assert.equal(view.locked, false);
  const existing = { titles: view.scripture.chapters.map(chapter => chapter.title), edited: [true, true] };
  const small = resizeTitles(existing, 1, '品');
  small.titles[0] = '新序品';
  const restored = resizeTitles(small, 2, '品');
  assert.deepEqual(buildScriptureSpec('法华经', '品', '2', restored.titles).spec.chapterTitles,
    ['新序品', '方便品']);
  await scriptures.updateScripture(id, buildScriptureSpec('法华经', '品', '2', restored.titles).spec);
  assert.deepEqual((await scriptures.getScripture(id)).scripture.chapters.map(chapter => chapter.title),
    ['新序品', '方便品']);
});

test('the scripture spec rejects a draft whose actual chapter count is invalid', () => {
  assert.deepEqual(buildScriptureSpec('经', '品', '2', []).error,
    { field: 'count', message: '段数须是 1 到 1,000 之间的整数' });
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
