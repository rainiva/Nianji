// 展开收起共用一套动效：状态在 expandAnimation 里改，出现的内容带 expandEffect，箭头转过去而不换图标。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../entry/src/main/ets/pages/${path}`, import.meta.url), 'utf8');

test('expand motion honours reduced motion and fades collapsed content out quickly', () => {
  const motion = read('Motion.ets');
  assert.match(motion, /duration: motionReduced\(\) \? 0 : EXPAND_MS/);
  assert.match(motion, /TransitionEffect\.asymmetric\(TransitionEffect\.OPACITY,\s*TransitionEffect\.OPACITY\.animation\(\{ duration: motionReduced\(\) \? 0 : EXPAND_FADE_OUT_MS/);
  assert.match(motion, /path: ICON_EXPAND[^}]*\}\)\s*\}\.rotate\(\{ angle: this\.expanded \? 180 : 0 \}\)/);
  assert.doesNotMatch(read('Icon.ets'), /ICON_COLLAPSE/, 'collapse is the expand chevron turned, not a second icon');
});

test('history unfolds the month from the selected week at once, the same rows growing in one animation', () => {
  const page = read('history/HistoryPage.ets');
  assert.match(page, /const result = await this\.reader\.read\(selected, async/, 'the read no longer depends on the mode');
  assert.match(page, /if \(this\.view !== null\) this\.getUIContext\(\)\.animateTo\(expandAnimation\(\), apply\);\s*else apply\(\);/);
  assert.match(page, /ForEach\(\[this\.view\?\.date \?\? ''\], \(date: string\): void => \{\s*Column\(\) \{ this\.dayContent\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/,
    'another day cross-fades; the same day only settles');
  assert.match(page, /\.onClick\(\(\): void => this\.unfold\(!this\.expanded\)\)/);
  assert.match(page, /animateTo\(unfoldAnimation\(\), \(\): void => \{ this\.expanded = open; \}\)/);
  assert.equal((page.match(/this\.expanded = /g) ?? []).length, 1, 'only unfold switches the mode, without waiting for a read');
  assert.match(read('Motion.ets'), /duration: motionReduced\(\) \? 0 : UNFOLD_MS/);
  assert.match(page, /ExpandChevron\(\{ fixed: true, expanded: this\.expanded \}\)/);
  const strip = read('history/DateStrip.ets');
  assert.doesNotMatch(strip, /\.transition\(/, 'the week is a row of the month, not a second strip that cross-fades');
  // 上方几周整块贴底边从星期行下滑出，下方几周整块随窗口露出；选中周不在任何一块里，始终露出。
  assert.match(strip, /Stack\(\{ alignContent: Alignment\.Bottom \}\)[\s\S]*?this\.rowsAbove\(\)[\s\S]*?\.height\(this\.expanded \? this\.rowsAbove\(\)\.length \* this\.rowHeight : 0\)\s*\.clip\(true\)/);
  assert.match(strip, /Stack\(\{ alignContent: Alignment\.Top \}\)[\s\S]*?this\.rowsBelow\(\)[\s\S]*?\.height\(this\.expanded \? this\.rowsBelow\(\)\.length \* this\.rowHeight : 0\)\s*\.clip\(true\)/);
  const keyAt = strip.indexOf('  private rowKey(');
  const rowKey = strip.slice(keyAt, strip.indexOf('  build()', keyAt));
  assert.ok(rowKey.length > 0);
  assert.doesNotMatch(rowKey, /expanded/, 'folding keeps the row nodes so their height and opacity can animate');
});

const toggles = [
  // “更多设置”行在共用组件里：点按时在 expandAnimation 里切换，收起时预告文字淡出；两个表单的展开内容同样过渡。
  ['form/FormParts.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.onToggle\(\)\)/, /Text\(this\.note\)[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/CountTaskFields.ets', /MoreSettingsRow\(\{ expanded: this\.more,[^\n]*onToggle: \(\): void => this\.onMore\(\) \}\)/, /\{ this\.moreSettings\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/SequenceTaskFields.ets', /MoreSettingsRow\(\{ expanded: this\.more,[^\n]*onToggle: \(\): void => this\.onMore\(\) \}\)/, /\{ this\.moreSettings\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/CountTaskFields.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.onUnit\(true, ''\)\)/, /this\.onInput\('unit', value\);\s*\} \}\)\.transition\(expandEffect\(\)\)/],
  ['scripture/ScripturePickPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*this\.expandedId =/, /chapter\.id\)\s*\}\.width\('100%'\)\.transition\(expandEffect\(\)\)/],
  ['scripture/ScriptureEditPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.pasteShown = !this\.pasteShown; \}\)/, /this\.applyPaste\(\) \}\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['scripture/ScriptureEditPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.deleteShown = true; \}\)/, /this\.deleteScripture\(\); \} \}\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/TaskEditPage.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.showAction\(action\)\)/, /this\.confirmAction\(\); \} \}\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['settings/SettingsPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.exportConfirm = true;/, /this\.exportConfirm = false; \}\);\s*\} \}\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
];

for (const [file, change, content] of toggles) {
  test(`${file} animates its expanding content`, () => {
    const source = read(file);
    assert.match(source, change);
    assert.match(source, content);
  });
}

// 2026-11-16 第二轮排查：切换、列表增减与提示行。
const more = [
  ['task/TaskCreatePage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*this\.kind = value as CreateKind;/,
    /(CountTaskFields|SequenceTaskFields|FixedTaskFields)\(/],
  ['today/RecordSheet.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*if \(switchWarning\(/,
    /Column\(\) \{ this\.directInput\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['today/RecordSheet.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.confirmDelete = true; \}\)/,
    /Column\(\) \{ this\.subtaskInputs\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/TaskEditPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.impact = impact; \}\)/,
    /this\.actionRows\(\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/CountTaskFields.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.onAddRow\(\)\)/,
    /\.margin\(\{ bottom: SPACE_S \}\)\s*\.transition\(expandEffect\(\)\)\s*\}, \(row: CountFormRow\)/],
  ['task/TaskManagePage.ets', /if \(moved && this\.listShown && !motionReduced\(\)\) this\.getUIContext\(\)\.animateTo/,
    /\.transition\(rowEnterExitEffect\(\)\)/],
  ['today/FreeSheet.ets', /if \(this\.listShown && !motionReduced\(\) && rowSetChanged\(/, /\.transition\(rowEnterExitEffect\(\)\)/],
  ['today/TodayPage.ets', /if \(sectionsChanged\) \{\s*this\.getUIContext\(\)\.animateTo\(\{ duration: ROW_ENTER_EXIT_MS/,
    /this\.emptyToday\(\) \}[^\n]*\s*\}\.transition\(rowEnterExitEffect\(\)\)/],
  ['today/TodayPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.systemRestoreNotice = null; \}\)/,
    /Text\(this\.header\.hint\)[^\n]*\.transition\(appearEffect\(\)\)/],
  ['settings/FontPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.chosenScale = scale; \}\)/,
    /不影响其他应用。'\)[\s\S]{0,120}?\}\.width\('100%'\)\.alignItems\(HorizontalAlign\.Start\)\.transition\(expandEffect\(\)\)/],
];

for (const [file, change, content] of more) {
  test(`${file} animates its switch or list change`, () => {
    const source = read(file);
    assert.match(source, change);
    assert.match(source, content);
  });
}

test('notes, failures and results fade in wherever they appear', () => {
  const parts = read('form/FormParts.ets');
  const note = parts.slice(parts.indexOf('export struct FieldNote'), parts.indexOf('export class ChoiceFrame'));
  assert.match(note, /\.transition\(appearEffect\(\)\)/);
  const failure = parts.slice(parts.indexOf('export struct LoadFailure'), parts.indexOf('export interface SegmentOption'));
  assert.match(failure, /\.transition\(appearEffect\(\)\)/);
  const settings = read('settings/SettingsPage.ets');
  for (const name of ['appearanceFailure', 'gripFailure', 'backupNote', 'backupReadFailure']) {
    assert.match(settings, new RegExp(`Text\\(this\\.${name}\\)[^\\n]*\\n\\s*\\.transition\\(appearEffect\\(\\)\\)`), name);
  }
  assert.match(read('settings/DayStartPage.ets'), /Text\(this\.saveFailure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
  assert.match(read('task/TaskCreatePage.ets'), /Text\(this\.failure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
  assert.match(read('today/TodayPage.ets'), /Text\(this\.restoreFailure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
});
