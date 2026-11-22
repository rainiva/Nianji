// Node checks layout bindings; navigation decisions are tested through the pure presentation module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sessions from '../entry/src/main/ets/presentation/SheetSessions.ts';

const read = name => readFileSync(new URL(`../entry/src/main/ets/pages/${name}.ets`, import.meta.url), 'utf8');
const free = read('today/FreeSheet');
const today = read('today/TodayPage');
const section = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end));

test('plus menu items share padding and a start-aligned parent', () => {
  const menu = section(today, '  addMenu(): void {', '  pageHead(): void {');
  const paddings = [...menu.matchAll(/\.padding\(\{ left: (\d+), right: (\d+), top: (\d+), bottom: (\d+) \}\)/g)];
  assert.equal(paddings.length, 2);
  assert.deepEqual(paddings[0].slice(1), paddings[1].slice(1));
  assert.match(menu, /\}\s*\.alignItems\(HorizontalAlign.Start\)\s*\.padding\(\{ top: 6, bottom: 6 \}\)/);
});

test('empty and deletion copy are bound to the presentation layer', () => {
  assert.match(free, /Text\(FREE_EMPTY_LIBRARY\)/);
  assert.match(free, /Text\(freeDeleteWarning\(this.date, this.today\)\)/);
});

test('chapter names and accessibility use the shared label with the selected unit', () => {
  assert.match(free, /this.segmentUnit = state.segmentUnit/);
  assert.equal([...free.matchAll(/chapterLabel\(chapter.ordinal, chapter.title, this.segmentUnit\)/g)].length, 4);
  assert.doesNotMatch(free, /第\$\{chapter.ordinal\}品/);
});

