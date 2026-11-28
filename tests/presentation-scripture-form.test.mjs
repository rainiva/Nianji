import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEGMENT_UNITS, buildScriptureSpec, builtinFilledHint, builtinForm, builtinRowLabel, builtinSize, lockHint,
  pastedTitles, pasteMismatch, resizeTitles, scriptureDeleteBlocked, scriptureDeleteConfirm, scriptureDeleteTitle
} from '../entry/src/main/ets/presentation/ScriptureForm.ts';
import { BUILTIN_SCRIPTURES } from '../entry/src/main/ets/domain/BuiltinScriptures.ts';
import { openServices } from './support/fixture.mjs';

test('a built-in scripture fills the whole form, its names counted as typed by the user', () => {
  const fahua = BUILTIN_SCRIPTURES.find(item => item.id === 'fahua-juan');
  const form = builtinForm(fahua);
  assert.deepEqual(form, {
    title: '妙法莲华经', unit: '卷', countText: '7', customUnit: false,
    draft: { titles: fahua.chapterTitles, edited: Array(7).fill(true) }
  });
  // 填入替换整张表单：不带上一份草稿暂存的段名，也不与内置名单共用数组。
  assert.equal('rememberedTitles' in form.draft, false);
  form.draft.titles[0] = '改过';
  assert.equal(fahua.chapterTitles[0], '序品、方便品');
  // 之后改段数，品名不会被冲回“第N卷”。
  const grown = resizeTitles(builtinForm(fahua).draft, 8, '卷');
  assert.deepEqual(grown.titles, [...fahua.chapterTitles, '第8卷']);
  assert.deepEqual(buildScriptureSpec(form.title, form.unit, form.countText, builtinForm(fahua).draft.titles).spec,
    { title: '妙法莲华经', segmentUnit: '卷', chapterTitles: fahua.chapterTitles });
});

test('built-in rows and the filled hint name the count and unit', () => {
  const fahua = BUILTIN_SCRIPTURES.find(item => item.id === 'fahua-juan');
  assert.equal(builtinSize(fahua), '7 卷');
  assert.equal(builtinRowLabel(fahua), '妙法莲华经，7 卷');
  assert.equal(builtinFilledHint(fahua), '已填入妙法莲华经 7 卷，可再修改');
  assert.equal(builtinSize(BUILTIN_SCRIPTURES.find(item => item.id === 'jingang-fen')), '32 分');
});

test('a built-in unit outside the shortcuts is marked as typed in', () => {
  assert.deepEqual(BUILTIN_SCRIPTURES.map(item => builtinForm(item).customUnit), Array(6).fill(false));
  const item = { id: 'x', title: '某经', segmentUnit: '会', chapterTitles: ['初会'] };
  assert.equal(builtinForm(item).customUnit, true);
});

test('the segment shortcuts are the four common units', () => {
  assert.deepEqual(SEGMENT_UNITS, ['品', '卷', '分', '章']);
});

test('deleting a scripture states its title and the free-chapter days that go with it', () => {
  assert.equal(scriptureDeleteTitle('法华经'), '删除「法华经」？');
  assert.equal(scriptureDeleteConfirm(0), '尚无日课或记录引用，删除后无法恢复');
  assert.equal(scriptureDeleteConfirm(12), '12 天的自由选品记录将一并删除，无法恢复');
  assert.equal(scriptureDeleteConfirm(1200), '1,200 天的自由选品记录将一并删除，无法恢复');
});

test('a scripture used by tasks names them instead of offering deletion', () => {
  const today = '2026-11-05';
  const use = (name, archivedFrom = null) => ({ name, window: { kind: 'SEQUENTIAL', activeFrom: '2026-10-01', archivedFrom } });
  assert.equal(scriptureDeleteBlocked([], today), null);
  assert.equal(scriptureDeleteBlocked([use('早课金刚经', '2026-11-05')], today),
    '被「早课金刚经」（已归档）引用，删除那项日课后才能删除这部经典');
  // 只安排了以后归档的仍在用。
  assert.equal(scriptureDeleteBlocked([use('早课金刚经', '2026-11-06')], today),
    '被「早课金刚经」引用，归档并删除那项日课后才能删除这部经典');
  assert.equal(scriptureDeleteBlocked([use('甲', '2026-11-01'), use('乙')], today),
    '被「甲」（已归档）、「乙」引用，归档并删除这些日课后才能删除这部经典');
  assert.equal(scriptureDeleteBlocked([use('甲', '2026-11-01'), use('乙', '2026-11-02')], today),
    '被「甲」（已归档）、「乙」（已归档）引用，删除这些日课后才能删除这部经典');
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
  assert.equal(lockHint(true), '已有日课或记录引用：分段单位与段数已锁定，只能改名称');
  assert.equal(lockHint(false), null);
});

test('a paste into a locked structure names the required line count', () => {
  assert.equal(pasteMismatch(28), '粘贴的行数须等于 28');
  assert.equal(pasteMismatch(1000), '粘贴的行数须等于 1000');
});

test('scripture delete note says what goes with it; an emptied custom unit reads as 段', async () => {
  const form = await import('../entry/src/main/ets/presentation/ScriptureForm.ts');
  assert.equal(form.scriptureDeleteNote(0), '没有日课或记录引用');
  assert.equal(form.scriptureDeleteNote(1200), '连同 1,200 天的自由选品记录一起删除');
  assert.deepEqual([form.shownUnit(''), form.shownUnit('  '), form.shownUnit('卷')], ['段', '段', '卷']);
});
