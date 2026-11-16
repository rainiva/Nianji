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
  assert.match(page, /if \(expanded !== this\.expanded\) this\.getUIContext\(\)\.animateTo\(expandAnimation\(\), apply\);/);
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
