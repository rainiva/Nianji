// 展开收起共用一套动效：状态在 expandAnimation 里改，出现的内容带 expandEffect，箭头转过去而不换图标。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../entry/src/main/ets/pages/${path}`, import.meta.url), 'utf8');

test('expand motion honours reduced motion and fades collapsed content out quickly', () => {
  const motion = read('Motion.ets');
  assert.match(motion, /duration: motionReduced\(\) \? 0 : EXPAND_MS/);
  assert.match(motion, /TransitionEffect\.asymmetric\(TransitionEffect\.OPACITY,\s*TransitionEffect\.OPACITY\.animation\(\{ duration: motionReduced\(\) \? 0 : EXPAND_FADE_OUT_MS/);
  assert.match(motion, /export function rowEnterExitEffect\(\): TransitionEffect \{[\s\S]*?TransitionEffect\.asymmetric\(\s*TransitionEffect\.OPACITY,\s*TransitionEffect\.OPACITY\.animation\(\{ duration: EXPAND_FADE_OUT_MS/);
  assert.match(read('today/FreeSheet.ets'), /Text\('未选品目'\)[\s\S]{0,120}\.transition\(rowEnterExitEffect\(\)\)/);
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
  assert.match(page, /animateTo\(unfoldAnimation\(\), \(\): void => \{\s*this\.dragProgress = null;\s*this\.expanded = open;\s*\}\)/);
  assert.match(page, /\.height\(this\.currentChromeHeight\(\) \+ SPACE_M\)/,
    'content spacer animates in lockstep with DateStrip unfoldAnimation instead of snapping on onAreaChange');
  assert.match(page, /if \(!this\.expanded && this\.dragProgress === null\)/,
    'collapsed chrome height only calibrates at rest so mid-animation layout does not jump');
  assert.equal((page.match(/this\.expanded = /g) ?? []).length, 1, 'only unfold switches the mode, without waiting for a read');
  assert.match(read('Motion.ets'), /duration: motionReduced\(\) \? 0 : UNFOLD_MS/);
  assert.match(page, /ExpandChevron\(\{ fixed: true, expanded: this\.expanded \}\)/);
  const strip = read('history/DateStrip.ets');
  assert.doesNotMatch(strip, /\.transition\(/, 'the week is a row of the month, not a second strip that cross-fades');
  // 上方几周整块贴底边从星期行下滑出，下方几周整块随窗口露出；选中周不在任何一块里，始终露出。
  assert.match(strip, /Stack\(\{ alignContent: Alignment\.Bottom \}\)[\s\S]*?this\.rowsAbove\(\)[\s\S]*?\.height\(this\.rowsAbove\(\)\.length \* this\.rowHeight \* this\.openRatio\(\)\)\s*\.clip\(true\)/);
  assert.match(strip, /Stack\(\{ alignContent: Alignment\.Top \}\)[\s\S]*?this\.rowsBelow\(\)[\s\S]*?\.height\(this\.rowsBelow\(\)\.length \* this\.rowHeight \* this\.openRatio\(\)\)\s*\.clip\(true\)/);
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
  ['scripture/ScriptureEditPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.pasteShown = !this\.pasteShown; \}\)/, /this\.applyPaste\(\) \}\)\.margin\(\{ top: SPACE_M \}\)\s*\}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['form/ConfirmSheet.ets', /this\.holdHint = '需按住不松约 1 秒'/, /\.transition\(motionReduced\(\) \? TransitionEffect\.IDENTITY : appearEffect\(\)\)/],
  ['settings/SettingsPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{ this\.mode = next; \}\)/, /if \(appearanceSwitches\(this\.mode\)\.darkEnabled\)[\s\S]*?\.id\('settings-dark'\)[\s\S]*?\.transition\(expandEffect\(\)\)/],
  ['settings/HelpPage.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*this\.opened = next;\s*\}\)/, /Text\(item\.answer\)[\s\S]*?\.transition\(expandEffect\(\)\)/],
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
  ['today/RecordSheet.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*this\.mode = next;\s*\}\)/,
    /Column\(\) \{ this\.directInput\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['today/RecordSheet.ets', /animateTo\(expandAnimation\(\), \(\): void => \{\s*this\.confirmDelete = true;\s*\}\)/,
    /Column\(\) \{ this\.subtaskInputs\(\) \}[^\n]*\.transition\(expandEffect\(\)\)/],
  ['task/TaskEditPage.ets', /\.transition\(appearEffect\(\)\)/,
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
  for (const name of ['appearanceFailure', 'lunarFailure', 'backupNote', 'backupReadFailure']) {
    assert.match(settings, new RegExp(`Text\\(this\\.${name}\\)[^\\n]*\\n\\s*\\.transition\\(appearEffect\\(\\)\\)`), name);
  }
  assert.match(read('settings/DayStartPage.ets'), /Text\(this\.saveFailure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
  assert.match(read('task/TaskCreatePage.ets'), /Text\(this\.failure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
  assert.match(read('today/TodayPage.ets'), /Text\(this\.restoreFailure\)[^\n]*\n\s*\.transition\(appearEffect\(\)\)/);
});

test('sequential progress track stays mounted across recorded toggles and animates width changes', () => {
  const row = read('today/TaskRow.ets');
  assert.match(row, /\.width\(`\$\{Math\.round\(this\.row\.sequenceProgressRatio \* 100\)\}%`\)[\s\S]*?duration: motionReduced\(\) \? 0 : SEQUENCE_TRACK_MS,[\s\S]*?delay: !motionReduced\(\) && this\.animate \? SEQUENCE_TRACK_DELAY_MS : 0,[\s\S]*?curve: curves\.cubicBezierCurve\(0\.22, 1, 0\.36, 1\)/);
  assert.equal((row.match(/this\.sequenceTrackBar\(\)/g) ?? []).length, 1,
    'single shared mount point prevents destroying the track when switching recorded state');
  // 切回标签页时滚动偏移未就绪或非激活态不得重置顶/底雾，防止毛玻璃闪灭露出底层文字。
  for (const file of ['today/TodayPage.ets', 'history/HistoryPage.ets', 'stats/StatsPage.ets']) {
    const page = read(file);
    assert.match(page, /private updateFog\(\): void \{[\s\S]*?if \(!this\.active\) return;[\s\S]*?if \(offset === undefined\) return;/, file);
  }
  // 标签切换不得给 TabContent 外层加 opacity 离屏合成层（否则会屏蔽子节点 backdropBlur 导致切页瞬间透字）。
  const index = read('Index.ets');
  assert.doesNotMatch(index, /TodayPage\([^\n]*\)\s*\}[\s\S]{0,60}?\.opacity\(/);
  assert.match(index, /\.opacity\(this\.tabVeil\)\s*\.visibility\(this\.tabVeilShown \? Visibility\.Visible : Visibility\.None\)/);
});

test('cold-start tabs and secondary pages pre-populate safe-area header heights and reserve async header rows', () => {
  // 1) 首页冷启动同时等数据库与全屏安全区就绪，避免首屏顶/底栏整体下跳。
  const safeArea = readFileSync(new URL('../entry/src/main/ets/infrastructure/SafeAreaSignal.ets', import.meta.url), 'utf8');
  assert.match(safeArea, /@Trace ready: boolean = false;/);
  assert.match(safeArea, /safeAreaSignal\.ready = true;/);
  const index = read('Index.ets');
  assert.match(index, /else if \(!this\.ready \|\| !this\.safeArea\.ready\)/);

  // 2) 今日页与统计页首帧估算含安全区的 headerHeight，并在异步数据返回前保留第二行等高隐形占位。
  const today = read('today/TodayPage.ets');
  assert.match(today, /@Local previewHead: TodayPreviewHead = todayPreviewHead\(clockReading\(\)\);/);
  assert.match(today, /@Local headerHeight: number = todayHeaderEstimate\(safeAreaSignal\.top, textScaleSignal\.fontScale\);/);
  assert.match(today, /this\.header === null \? this\.previewHead\.title : this\.header\.title/);
  assert.match(today, /else if \(this\.header === null\)[\s\S]{0,360}\.opacity\(0\)/);

  const stats = read('stats/StatsPage.ets');
  assert.match(stats, /@Local headerHeight: number = statsHeaderEstimate\(safeAreaSignal\.top, textScaleSignal\.fontScale\);/);
  assert.match(stats, /days\(\): void \{[\s\S]*?else \{[\s\S]{0,260}\.constraintSize\(\{ minHeight: 24 \}\)[\s\S]{0,120}\.opacity\(0\)/);

  // 3) 共用 PageHeader 与所有悬浮二级页初始高度都带 safeAreaSignal.top，不以裸 60 起步。
  assert.match(read('form/PageHeader.ets'), /@Local measuredHeight: number = 60 \+ safeAreaSignal\.top;/);
  const secondaryPages = [
    'settings/SettingsPage.ets', 'settings/DayStartPage.ets', 'settings/HelpPage.ets',
    'settings/AboutPage.ets', 'settings/LicensePage.ets', 'task/TaskManagePage.ets',
    'task/TaskCreatePage.ets', 'task/TaskEditPage.ets', 'scripture/ScripturePickPage.ets',
    'scripture/ScriptureEditPage.ets', 'stats/StatsDetailPage.ets', 'stats/LotusPondPage.ets',
    'today/MemorialPage.ets',
  ];
  for (const file of secondaryPages) {
    const source = read(file);
    assert.match(source, /@Local headerHeight: number = 60 \+ safeAreaSignal\.top;/, file);
  }
});
