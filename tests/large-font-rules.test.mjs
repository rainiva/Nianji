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
test('impact preview stacks change rows and totals above the threshold without table headers', () => {
  const source = read('record/ImpactPreview');
  assert.match(source, /if \(stackedAt\(this\.textScale\.fontScale\)\)/);
  assert.doesNotMatch(source, /Text\('日期'\)|Text\('完成'\)|所改|只有这些日子确实/);
  assert.match(source, /ForEach\(this\.impact\.rows,/);
  assert.match(source, /ForEach\(this\.impact\.totals,/);
});
test('icons use live capped scaling unless explicitly fixed; navigation icons opt out', () => {
  const icon = read('Icon');
  assert.match(icon, /@Param fixed: boolean = false/);
  assert.match(icon, /this.fixed \? this.iconSize : iconSizeAt\(this.iconSize, this.textScale.fontScale\)/);
  assert.match(icon, /ForEach\(\[this\.renderedSize\(\)\]/, 'Shape must remount when rendered size changes so viewPort rescales');
  for (const file of pages()) {
    for (const match of readFileSync(file, 'utf8').matchAll(/Icon\(\{([^}]+)\}\)/g)) {
      const fixed = /path: ICON_BACK/.test(match[1]) || /path: ICON_(CLOSE|TRASH)/.test(match[1]) && /(?:Sheet|SheetHeader)\.ets$/.test(file.pathname)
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
    assert.equal((source.match(/\.width\(stackedAt\(textScaleSignal.fontScale\) \? STEPPER_LARGE : 36\)/g) ?? []).length, 2);
    const defaultHeight = name === 'today/FreeSheet' ? 'BUTTON_HEIGHT' : 'MIN_TOUCH';
    assert.equal((source.match(new RegExp(`\\.height\\(stackedAt\\(textScaleSignal.fontScale\\) \\? STEPPER_LARGE : ${defaultHeight}\\)`, 'g')) ?? []).length, 2);
  }
});
test('free stepper row gains large-font spacing while preserving compact jade capsule at default scale', () => {
  const source = read('today/FreeSheet');
  const minus = source.indexOf('.id(`free-minus-');
  const row = source.slice(source.lastIndexOf('Row(', minus), minus);
  const spacing = row.match(/^Row\(\{ space: stackedAt\(textScaleSignal.fontScale\) \? (SPACE_\w+) : 0 \}\)/);
  assert.ok(spacing, 'free stepper row must switch spacing only at large scale');
  assert.ok(['SPACE_M', 'SPACE_L'].includes(spacing[1]), 'large free stepper spacing must be at least 16');
});

test('sequence picker uses 5-column jade chips and a stepper-input capsule with adaptive scroll height', () => {
  const source = read('today/SequenceSheet');
  assert.match(source, /\.id\('sequence-grid'\)[\s\S]{0,120}\.height\(stackedAt\(textScaleSignal\.fontScale\) \? undefined : this\.gridHeight\(\)\)/);
  assert.match(source, /\.constraintSize\(\{ minHeight: MIN_TOUCH \}\)/);
  assert.match(source, /new ChoiceFrame\(chip\.selected, RADIUS_FIELD, chip\.end, false,\s*\$r\('app\.color\.surface'\), \$r\('app\.color\.card_border'\), 0\.75, 0\.75, \$r\('app\.color\.ink_border_btn'\)\)/);
  assert.match(source, /\.id\('sequence-minus'\)/);
  assert.match(source, /\.id\('sequence-plus'\)/);
  assert.match(source, /\.id\('sequence-count'\)/);
  assert.match(source, /this\.chapterScroller\.scrollTo\(/);
  assert.match(source, /scrollForward: NestedScrollMode\.PARENT_FIRST/);
  // 防跳高契约：顶部部次行锁 BUTTON_HEIGHT、加载态补齐顶部行高、常规字号核对行单行省略并按 summaryMinHeight 锁定最小高度。
  assert.match(source, /\.constraintSize\(\{ minHeight: stackedAt\(textScaleSignal\.fontScale\) \? 0 : BUTTON_HEIGHT \}\)/);
  assert.match(source, /this\.gridHeight\(\) \+ BUTTON_HEIGHT \+ SPACE_S/);
  assert.match(source, /\.maxLines\(stackedAt\(textScaleSignal\.fontScale\) \? 2 : 1\)/);
  assert.match(source, /\.constraintSize\(\{ minHeight: stackedAt\(textScaleSignal\.fontScale\) \? 0 : this\.summaryMinHeight\(\) \}\)/);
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
  assert.deepEqual(freePanel.freeDateSegments('2026-11-10'), ['11月10日']);
  assert.deepEqual(freePanel.freeCaptionSegments('共 3 品次'), ['共 3 品次 ·', '不计入顺序通读']);
  const model = statsPage({ tasks: [], scriptures: [], recordedDays: 1, reachedDays: 0 });
  assert.deepEqual(model.daysSegments.map(parts => parts.map(part => part.text).join('')), ['记录 1 天 ·', '全达标 0 天']);
  assert.deepEqual(model.daysSegments.flat().filter(part => part.strong).map(part => part.text), ['1', '0']);
  for (const [name, binding] of [['history/HistoryPage', 'dayTitleSegments'], ['today/FreeSheet', 'freeDateSegments'], ['today/FreeSheet', 'freeCaptionSegments'], ['today/RecordSheet', 'panelTitleSegments'], ['today/SequenceSheet', 'sequenceTitleSegments'], ['history/HistoryRow', 'dotSegments']]) {
    const source = read(name);
    assert.match(source, new RegExp(`SegmentLine\\(\\{ segments: ${binding}\\(`));
    assert.match(source, /if \(stackedAt\(/);
  }
  assert.match(read('stats/StatsPage'), /ForEach\(this\.row\.note\.split\(' · '\),/);
  assert.match(read('task/TaskManagePage'), /SegmentLine\(\{ segments: dotSegments\(this\.row\.note\)/);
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
  const source = read('today/TodayPage').split('LotusMark({ state: this.header.lotus')[1].split('pageHead(): void')[0];
  assert.match(source, /if \(stackedAt\(this\.textScale\.fontScale\)\) \{\s*SegmentLine\(\{ styledSegments: this\.header\.summarySegments/);
  assert.match(source, /SegmentLine\([\s\S]*?\}\)\.layoutWeight\(1\)/);
  assert.match(source, /\} else \{\s*Row\(\) \{\s*ForEach\(this\.header\.summaryParts/);
  assert.match(source, /\.accessibilityGroup\(true\)\s*\.accessibilityText\(this\.header\.summaryLine\)/);
  const shared = read('form/FormParts').split('export struct SegmentLine')[1].split('\n@ComponentV2')[0];
  assert.match(shared, /@Param styledSegments: TextPart\[\]\[\] = \[\]/);
  assert.match(shared, /ForEach\(this\.styledSegments/);
  assert.match(shared, /Text\(\) \{[\s\S]*?Span\(part\.text\)\s*\.fontColor\([^\n]*\)\s*\.fontWeight\(part\.strong \? FontWeight\.Medium : FontWeight\.Normal\)/);
  const styled = shared.split('if (this.styledSegments.length > 0)')[1].split('} else {')[0];
  assert.match(styled, /\.fontSize\(this\.fontSize\)[\s\S]*?\.constraintSize\(\{ maxWidth: '100%' \}\)\.flexShrink\(0\)/);
  assert.doesNotMatch(shared, /\.maxLines\(/);
});

test('fixed history date chrome caps weekday and day labels', () => {
  const source = read('history/DateStrip');
  for (const text of ['this.day.day', 'name']) {
    const block = source.slice(source.indexOf(`Text(${text})`)).split(/\n\s*(?:Text\(|\/\/|\},)/)[0];
    assert.match(block, /\.maxFontScale\(CHROME_MAX_FONT_SCALE\)/);
  }
});
test('free and sequence sheets release large-font scroll caps so the whole sheet scrolls cleanly', () => {
  const free = read('today/FreeSheet');
  assert.doesNotMatch(free, /\.height\(108\)/);
  assert.match(free, /\.height\(stackedAt\(textScaleSignal.fontScale\) \? undefined : SELECTED_LIST_HEIGHT\)/);
  assert.match(free, /\.height\(stackedAt\(textScaleSignal.fontScale\) \? undefined : this\.gridHeight\(\)\)/);
  const sequence = read('today/SequenceSheet');
  assert.match(sequence, /\.id\('sequence-grid'\)[\s\S]{0,120}\.height\(stackedAt\(textScaleSignal\.fontScale\) \? undefined : this\.gridHeight\(\)\)/);
  assert.match(sequence, /\.id\('sequence-scroll'\)[\s\S]*?\.layoutWeight\(1\)/);
});
test('today sequential cards, subtask rows and history sequential rows separate L2/L3 and stack cleanly at large scale', () => {
  const source = read('today/TaskRow');
  assert.match(source, /sequenceTrackBar\(\): void[\s\S]*?if \(stackedAt\(this\.textScale\.fontScale\)\)[\s\S]*?Column\(\{ space: SPACE_XS \}\)[\s\S]*?Text\(this\.row\.sequenceProgressText\)[\s\S]*?this\.sequenceTrackLine\(\)[\s\S]*?else[\s\S]*?Row\(\{ space: SPACE_S \}\)[\s\S]*?this\.sequenceTrackLine\(\)[\s\S]*?Text\(this\.row\.sequenceProgressText\)[\s\S]*?\.textAlign\(TextAlign\.End\)\s*\.constraintSize\(\{ minWidth: TODAY_BUTTON_MIN_WIDTH \}\)/);
  assert.match(source, /if \(this\.row\.subtaskNote !== null\)[\s\S]*?if \(stackedAt\(this\.textScale\.fontScale\)\)[\s\S]*?Text\(this\.row\.subtaskNote\)[\s\S]*?Text\(this\.row\.scaleNote!\)[\s\S]*?else[\s\S]*?Row\(\{ space: SPACE_S \}\)[\s\S]*?Text\(this\.row\.subtaskNote\)[\s\S]*?Text\(this\.row\.scaleNote!\)/);
  const historyRow = read('history/HistoryRow');
  assert.match(historyRow, /if \(stackedAt\(this\.textScale\.fontScale\)\)[\s\S]*?Text\(this\.row\.subTrail\)\.fontSize\(FS_META\)/);
  assert.match(historyRow, /Text\(this\.row\.subTrail\)\s*\.fontSize\(FS_META\)/);
  for (const name of ['today/TodayPage', 'history/HistoryPage']) {
    const page = read(name);
    assert.match(page, /Flex\(\{\s*direction: stackedAt\(this\.textScale\.fontScale\) \? FlexDirection\.Column : FlexDirection\.Row[\s\S]*?freeSummaryRows\(line\)\.scriptureTitle[\s\S]*?freeSummaryRows\(line\)\.countText/, name);
  }
});

// 方块网格的可视高度由方块与间隔算出，最多三行；自由选品与顺序通读同用 5 列均分网格。
test('chapter chip grids show whole rows in a 5-column layout', () => {
  const theme = read('Theme');
  assert.match(theme, /export const CHIP_PITCH: number = MIN_TOUCH \+ SPACE_S;/);
  assert.match(theme, /export const CHIP_GRID_HEIGHT: number = 3 \* CHIP_PITCH - SPACE_S;/);
  for (const name of ['today/SequenceSheet', 'today/FreeSheet']) {
    const source = read(name);
    assert.match(source, /Column\(\{ space: SPACE_S \}\)[\s\S]{0,650}Row\(\{ space: SPACE_S \}\)[\s\S]{0,260}\.layoutWeight\(1\)[\s\S]{0,120}MIN_TOUCH/, name);
    assert.doesNotMatch(source, /MIN_TOUCH \+ \d/, name);
  }
});

// “更多设置”的副标题只在收起时预告内容；展开后不重复。子项标签不挂规则，合计规则由三态实时核对给出。
test('more-settings summary shows only while collapsed and the subtask label stays short', () => {
  assert.match(read('form/FormParts'), /if \(!this\.expanded\) \{\s*Text\(this\.note\)/);
  for (const name of ['task/CountTaskFields', 'task/SequenceTaskFields']) {
    assert.match(read(name), /MoreSettingsRow\(\{ expanded: this\.more, note: [^}]*'长期目标/, name);
  }
  const count = read('task/CountTaskFields');
  assert.match(count, /FieldLabel\(\{ title: '子项', optional: true \}\)/);
  assert.doesNotMatch(count, /各子项目标之和/);
  assert.match(count, /subtaskSumState\(this\.form\.dailyTarget, this\.form\.subtasks\)/);
});

// 行尾箭头的行始终左右排列：文字列只占箭头以外的宽度，大字号下不能被设成整行宽，否则箭头被挤出页边距。
test('the more-settings row keeps its chevron inside the gutter at every scale', () => {
  const parts = read('form/FormParts');
  const row = parts.slice(parts.indexOf('export struct MoreSettingsRow'), parts.indexOf('export struct LoadFailure'));
  assert.match(row, /\.layoutWeight\(1\)/);
  assert.doesNotMatch(row, /stackedAt|'100%'\s*:\s*undefined/);
  assert.match(row, /ExpandChevron\(\{ expanded: this\.expanded[^}]*\}\)\.flexShrink\(0\)/);
  for (const name of ['task/CountTaskFields', 'task/SequenceTaskFields']) {
    const source = read(name);
    assert.match(source, /MoreSettingsRow\(/, name);
    assert.doesNotMatch(source, /ExpandChevron/, name);
  }
});

// 影响预览按钮定稿：仅部数变化用实心“确认保存”，改写历史多日用空心“仍然保存”，返回均用无框浅实底“返回修改”。
test('side-by-side impact buttons use 确认保存 / 仍然保存 with SOFT 返回修改 across the codebase', async () => {
  const sequencePanel = await import('../entry/src/main/ets/presentation/SequencePanel.ts');
  assert.equal('IMPACT_CONFIRM_FULL' in sequencePanel, false);
  assert.equal('impactConfirmLabel' in sequencePanel, false);
  assert.deepEqual(sequencePanel.impactActions(false), {
    confirm: { label: '确认保存', accessibility: '确认保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
  });
  assert.deepEqual(sequencePanel.impactActions(true), {
    confirm: { label: '仍然保存', accessibility: '仍然保存', tone: 'OUTLINE' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
  });
  const panelSource = readFileSync(new URL('../entry/src/main/ets/presentation/SequencePanel.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(panelSource, /确认调整记录/);
  for (const name of ['task/TaskEditPage', 'today/SequenceSheet']) {
    const source = read(name);
    assert.match(source, /impactActions\(/, name);
    assert.doesNotMatch(source, /确认调整记录/, name);
    assert.match(source, /\.accessibilityText\([^\n]*\.confirm\.accessibility/, name);
    assert.match(source, /app\.color\.soft_btn/, name);
  }
});

// 各品次数表默认折叠态不显示表头与口径长注；展开详情后常规字号展示五列表头，大字号改为一条一块（大字号规则 1 与 4）。
test('chapter table switches to labelled blocks and hides column headers above the threshold', () => {
  const source = read('stats/StatsDetailParts');
  assert.match(source, /if \(this\.showSources\) \{\s*Text\(this\.table\.note\)[\s\S]*?if \(!stackedAt\(this\.textScale\.fontScale\)\) \{\s*Row\(\) \{\s*Text\(this\.table\.unit\)/);
  assert.match(source, /SegmentLine\(\{ segments: this\.row\.sourceSegments,/);
  // 半屏记录面板在大字号滚动模式下必须将左右 GUTTER 置于 Scroll 内部，且分项输入框由外层 Row 承接边框防右侧裁边。
  const record = read('today/RecordSheet');
  assert.match(record, /subtaskInputs\(\): void[\s\S]*?Row\(\) \{\s*TextInput\(\{ text: this\.subtaskTexts\[index\]/);
  for (const name of ['today/RecordSheet', 'today/SequenceSheet', 'today/FreeSheet']) {
    const sheet = read(name);
    assert.match(sheet, /Scroll\(\) \{\s*Column\(\) \{ this\.body\(\) \}[\s\S]*?\.padding\(\{ left: GUTTER, right: GUTTER,/, name);
  }
  // 所有零内边距透明内嵌 TextInput 必须显式 borderRadius(0) 防止大字号下系统默认胶囊圆角将边缘光标裁成细弧，且外框随字号增高。
  for (const name of ['form/FormParts', 'today/RecordSheet', 'today/SequenceSheet']) {
    const source = read(name);
    const inputs = [...source.matchAll(/TextInput\([\s\S]*?\.padding\(0\)/g)];
    assert.ok(inputs.length > 0, `${name} expected embedded TextInput`);
    for (const m of inputs) {
      assert.match(m[0], /\.borderRadius\(0\)/, `${name} embedded TextInput must reset borderRadius(0)`);
    }
  }
  assert.match(read('form/FormParts'), /Math\.max\(FIELD_HEIGHT, Math\.round\(FS_VALUE \* textScaleSignal\.fontScale \+ 26\)\)/);
});

// 今日、历史（含自由选品）、日课管理与经典列表的功课/经名支持常规 2 行、大字号通宽 3 行，已记录行右侧数值与首行顶对齐。
test('long task and scripture names wrap to two lines at default scale and three at large scale with top-aligned values', () => {
  const taskRow = read('today/TaskRow');
  assert.match(taskRow, /unrecordedCompactBody\(\): void[\s\S]*?Text\(this\.row\.name\)[\s\S]*?\.maxLines\(2\)/);
  assert.match(taskRow, /topRow\(\): void[\s\S]*?alignItems: ItemAlign\.Start[\s\S]*?\.maxLines\(stackedAt\(this\.textScale\.fontScale\) \? 3 : 2\)/);
  const historyRow = read('history/HistoryRow');
  assert.match(historyRow, /recordedRow\(\): void[\s\S]*?alignItems: ItemAlign\.Start[\s\S]*?\.maxLines\(stackedAt\(this\.textScale\.fontScale\) \? 3 : 2\)/);
  assert.match(historyRow, /unrecordedRow\(\): void[\s\S]*?alignItems: ItemAlign\.Start[\s\S]*?\.maxLines\(stackedAt\(this\.textScale\.fontScale\) \? 3 : 2\)/);
  for (const name of ['today/TodayPage', 'history/HistoryPage']) {
    const page = read(name);
    assert.match(page, /freeSummaryRows\(line\)\.scriptureTitle[\s\S]*?\.maxLines\(stackedAt\(this\.textScale\.fontScale\) \? 3 : 2\)/, name);
  }
  assert.match(read('task/TaskManagePage'), /Text\(this\.row\.name\)[\s\S]*?\.maxLines\(stackedAt\(textScaleSignal\.fontScale\) \? 3 : 2\)/);
  assert.match(read('scripture/ScripturePickPage'), /Text\(view\.scripture\.title\)[\s\S]*?\.maxLines\(stackedAt\(textScaleSignal\.fontScale\) \? 3 : 2\)/);
});

// 带返回箭头的整页共用 PageHeader，页名按页头上限放大、单行放不下时缩小。
test('every NavDestination page uses the shared PageHeader with capped single-line title', () => {
  const header = read('form/PageHeader');
  assert.match(header, /export struct PageHeader/);
  assert.match(header, /\.maxFontScale\(CHROME_MAX_FONT_SCALE\)/);
  assert.match(header, /\.maxLines\(1\)/);
  assert.match(header, /\.minFontSize\(FS_BODY\)/);
  const navPages = pages().filter(file => readFileSync(file, 'utf8').includes('NavDestination()'));
  assert.equal(navPages.length, 16);
  for (const file of navPages) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /\bPageHeader\(/, file.pathname);
    assert.doesNotMatch(source, /\bICON_BACK\b/, file.pathname);
  }
});

// 顶雾向列表延展 FOG_TAIL(24vp)：顶雾层必须不拦截触摸，且不得被无 Transparent 透传的嵌套 Stack 撑高盖住首条内容点击。
test('top edge fog never blocks touches on the first list item beneath FOG_TAIL', () => {
  for (const file of pages()) {
    const source = readFileSync(file, 'utf8');
    if (!source.includes("EdgeFog({ edge: 'TOP'")) continue;
    assert.match(source, /EdgeFog\(\{ edge: 'TOP'[\s\S]{0,160}\.hitTestBehavior\(HitTestMode\.None\)/, file.pathname);
    const wrapped = /Stack\(\{ alignContent: Alignment\.Top \}\)\s*\{\s*Column\(\)\s*\{\s*EdgeFog\(\{ edge: 'TOP'/.test(source);
    if (wrapped) {
      assert.match(source, /\.hitTestBehavior\(HitTestMode\.Transparent\)/, `${file.pathname} nested top fog Stack must pass touches through`);
    }
  }
  for (const name of ['today/TodayPage', 'history/HistoryPage']) {
    const source = read(name);
    assert.doesNotMatch(source, /Stack\(\{ alignContent: Alignment\.Top \}\)\s*\{\s*Column\(\)\s*\{\s*EdgeFog\(\{ edge: 'TOP'/, name);
  }
});

// 回顾页只读自由选品行不强撑 MIN_TOUCH 制造虚空；底部回向折叠行常规字号外扩 48vp 热区、大字号不截断，展开后平滑上推露明。
test('review page keeps compact read-only free rows, full touch bounds and scroll-into-view on notes expand', () => {
  const source = read('stats/ReviewPage');
  const freeRow = source.slice(source.indexOf("id(`review-free-"), source.indexOf("// 当期回向与备注折叠区"));
  assert.doesNotMatch(freeRow, /minHeight:\s*MIN_TOUCH/);
  const notesBlock = source.slice(source.indexOf("id('review-notes-toggle')"), source.lastIndexOf('build() {'));
  assert.match(notesBlock, /\.responseRegion\(stackedAt\(this\.textScale\.fontScale\)[\s\S]{0,120}MIN_TOUCH/);
  assert.match(notesBlock, /this\.pendingScrollNotes = expanding;/);
  assert.match(notesBlock, /this\.revealExpandedNotes\(newArea\);/);
  assert.match(source, /revealExpandedNotes\(area: Area\): void[\s\S]*?this\.scroller\.scrollTo\(\{[\s\S]*?motionReduced\(\)/);
});
