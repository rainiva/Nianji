import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as history from '../entry/src/main/ets/presentation/HistoryView.ts';
import * as freePanel from '../entry/src/main/ets/presentation/FreePanel.ts';
import { statsPage } from '../entry/src/main/ets/presentation/StatsSections.ts';

const root = new URL('../entry/src/main/ets/pages/', import.meta.url);
const read = name => readFileSync(new URL(`${name}.ets`, root), 'utf8');
function pages(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? pages(new URL(`${entry.name}/`, dir)) : entry.name.endsWith('.ets') ? [new URL(entry.name, dir)] : []);
}
function checkLabels(source) {
  for (const match of source.matchAll(/\bButton\((?!\{|\))[\s\S]*?(?=\.onClick\(|\bButton\(|$)/g)) {
    assert.match(match[0], /\.labelStyle\(/, 'text button must declare its single-line shrinking policy');
  }
  for (const match of source.matchAll(/\.labelStyle\(\{([^}]+)\}\)/g)) {
    assert.match(match[1], /maxLines:\s*1\s*[,}]/);
    assert.match(match[1], /minFontSize:\s*FS_NOTE/);
  }
}
test('every explicit button label stays on one line and can shrink to FS_NOTE', () => {
  for (const file of pages()) checkLabels(readFileSync(file, 'utf8'));
});
test('label guard rejects multiline and unshrinkable labels', () => {
  assert.throws(() => checkLabels("Button('long label').fontSize(FS_BODY).onClick(() => {})"));
  for (const style of ['maxLines: 2, minFontSize: FS_NOTE', 'maxLines: 1, overflow: TextOverflow.Ellipsis']) {
    assert.throws(() => checkLabels(`.labelStyle({ ${style} })`));
  }
});
test('all paired form fields switch direction and remove horizontal weights at large scale', () => {
  for (const name of ['task/CountTaskFields', 'task/SequenceTaskFields']) {
    const source = read(name);
    assert.match(source, /Flex\(\{ direction: stackedAt\(this.textScale.fontScale\) \? FlexDirection.Column : FlexDirection.Row/);
    assert.doesNotMatch(source, /Row\(\{ space: (8|12) \}\)/);
    assert.doesNotMatch(source, /\.layoutWeight\(1\)/);
    assert.match(source, /\.width\(stackedAt\(this.textScale.fontScale\) \? '100%' : undefined\)/);
  }
});
test('impact preview keeps the small table and supplies labelled blocks above the threshold', () => {
  const source = read('record/ImpactPreview');
  assert.match(source, /if \(stackedAt\(this.textScale.fontScale\)\)/);
  for (const text of ['`${this.unit}数 ${row.quantity}`', '`起始${this.unit} ${row.start}`', '`完成 ${row.books}`']) {
    assert.ok(source.includes(`Text(${text})`), text);
  }
  assert.match(source, /Text\(row.quantity\)\.width\(36\)/);
});
test('icons use live capped scaling unless explicitly fixed; navigation icons opt out', () => {
  const icon = read('Icon');
  assert.match(icon, /@Param fixed: boolean = false/);
  assert.match(icon, /this.fixed \? this.iconSize : iconSizeAt\(this.iconSize, this.textScale.fontScale\)/);
  for (const file of pages()) {
    for (const match of readFileSync(file, 'utf8').matchAll(/Icon\(\{([^}]+)\}\)/g)) {
      const fixed = /path: ICON_BACK/.test(match[1]) || /path: ICON_CLOSE/.test(match[1]) && /Sheet\.ets$/.test(file.pathname)
        || /\/(Index|HistoryPage)\.ets$/.test(file.pathname)
        || /\/TodayPage\.ets$/.test(file.pathname) && /path: ICON_(PLUS|SETTINGS)/.test(match[1]);
      assert.equal(/fixed: true/.test(match[1]), fixed, `${file.pathname}: ${match[1]}`);
    }
  }
  assert.match(read('Index'), /Icon\(\{\s*fixed: true/);
});
test('large stepper size stays at 56 and covers the minimum touch area', () => {
  const theme = read('Theme');
  const value = name => Number(theme.match(new RegExp(`export const ${name}: number = (\\d+);`))?.[1]);
  assert.equal(value('STEPPER_LARGE'), 56);
  assert.ok(value('STEPPER_LARGE') >= value('MIN_TOUCH'));
});
test('steppers use fixed large circular bounds and preserve default sizes', () => {
  for (const file of pages()) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /iconSizeAt\(\s*MIN_TOUCH\s*,/, file.pathname);
  }
  for (const name of ['today/FreeSheet']) {
    const source = read(name);
    assert.match(source, /import\s*\{[^}]*\bSTEPPER_LARGE\b[^}]*\}\s*from '\.\.\/Theme'/);
    assert.equal((source.match(/\.border\(\{ width: stackedAt\(textScaleSignal.fontScale\) \? 1 : 0, color: \$r\('app.color.control'\), radius: stackedAt\(textScaleSignal.fontScale\) \? STEPPER_LARGE \/ 2 : undefined \}\)/g) ?? []).length, 2);
    assert.equal((source.match(/\.width\(stackedAt\(textScaleSignal.fontScale\) \? STEPPER_LARGE : MIN_TOUCH\)/g) ?? []).length, 2);
    const defaultHeight = name === 'today/FreeSheet' ? 'BUTTON_HEIGHT' : 'MIN_TOUCH';
    assert.equal((source.match(new RegExp(`\\.height\\(stackedAt\\(textScaleSignal.fontScale\\) \\? STEPPER_LARGE : ${defaultHeight}\\)`, 'g')) ?? []).length, 2);
  }
});
test('free stepper row gains large-font spacing while preserving default spacing', () => {
  const source = read('today/FreeSheet');
  const minus = source.indexOf('.id(`free-minus-');
  const row = source.slice(source.lastIndexOf('Row(', minus), minus);
  const spacing = row.match(/^Row\(\{ space: stackedAt\(textScaleSignal.fontScale\) \? (SPACE_\w+) : SPACE_XS \}\)/);
  assert.ok(spacing, 'free stepper row must switch spacing only at large scale');
  assert.ok(['SPACE_M', 'SPACE_L'].includes(spacing[1]), 'large free stepper spacing must be at least 16');
});

test('sequence picker keeps a fixed scroll viewport and touch-sized chips at every font scale', () => {
  const source = read('today/SequenceSheet');
  assert.doesNotMatch(source, /sequence-minus|sequence-plus|sequence-input/);
  assert.match(source, /\.id\('sequence-grid'\)\.width\('100%'\)\.height\(CHIP_GRID_HEIGHT\)/);
  assert.match(source, /\.width\(MIN_TOUCH\)\.height\(MIN_TOUCH\)/);
  assert.match(source, /new ChoiceFrame\(chip.selected, RADIUS_FIELD, chip.end\)/);
  assert.match(source, /\.id\('sequence-count'\)/);
  assert.match(source, /this.chapterScroller.scrollTo\(/);
  assert.match(source, /scrollForward: NestedScrollMode.PARENT_FIRST/);
});

test('fixed button heights no longer clip enlarged labels', () => {
  for (const file of pages()) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /\.height\((?:BUTTON_HEIGHT|WIDE_BUTTON_HEIGHT)\)/, file.pathname);
    assert.doesNotMatch(source, /\.responseRegion\(TOUCH_REGION\)/, 'enlarged buttons must retain their entire touch bounds');
  }
  const outline = read('form/FormParts').split('export struct OutlineWideButton')[1].split('export struct FieldNote')[0];
  assert.match(outline, /Text\(this.label\)[\s\S]*?\.maxLines\(1\)\.minFontSize\(FS_NOTE\)/);
});
test('scripture chapter labels move above their full-width field at large scale', () => {
  const chapter = read('scripture/ScriptureEditPage').split('ForEach(this.draft.titles')[1].split('if (this.scriptureId')[0];
  assert.match(chapter, /FlexDirection.Column : FlexDirection.Row/);
  // 并排时标签与输入框垂直居中，不顶在输入框上沿。
  assert.match(chapter, /alignItems: stackedAt\(textScaleSignal.fontScale\) \? ItemAlign.Start : ItemAlign.Center/);
  assert.match(chapter, /\.width\(stackedAt\(textScaleSignal.fontScale\) \? '100%' : 56\)/);
  assert.match(chapter, /\.layoutWeight\(stackedAt\(textScaleSignal.fontScale\) \? 0 : 1\)/);
});
test('multi-part captions have semantic segments without losing their complete text', () => {
  assert.equal(typeof history.dayTitleSegments, 'function');
  assert.deepEqual(history.dayTitleSegments('2026-11-10', '2026-11-10'), ['11月10日', '周二 ·', '今天']);
  assert.deepEqual(history.dayTitleSegments('2026-11-09', '2026-11-10'), ['11月9日', '周一']);
  assert.equal(typeof freePanel.freeDateSegments, 'function');
  assert.deepEqual(freePanel.freeDateSegments('2026-11-10', '2026-11-10'), ['11月10日', '今天']);
  assert.deepEqual(freePanel.freeCaptionSegments('共 3 品次'), ['共 3 品次 ·', '不计入顺序通读']);
  const model = statsPage({ tasks: [], scriptures: [], recordedDays: 1, reachedDays: 0 });
  assert.deepEqual(model.daysSegments.map(parts => parts.map(part => part.text).join('')), ['记录 1 天 ·', '达标 0 天']);
  assert.deepEqual(model.daysSegments.flat().filter(part => part.strong).map(part => part.text), ['1', '0']);
  for (const [name, binding] of [['history/HistoryPage', 'dayTitleSegments'], ['today/FreeSheet', 'freeDateSegments'], ['today/FreeSheet', 'freeCaptionSegments'], ['today/RecordSheet', 'panelTitleSegments'], ['today/SequenceSheet', 'sequenceTitleSegments'], ['history/HistoryRow', 'dotSegments']]) {
    const source = read(name);
    assert.match(source, new RegExp(`SegmentLine\\(\\{ segments: ${binding}\\(`));
    assert.match(source, /if \(stackedAt\(/);
  }
});

test('shared segments wrap as units and oversized units can wrap without clipping', () => {
  const source = read('form/FormParts').split('export struct SegmentLine')[1]?.split('\n@ComponentV2')[0];
  assert.ok(source, 'shared segment component exists');
  assert.match(source, /Flex\(\{ wrap: FlexWrap.Wrap/);
  assert.match(source, /\.constraintSize\(\{ maxWidth: '100%' \}\)/);
  assert.match(source, /\.flexShrink\(0\)/);
  assert.doesNotMatch(source, /\.maxLines\(1\)/);
  assert.match(source, /\.accessibilityGroup\(true\)\.accessibilityText\(/);
  assert.match(source, /this.segments.join\(' '\)/);
  assert.match(source, /\.id\(index === 0 \? this.firstSegmentId : undefined\)/);
  assert.match(read('history/HistoryPage'), /firstSegmentId: 'history-day-title'/);
  const stats = read('stats/StatsPage').split('ForEach(this.model.daysSegments')[1].split(".id('stats-days')")[0];
  assert.match(stats, /Span\(part.text\)/);
  assert.match(stats, /\.constraintSize\(\{ maxWidth: '100%' \}\)/);
  assert.doesNotMatch(stats, /\.maxLines\(1\)/);
});

test('today overview uses styled wrapping segments beside the lotus only at large scale', () => {
  const source = read('today/TodayPage').split('LotusMark({ state: this.header.lotus')[1].split('// 页头与概览固定')[0];
  assert.match(source, /if \(stackedAt\(textScaleSignal.fontScale\)\) \{\s*SegmentLine\(\{ styledSegments: this.header.summarySegments/);
  assert.match(source, /SegmentLine\([\s\S]*?\}\)\.layoutWeight\(1\)/);
  assert.match(source, /\} else \{\s*Row\(\) \{\s*ForEach\(this.header.summaryParts/);
  assert.match(source, /\.accessibilityGroup\(true\)\s*\.accessibilityText\(this.header.summaryLine\)/);
  const shared = read('form/FormParts').split('export struct SegmentLine')[1].split('\n@ComponentV2')[0];
  assert.match(shared, /@Param styledSegments: TextPart\[\]\[\] = \[\]/);
  assert.match(shared, /ForEach\(this.styledSegments/);
  assert.match(shared, /Text\(\) \{[\s\S]*?Span\(part.text\)\s*\.fontWeight\(part.strong \? FontWeight.Medium : FontWeight.Normal\)/);
  const styled = shared.split('if (this.styledSegments.length > 0)')[1].split('} else {')[0];
  assert.match(styled, /\.fontSize\(this.fontSize\)[\s\S]*?\.constraintSize\(\{ maxWidth: '100%' \}\)\.flexShrink\(0\)/);
  assert.doesNotMatch(shared, /\.maxLines\(/);
});

test('fixed history date chrome caps weekday and day labels', () => {
  const source = read('history/DateStrip');
  for (const text of ['this.day.day', 'name']) {
    const block = source.slice(source.indexOf(`Text(${text})`)).split(/\n\s*(?:Text\(|\/\/|\},)/)[0];
    assert.match(block, /\.maxFontScale\(CHROME_MAX_FONT_SCALE\)/);
  }
});
test('free sheet releases large-font scroll caps while sequence keeps its picker viewport', () => {
  const free = read('today/FreeSheet');
  assert.doesNotMatch(free, /\.height\(108\)/);
  assert.match(free, /\.height\(stackedAt\(textScaleSignal.fontScale\) \? undefined : SELECTED_LIST_HEIGHT\)/);
  assert.match(free, /maxHeight: stackedAt\(textScaleSignal.fontScale\) \? undefined : CHIP_GRID_HEIGHT/);
  const sequence = read('today/SequenceSheet');
  assert.match(sequence, /\.id\('sequence-grid'\)\.width\('100%'\)\.height\(CHIP_GRID_HEIGHT\)/);
  assert.match(sequence, /\.id\('sequence-scroll'\)[\s\S]*?\.layoutWeight\(1\)/);
});
test('today name and sequence note share one vertical name block at every scale', () => {
  const source = read('today/TaskRow');
  assert.equal((source.match(/Text\(this.row.nameNote\)/g) ?? []).length, 1);
  assert.match(source, /Column\(\)[\s\S]*?Text\(this.row.name\)[\s\S]*?Text\(this.row.nameNote\)[\s\S]*?\.layoutWeight\(stackedAt\(this.textScale.fontScale\) \? 0 : 1\)/);
});

// 方块网格的可视高度由方块与间隔算出，正好三行；间隔改了也不会露出第四行的半截。
test('chapter chip grids show exactly whole rows', () => {
  const theme = read('Theme');
  assert.match(theme, /export const CHIP_PITCH: number = MIN_TOUCH \+ SPACE_S;/);
  assert.match(theme, /export const CHIP_GRID_HEIGHT: number = 3 \* CHIP_PITCH - SPACE_S;/);
  for (const name of ['today/FreeSheet', 'today/SequenceSheet']) {
    const source = read(name);
    assert.match(source, /\.width\(MIN_TOUCH\)[\s\S]{0,200}\.margin\(\{ right: SPACE_S, bottom: SPACE_S \}\)/, name);
    assert.doesNotMatch(source, /MIN_TOUCH \+ \d/, name);
  }
});

// “更多设置”的副标题只在收起时预告内容；展开后不重复。子任务标签不挂规则，合计规则由实时核对给出。
test('more-settings summary shows only while collapsed and the subtask label stays short', () => {
  assert.match(read('form/FormParts'), /if \(!this\.expanded\) \{\s*Text\(this\.note\)/);
  for (const name of ['task/CountTaskFields', 'task/SequenceTaskFields']) {
    assert.match(read(name), /MoreSettingsRow\(\{ expanded: this\.more, note: [^}]*'长期目标/, name);
  }
  const count = read('task/CountTaskFields');
  assert.match(count, /this\.label\('子任务（选填）'\)/);
  assert.doesNotMatch(count, /各子项目标之和/);
  assert.match(count, /subtaskSumHint\(this\.form\.dailyTarget, this\.form\.subtasks\)/);
});

// 行尾箭头的行始终左右排列：文字列只占箭头以外的宽度，大字号下不能被设成整行宽，否则箭头被挤出页边距。
test('the more-settings row keeps its chevron inside the gutter at every scale', () => {
  const parts = read('form/FormParts');
  const row = parts.slice(parts.indexOf('export struct MoreSettingsRow'), parts.indexOf('export struct LoadFailure'));
  assert.match(row, /\.layoutWeight\(1\)/);
  assert.doesNotMatch(row, /stackedAt|'100%'\s*:\s*undefined/);
  assert.match(row, /ExpandChevron\(\{ expanded: this\.expanded \}\)\.flexShrink\(0\)/);
  for (const name of ['task/CountTaskFields', 'task/SequenceTaskFields']) {
    const source = read(name);
    assert.match(source, /MoreSettingsRow\(/, name);
    assert.doesNotMatch(source, /ExpandChevron/, name);
  }
});

// 并排的两个按钮在大字号下各约半屏宽，最大字号时放不下五个字：影响预览的确认按钮改短（大字号规则 3，2026-11-22 用户发现）。
test('side-by-side impact buttons keep their labels to four characters at large scale', async () => {
  const { impactActions, impactConfirmLabel } = await import('../entry/src/main/ets/presentation/SequencePanel.ts');
  assert.equal(impactConfirmLabel(false), '确认调整记录');
  assert.ok(impactConfirmLabel(true).length <= 4);
  assert.ok('返回修改'.length <= 4);
  assert.equal(impactActions(true, true).confirm.label.length <= 4, true);
  assert.equal(impactActions(true, true).confirm.accessibility, '确认调整记录');
  for (const name of ['task/TaskEditPage', 'today/SequenceSheet']) {
    const source = read(name);
    assert.match(source, /impactActions\([^\n]*stackedAt\(textScaleSignal\.fontScale\)\)/, name);
    // 全称只留给读屏，由 impactActions 提供。
    assert.doesNotMatch(source, /'确认调整记录'/, name);
    assert.match(source, /\.accessibilityText\([^\n]*\.confirm\.accessibility/, name);
  }
});

// 各品次数表过阈值改为一条一块，隐藏表头、用 SegmentLine 展示来源与合计（大字号规则 1 与 4）。
test('chapter table switches to labelled blocks and hides column headers above the threshold', () => {
  const source = read('stats/StatsDetailParts');
  assert.match(source, /if \(!stackedAt\(this\.textScale\.fontScale\)\) \{\s*Row\(\) \{\s*Text\(this\.table\.unit\)/);
  assert.match(source, /SegmentLine\(\{ segments: this\.row\.sourceSegments,/);
});

// 带返回箭头的整页共用 PageHeader，页名按页头上限放大、单行放不下时缩小。
test('every NavDestination page uses the shared PageHeader with capped single-line title', () => {
  const header = read('form/PageHeader');
  assert.match(header, /export struct PageHeader/);
  assert.match(header, /\.maxFontScale\(CHROME_MAX_FONT_SCALE\)/);
  assert.match(header, /\.maxLines\(1\)/);
  assert.match(header, /\.minFontSize\(FS_BODY\)/);
  const navPages = pages().filter(file => readFileSync(file, 'utf8').includes('NavDestination()'));
  assert.equal(navPages.length, 14);
  for (const file of navPages) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /\bPageHeader\(/, file.pathname);
    assert.doesNotMatch(source, /\bICON_BACK\b/, file.pathname);
  }
});