test('scripture chips align left and chapter grid has a cap without fixed height', () => {
  const chips = section(free, '  scriptureChoices(): void {', '  chapterChoices(): void {');
  assert.match(chips, /\.align\(Alignment.Start\)/);
  const choices = section(free, '  chapterChoices(): void {', '  deleteConfirmation(): void {');
  assert.match(choices, /\.constraintSize\(\{ maxHeight: stackedAt\(textScaleSignal.fontScale\) \? undefined : CHIP_GRID_HEIGHT \}\)/);
  assert.doesNotMatch(choices, /\.height\(CHIP_GRID_HEIGHT\)/);
  assert.match(choices, /\.height\(stackedAt\(textScaleSignal.fontScale\) \? undefined : SELECTED_LIST_HEIGHT\)/);
  assert.equal([...choices.matchAll(/\.height\(stackedAt\(textScaleSignal.fontScale\) \? STEPPER_LARGE : BUTTON_HEIGHT\)/g)].length, 2);
  assert.equal([...choices.matchAll(/\.responseRegion\(stackedAt\(textScaleSignal.fontScale\)/g)].length, 2);
  assert.doesNotMatch(choices, /\.padding\(\{ top: 4, bottom: 4 \}\)/);
});

test('today free heading is a small muted secondary label', () => {
  assert.match(today, /Text\('今天的自由选品'\)\.fontSize\(FS_NOTE\)\.fontColor\(\$r\('app.color.muted'\)\)/);
});

test('create scripture pop reopens through a fresh host request for the original date', () => {
  const sheets = new sessions.SheetSessions();
  assert.equal(typeof sheets.finishClose, 'function');
  const original = { id: 4, kind: 'FREE', date: '2026-11-06', task: null, scriptureId: null, dayScriptureIds: ['old'] };
  const session = sheets.open(original);
  let cleaned = false;
  const decision = sheets.finishClose(session, true, session, original, () => { cleaned = true; });
  assert.equal(cleaned, true);
  assert.equal(sheets.current, null, 'sheet cleanup must precede navigation');
  assert.deepEqual(decision, { open: null, create: original });
  for (const result of ['new-scripture', undefined, null, '', 42]) {
    assert.deepEqual(sessions.reopenAfterCreate(original, result, true),
      result === 'new-scripture' ? { ...original, id: 5, scriptureId: result } : null);
    assert.equal(sessions.reopenAfterCreate(original, result, false), null);
  }
  assert.equal(sheets.finishClose(session, true, session, original, () => assert.fail('late cleanup')), null);
});

test('pending requests win over create navigation and a dead host does nothing', () => {
  const sheets = new sessions.SheetSessions();
  assert.equal(typeof sheets.finishClose, 'function');
  const original = { id: 1, kind: 'FREE', date: '2026-11-06', task: null, scriptureId: null, dayScriptureIds: [] };
  const session = sheets.open(original);
  const pending = { ...original, id: 2 };
  sheets.open(pending);
  assert.equal(sheets.finishClose(session, false, session, original, () => assert.fail('dead cleanup')), null);
  assert.deepEqual(sheets.finishClose(session, true, session, original, () => {}), { open: pending, create: null });
  const next = sheets.open(pending);
  assert.deepEqual(sheets.finishClose(next, true, null, pending, () => {}), { open: null, create: null });
});

// 不画滚动条时，靠边缘渐隐提示还能滑：方块网格、已选列表与顺序面板的方块网格都开渐隐；
// 点在渐隐区里的方块会滚进清晰区，新点的一品出现在已选列表后也滚进来；列表结尾不画分隔线，行增减淡入淡出。
test('chapter grids and the selected list fade at a scrollable edge and reveal what was just picked', () => {
  const fade = /\.fadingEdge\(!stackedAt\(textScaleSignal.fontScale\), \{ fadingEdgeLength: LengthMetrics.vp\(SPACE_L\) \}\)/g;
  assert.equal((free.match(fade) ?? []).length, 2);
  const sequence = read('today/SequenceSheet');
  assert.match(sequence, /\.id\('sequence-grid'\)[^\n]*\n[^\n]*\n\s*\.fadingEdge\(true, \{ fadingEdgeLength: LengthMetrics.vp\(SPACE_L\) \}\)/);
  assert.match(sequence, /this\.flow\?\.selectChapter\(chip\);[\s\S]{0,160}revealInScroll\(this\.getUIContext\(\), this\.chapterScroller, 'sequence-grid', chip\.id, CHIP_GRID_HEIGHT\)/);
  assert.match(free, /if \(!this\.counts\.has\(chapter\.id\)\) this\.revealId = chapter\.id;\s*this\.flow\?\.toggle\(chapter\.id\);/);
  assert.match(free, /revealInScroll\(this\.getUIContext\(\), this\.gridScroller, 'free-chapter-grid', `free-chapter-\$\{chapter\.ordinal\}`,\s*CHIP_GRID_HEIGHT\)/);
  assert.match(free, /Scroll\(this\.gridScroller\)[\s\S]*\.id\('free-chapter-grid'\)/);
  assert.match(free, /revealInScroll\(this\.getUIContext\(\), this\.listScroller, 'free-selected-list', `free-row-\$\{chapter\.ordinal\}`, SELECTED_LIST_HEIGHT\)/);
  // 线画在除第一行外每行的上沿，结尾自然没有线；键只用品目，增减时保留原行，补位动画不闪。
  assert.match(free, /\.border\(\{ width: \{ top: this\.selectedChapters\[0\]\?\.id === chapter\.id \? 0 : 1 \}/);
  assert.match(free, /\.transition\(rowEnterExitEffect\(\)\)\s*\}, \(chapter: ChapterChoice\): string => chapter\.id\)/);
  const parts = read('form/FormParts');
  const helper = parts.slice(parts.indexOf('export function revealInScroll'), parts.indexOf('/**\n * 底部保存栏'));
  assert.match(helper, /viewport - SPACE_L/);
  assert.match(helper, /animation: !motionReduced\(\)/);
});

test('all three recording sheets render failures through the shared LoadFailure bar', () => {
  for (const name of ['today/RecordSheet', 'today/SequenceSheet', 'today/FreeSheet']) {
    const source = read(name);
    assert.match(source, /LoadFailure\(\{[\s\S]*?message: this\.failure/, `${name} must use LoadFailure`);
    assert.doesNotMatch(source, /Text\(this\.failure\)/, `${name} must not render failure manually`);
  }
});
