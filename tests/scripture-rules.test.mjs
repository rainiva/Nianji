import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkStructureChange, defaultChapterTitles, structureChanged, validateScriptureSpec
} from '../entry/src/main/ets/domain/Scripture.ts';
import { MAX_CHAPTERS } from '../entry/src/main/ets/domain/Sequential.ts';

const violation = code => error => error.code === code;
const spec = (count, unit = '品') => ({ title: '法华经', segmentUnit: unit, chapterTitles: defaultChapterTitles(count, unit) });

test('default chapter titles follow the segment unit', () => {
  assert.deepEqual(defaultChapterTitles(3, '卷'), ['第1卷', '第2卷', '第3卷']);
  assert.throws(() => defaultChapterTitles(0, '品'), violation('INVALID_CHAPTER_COUNT'));
  assert.throws(() => defaultChapterTitles(MAX_CHAPTERS + 1, '品'), violation('INVALID_CHAPTER_COUNT'));
});

test('a scripture needs a title, a unit and a name for every chapter', () => {
  assert.deepEqual(
    validateScriptureSpec({ title: ' 金刚经 ', segmentUnit: ' 分 ', chapterTitles: [' 法会因由分 '] }),
    { title: '金刚经', segmentUnit: '分', chapterTitles: ['法会因由分'] });
  assert.throws(() => validateScriptureSpec({ ...spec(2), title: ' ' }), violation('EMPTY_TITLE'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), segmentUnit: '' }), violation('EMPTY_UNIT'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), chapterTitles: [] }), violation('INVALID_CHAPTER_COUNT'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), chapterTitles: ['第1品', ' '] }), violation('EMPTY_CHAPTER_TITLE'));
});

test('a referenced scripture keeps its unit and chapter count', () => {
  const renamed = { ...spec(8), title: '妙法莲华经', chapterTitles: spec(8).chapterTitles.map(title => `${title}·改`) };
  assert.equal(structureChanged(spec(8), renamed), false);
  checkStructureChange(spec(8), renamed, true);
  assert.equal(structureChanged(spec(8), spec(7)), true);
  assert.equal(structureChanged(spec(8), spec(8, '卷')), true);
  assert.throws(() => checkStructureChange(spec(8), spec(7), true), violation('SCRIPTURE_LOCKED'));
  assert.throws(() => checkStructureChange(spec(8), spec(8, '卷'), true), violation('SCRIPTURE_LOCKED'));
  checkStructureChange(spec(8), spec(7), false);
});
