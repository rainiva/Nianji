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

test('history reads the month first, then expands or collapses inside one animation', () => {
  const page = read('history/HistoryPage.ets');
  assert.match(page, /const expanded = this\.targetExpanded;\s*const result = await this\.reader\.read\(selected, expanded,/);
  assert.match(page, /if \(this\.view !== null\) this\.getUIContext\(\)\.animateTo\(expandAnimation\(\), apply\);\s*else apply\(\);/);
  assert.match(page, /ForEach\(\[this\.view\?\.date \?\? ''\], \(date: string\): void => \{\s*Column\(\) \{ this\.dayContent\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/,
    'another day cross-fades; the same day only settles');
  assert.match(page, /\.onClick\(\(\): void => \{ this\.targetExpanded = !this\.expanded; this\.reload\(\); \}\)/);
  assert.doesNotMatch(page, /this\.expanded = (?!expanded;)/, 'only the loaded result switches the mode');
  assert.match(page, /ExpandChevron\(\{ fixed: true, expanded: this\.expanded \}\)/);
  const strip = read('history/DateStrip.ets');
  assert.equal((strip.match(/\.transition\(expandEffect\(\)\)/g) ?? []).length, 2, 'week row and month grid');
  assert.match(strip, /\.clip\(true\)/);
});

const toggles = [
  ['task/CountTaskFields.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.onMore\(\)\)/, /\{ this\.moreSettings\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/SequenceTaskFields.ets', /animateTo\(expandAnimation\(\), \(\): void => this\.onMore\(\)\)/, /\{ this\.moreSettings\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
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
