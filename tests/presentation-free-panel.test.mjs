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

test('long volume libraries use two-line layout uniformly and picker layout adapts to custom titles, long titles and large scale', () => {
  assert.equal(panel.isLongChapterLibrary(chapters), false);
  const longChapters = [
    { id: 'v1', ordinal: 1, title: '忉利天宫神通品、分身集会品、观众生业缘品、阎浮众生业感品' },
    { id: 'v2', ordinal: 2, title: '短卷' },
  ];
  assert.equal(panel.isLongChapterLibrary(longChapters), true);
  assert.equal(panel.chapterHeadLabel(2, '卷'), '第2卷');
  assert.equal(panel.chapterRowCount(0), 1);
  assert.equal(panel.chapterRowCount(3), 1);
  assert.equal(panel.chapterRowCount(8), 2);
  assert.equal(panel.chapterRowCount(13), 3);
  assert.equal(panel.chapterRowCount(28), 3);

  const defaultOnly = [
    { id: 'd1', ordinal: 1, title: '第1品' },
    { id: 'd2', ordinal: 2, title: '第2品' },
  ];
  assert.equal(panel.hasCustomChapterTitles(defaultOnly, '品'), false);
  assert.equal(panel.hasCustomChapterTitles(chapters, '品'), true);
  assert.equal(panel.freePickerLayout(defaultOnly, '品', false), 'COMPACT_GRID');
  assert.equal(panel.freePickerLayout(defaultOnly, '品', true), 'COMPACT_GRID');
  assert.equal(panel.freePickerLayout(chapters, '品', false), 'TWO_COLUMN_CARDS');
  assert.equal(panel.freePickerLayout(chapters, '品', true), 'ONE_COLUMN_CARDS');
  assert.equal(panel.freePickerLayout(longChapters, '卷', false), 'ONE_COLUMN_CARDS');
  assert.equal(panel.freePickerColumns('COMPACT_GRID'), 5);
  assert.equal(panel.freePickerColumns('TWO_COLUMN_CARDS'), 2);
  assert.equal(panel.freePickerColumns('ONE_COLUMN_CARDS'), 1);
  assert.equal(panel.freeCardSubtitle({ id: 'd1', ordinal: 1, title: '第1品' }, '品'), '');
  assert.equal(panel.freeCardSubtitle({ id: 'c1', ordinal: 1, title: '忉利天宫神通品' }, '品'), '忉利天宫神通品');
  assert.equal(panel.freeCardGridHeight(2, 'TWO_COLUMN_CARDS'), 58);
  assert.equal(panel.freeCardGridHeight(4, 'TWO_COLUMN_CARDS'), 124);
  assert.equal(panel.freeCardGridHeight(6, 'TWO_COLUMN_CARDS'), 190);
  assert.equal(panel.freeCardGridHeight(13, 'TWO_COLUMN_CARDS'), 216);
  assert.equal(panel.freeCardGridHeight(2, 'ONE_COLUMN_CARDS'), 124);
  assert.equal(panel.freeCardGridHeight(5, 'ONE_COLUMN_CARDS'), 216);
});

