import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as panel from '../entry/src/main/ets/presentation/FreePanel.ts';
import {
  freeItems, freeSaveAction, freeSummaryLine, freeTotalText, orderScriptures, prefillCounts, stepCount, toggleChapter
} from '../entry/src/main/ets/presentation/FreePanel.ts';

const D = '2026-11-06';
const chapters = [{ id: 'c1', ordinal: 1, title: '序品' }, { id: 'c2', ordinal: 2, title: '方便品' }, { id: 'c3', ordinal: 3, title: '譬喻品' }];

test('empty library gives the direct create-and-return instruction', () => {
  assert.equal(panel.FREE_EMPTY_LIBRARY, '还没有经典。先新建一部，再回来选品目。');
});

test('free deletion names today or the original calendar date', () => {
  assert.equal(typeof panel.freeDeleteWarning, 'function');
  assert.equal(panel.freeDeleteWarning('2026-11-07', '2026-11-07'), '删除今天的自由记录？');
  assert.equal(panel.freeDeleteWarning('2026-11-06', '2026-11-07'), '删除11月6日的自由记录？');
});

test('scriptures of the day come first, then recently used, then the rest in creation order', () => {
  const all = [{ id: 'a', title: '甲' }, { id: 'b', title: '乙' }, { id: 'c', title: '丙' }, { id: 'd', title: '丁' }];
  assert.deepEqual(orderScriptures(all, ['c', 'b'], ['d']).map(s => s.id), ['d', 'c', 'b', 'a']);
});

test('chapters toggle on with one repeat and off again; counts never drop below one', () => {
  let counts = toggleChapter(new Map(), 'c2');
  assert.deepEqual([...counts], [['c2', 1]]);
  counts = stepCount(counts, 'c2', 1);
  assert.deepEqual([...counts], [['c2', 2]]);
  assert.deepEqual([...stepCount(new Map([['c2', 1]]), 'c2', -1)], [['c2', 1]]);
  assert.deepEqual([...toggleChapter(counts, 'c2')], []);
});

test('saved items follow chapter order and the total counts every repeat', () => {
  const counts = new Map([['c3', 1], ['c1', 2]]);
  assert.deepEqual(freeItems(chapters, counts), [{ chapterId: 'c1', repeatCount: 2 }, { chapterId: 'c3', repeatCount: 1 }]);
  assert.equal(freeTotalText(counts), '共 3 品次');
});

test('an existing day prefills its counts', () => {
  assert.deepEqual([...prefillCounts({ version: { id: 'f', revision: 1 }, items: [{ chapterId: 'c2', repeatCount: 2 }] })], [['c2', 2]]);
  assert.deepEqual([...prefillCounts(null)], []);
});

test('the button saves the day, deletes it when everything is cleared, or waits for a choice', () => {
  assert.deepEqual(freeSaveAction(D, D, 3, false), { label: '保存这天的自由选品', enabled: true, danger: false });
  assert.deepEqual(freeSaveAction(D, D, 0, true), { label: '删除这天的自由记录', enabled: true, danger: true });
  assert.deepEqual(freeSaveAction(D, D, 0, false), { label: '选择品目后保存', enabled: false, danger: false });
});

test('future saves require an existing record, including when chapters are selected', () => {
  assert.equal(freeSaveAction('2026-11-07', D, 1, false).enabled, false);
  assert.equal(freeSaveAction('2026-11-07', D, 0, false).enabled, false);
  assert.equal(freeSaveAction('2026-11-07', D, 1, true).enabled, true);
  assert.equal(freeSaveAction('2026-11-07', D, 0, true).danger, true);
});

test('the day summary names the scripture, the total and each chapter', () => {
  const line = { scriptureId: 's', title: '法华经', segmentUnit: '品', version: { id: 'f', revision: 1 }, instances: 4, items: [
    { chapterId: 'c2', ordinal: 2, title: '方便品', repeatCount: 1 }, { chapterId: 'c16', ordinal: 16, title: '如来寿量品', repeatCount: 2 },
    { chapterId: 'c25', ordinal: 25, title: '观世音菩萨普门品', repeatCount: 1 }] };
  assert.equal(freeSummaryLine(line), '法华经 · 4 品次 · 第2品 ×1 · 第16品 ×2 · 第25品 ×1');
  assert.equal(typeof panel.freeSummaryRows, 'function');
  assert.deepEqual(panel.freeSummaryRows(line), {
    title: '法华经 · 4 品次', detail: '第2品 ×1 · 第16品 ×2 · 第25品 ×1',
  });
});

test('today free rows retain a whole-sentence accessible press target and show a muted chevron', () => {
  const source = readFileSync(new URL('../entry/src/main/ets/pages/today/TodayPage.ets', import.meta.url), 'utf8');
  const rows = source.slice(source.indexOf('ForEach(this.view.freeDays'), source.indexOf(".id('today-list')"));
  assert.match(rows, /Text\(freeSummaryRows\(line\)\.title\)/);
  assert.match(rows, /Text\(freeSummaryRows\(line\)\.detail\)\.fontSize\(FS_NOTE\)\.fontColor\(\$r\('app.color.muted'\)\)/);
  assert.match(rows, /ICON_CHEVRON[\s\S]*app.color.muted/);
  assert.match(rows, /\}\.id\(`today-free-\$\{index\}`\)/);
  assert.match(rows, /accessibilityGroup\(true\)\.accessibilityText\(freeSummaryLine\(line\)\)/);
  assert.match(rows, /attributeModifier\(pressFeedback\)/);
  assert.match(rows, /top: index === 0 \? 1 : 0, bottom: 1/);
});

test('unit, scripture and chapter choices share a soft selected frame', () => {
  const read = path => readFileSync(new URL(`../entry/src/main/ets/pages/${path}.ets`, import.meta.url), 'utf8');
  const parts = read('form/FormParts');
  const frame = parts.slice(parts.indexOf('export class ChoiceFrame'), parts.indexOf('@ComponentV2', parts.indexOf('export class ChoiceFrame')));
  assert.match(frame, /implements AttributeModifier<CommonAttribute>/);
  assert.match(frame, /app.color.ink_soft/);
  assert.match(frame, /this.end \? 2 : 1/);
  assert.match(frame, /app.color.ink/);
  assert.match(parts.slice(parts.indexOf('export struct UnitChip')), /new ChoiceFrame\(this.selected, RADIUS_PILL, false, false, \$r\('app.color.surface'\)\)/);
  const full = read('today/FreeSheet');
  const free = full.slice(full.indexOf('  scriptureChoices()'), full.indexOf('  deleteConfirmation()'));
  assert.match(free, /new ChoiceFrame\(this.selectedScriptureId === scripture.id, RADIUS_PILL\)/);
  assert.match(free, /new ChoiceFrame\(this.counts.has\(chapter.id\), RADIUS_FIELD\)/);
  assert.doesNotMatch(free, /app.color.on_ink/);
  assert.equal((free.match(/fontWeight\([^\n]*FontWeight.Medium/g) ?? []).length >= 3, true);
});