test('free deletion names today or the original calendar date and counts removed instances', () => {
  assert.equal(typeof panel.freeDeleteWarning, 'function');
  assert.equal(panel.freeDeleteWarning('2026-11-07', '2026-11-07'), '删除今日的自由选品？');
  assert.equal(panel.freeDeleteWarning('2026-11-06', '2026-11-07'), '删除11月6日的自由选品？');
  assert.equal(panel.freeDeleteTitle('2026-11-07', '2026-11-07', 4), '删除今日 4 品次记录？');
  assert.equal(panel.freeDeleteTitle('2026-11-06', '2026-11-07', 1200), '删除11月6日 1,200 品次记录？');
  assert.equal(panel.freeDeleteNote(4), '统计将减少 4 品次');
  assert.equal(panel.freeDeleteNote(1200), '统计将减少 1,200 品次');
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

test('the button saves selected chapters and disables safely instead of turning into delete when cleared', () => {
  assert.deepEqual(freeSaveAction(D, D, 3, false), { label: '保存今日自由选品', enabled: true, danger: false });
  assert.deepEqual(freeSaveAction('2026-11-05', D, 3, false), { label: '保存11月5日自由选品', enabled: true, danger: false });
  assert.deepEqual(freeSaveAction(D, D, 0, true), { label: '选择品目后保存', enabled: false, danger: false });
  assert.deepEqual(freeSaveAction('2026-11-05', D, 0, true), { label: '选择品目后保存', enabled: false, danger: false });
  assert.deepEqual(freeSaveAction(D, D, 0, false), { label: '选择品目后保存', enabled: false, danger: false });
});

test('future saves require an existing record, including when chapters are selected', () => {
  assert.deepEqual(freeSaveAction('2026-11-07', D, 1, false), { label: '只能修改已有记录', enabled: false, danger: false });
  assert.equal(freeSaveAction('2026-11-07', D, 0, false).enabled, false);
  assert.equal(freeSaveAction('2026-11-07', D, 1, true).enabled, true);
  assert.deepEqual(freeSaveAction('2026-11-07', D, 0, true), { label: '选择品目后保存', enabled: false, danger: false });
});

test('the day summary names the scripture, the total and each chapter (titles for 1-2 items, compact ordinals for 3+)', () => {
  const three = { scriptureId: 's', title: '法华经', segmentUnit: '品', version: { id: 'f', revision: 1 }, instances: 4, items: [
    { chapterId: 'c2', ordinal: 2, title: '方便品', repeatCount: 1 }, { chapterId: 'c16', ordinal: 16, title: '如来寿量品', repeatCount: 2 },
    { chapterId: 'c25', ordinal: 25, title: '观世音菩萨普门品', repeatCount: 1 }] };
  assert.equal(freeSummaryLine(three), '法华经 · 4 品次 · 第2品 ×1 · 第16品 ×2 · 第25品 ×1');
  assert.equal(typeof panel.freeSummaryRows, 'function');
  assert.deepEqual(panel.freeSummaryRows(three), {
    scriptureTitle: '法华经', countText: '4 品次',
    title: '法华经 · 4 品次', detail: '第2品 ×1 · 第16品 ×2 · 第25品 ×1',
  });

  const two = { scriptureId: 'd', title: '地藏菩萨本愿经', segmentUnit: '品', version: { id: 'f2', revision: 1 }, instances: 2, items: [
    { chapterId: 'd1', ordinal: 1, title: '忉利天宫神通品', repeatCount: 1 },
    { chapterId: 'd13', ordinal: 13, title: '嘱累人天品', repeatCount: 1 }] };
  assert.equal(panel.freeSummaryRows(two).detail, '第1品 忉利天宫神通品 ×1 · 第13品 嘱累人天品 ×1');
  assert.equal(freeSummaryLine(two), '地藏菩萨本愿经 · 2 品次 · 第1品 忉利天宫神通品 ×1 · 第13品 嘱累人天品 ×1');

  const defaultTitle = { scriptureId: 'x', title: '经名', segmentUnit: '卷', version: { id: 'f3', revision: 1 }, instances: 1, items: [
    { chapterId: 'x1', ordinal: 1, title: '第1卷', repeatCount: 1 }] };
  assert.equal(panel.freeSummaryRows(defaultTitle).detail, '第1卷 ×1');
});

test('today and history free rows align scripture title left and count+chevron right like task cards', () => {
  const today = readFileSync(new URL('../entry/src/main/ets/pages/today/TodayPage.ets', import.meta.url), 'utf8');
  const todayRows = today.slice(today.indexOf('ForEach(this.view.freeDays'), today.indexOf(".id('today-list')"));
  assert.match(todayRows, /Text\(freeSummaryRows\(line\)\.scriptureTitle\)/);
  assert.match(todayRows, /Text\(freeSummaryRows\(line\)\.countText\)/);
  assert.match(todayRows, /Text\(freeSummaryRows\(line\)\.detail\)[\s\S]*?\.fontSize\(FS_NOTE\)\.fontColor\(\$r\('app\.color\.muted'\)\)/);
  assert.match(todayRows, /ICON_CHEVRON,\s*iconSize:\s*15,\s*color:\s*\$r\('app\.color\.muted'\)/);
  assert.match(todayRows, /\.id\(`today-free-\$\{index\}`\)/);
  assert.match(todayRows, /accessibilityGroup\(true\)\.accessibilityText\(freeSummaryLine\(line\)\)/);
  assert.match(todayRows, /attributeModifier\(cardRestFeedback\)/);
  assert.match(todayRows, /RADIUS_CARD/);

  const history = readFileSync(new URL('../entry/src/main/ets/pages/history/HistoryPage.ets', import.meta.url), 'utf8');
  const historyRows = history.slice(history.indexOf('ForEach(this.view.freeDays'), history.indexOf('未记录退回宣纸面平铺'));
  assert.match(historyRows, /Text\(freeSummaryRows\(line\)\.scriptureTitle\)/);
  assert.match(historyRows, /Text\(freeSummaryRows\(line\)\.countText\)/);
  assert.match(historyRows, /ICON_CHEVRON,\s*iconSize:\s*16,\s*color:\s*\$r\('app\.color\.muted'\)/);
  assert.match(historyRows, /\.id\(`history-free-\$\{index\}`\)/);
});

test('unit and chapter choices use soft selected frames while free scriptures use borderless ink-bar tabs', () => {
  const read = path => readFileSync(new URL(`../entry/src/main/ets/pages/${path}.ets`, import.meta.url), 'utf8');
  const parts = read('form/FormParts');
  const frame = parts.slice(parts.indexOf('export class ChoiceFrame'), parts.indexOf('@ComponentV2', parts.indexOf('export class ChoiceFrame')));
  assert.match(frame, /implements AttributeModifier<CommonAttribute>/);
  assert.match(frame, /app.color.ink_soft/);
  assert.match(frame, /this.end \? 1\.4 : this.selectedBorderWidth/);
  assert.match(frame, /app.color.ink/);
  assert.match(parts.slice(parts.indexOf('export struct UnitChip')), /new ChoiceFrame\(this.selected, RADIUS_PILL\)/);
  const full = read('today/FreeSheet');
  const free = full.slice(full.indexOf('  scriptureChoices()'), full.indexOf('  editorContent()'));
  assert.match(free, /\.width\(20\)\s*\.height\(2\)\s*\.borderRadius\(RADIUS_PILL\)\s*\.backgroundColor\(\$r\('app\.color\.ink'\)\)/);
  assert.match(free, /new ChoiceFrame\(this\.counts\.has\(chapter\.id\), RADIUS_FIELD, false, false,\s*\$r\('app\.color\.surface'\), \$r\('app\.color\.card_border'\), 0\.75, 0\.75, \$r\('app\.color\.ink_border_btn'\)\)/);
  assert.doesNotMatch(free, /app.color.on_ink/);
  assert.equal((free.match(/fontWeight\([^\n]*FontWeight.Medium/g) ?? []).length >= 2, true);
});
