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
  for (const name of ['today/FreeSheet', 'today/SequenceSheet']) {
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
  const spacing = row.match(/^Row\(\{ space: stackedAt\(textScaleSignal.fontScale\) \? (\d+) : 4 \}\)/);
  assert.ok(spacing, 'free stepper row must switch spacing only at large scale');
  assert.ok(Number(spacing[1]) >= 16, 'large free stepper spacing must be at least 16');
});

test('sequence stepper row clears the stacked input without changing default layout', () => {
  const source = read('today/SequenceSheet');
  const minus = source.indexOf(".id('sequence-minus')");
  const row = source.slice(source.lastIndexOf('Row(', minus), source.indexOf("Text('点数字可直接输入')", minus));
  assert.match(row, /^Row\(\{ space: 18 \}\)/);
  // Match the row's modifier chain, so a button margin cannot satisfy the guard.
  const modifiers = row.slice(row.lastIndexOf("}.width('100%')"));
  const margin = modifiers.match(/\.margin\(\{ top: stackedAt\(textScaleSignal.fontScale\) \? (\d+) : undefined \}\)/);
  assert.ok(margin, 'sequence stepper row must gain top margin only at large scale');
  assert.ok(Number(margin[1]) >= 12, 'stacked input needs at least 12 of clearance');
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
  assert.match(source, /\.accessibilityText\(this.segments.join\(' '\)\)/);
  assert.match(source, /\.id\(index === 0 \? this.firstSegmentId : undefined\)/);
  assert.match(read('history/HistoryPage'), /firstSegmentId: 'history-day-title'/);
  const stats = read('stats/StatsPage').split('ForEach(this.model.daysSegments')[1].split(".id('stats-days')")[0];
  assert.match(stats, /Span\(part.text\)/);
  assert.match(stats, /\.constraintSize\(\{ maxWidth: '100%' \}\)/);
  assert.doesNotMatch(stats, /\.maxLines\(1\)/);
});

test('fixed history date chrome caps weekday and day labels', () => {
  const source = read('history/DateStrip');
  for (const text of ['this.day.weekday', 'this.day.day', 'name']) {
    const block = source.slice(source.indexOf(`Text(${text})`)).split(/\n\s*(?:Text\(|\/\/|\},)/)[0];
    assert.match(block, /\.maxFontScale\(CHROME_MAX_FONT_SCALE\)/);
  }
});
test('large sheets release inner scroll caps so the outer body owns scrolling', () => {
  const free = read('today/FreeSheet');
  assert.doesNotMatch(free, /\.height\(108\)/);
  assert.match(free, /\.height\(stackedAt\(textScaleSignal.fontScale\) \? undefined : 108\)/);
  assert.match(free, /maxHeight: stackedAt\(textScaleSignal.fontScale\) \? undefined : 162/);
  const sequence = read('today/SequenceSheet');
  assert.doesNotMatch(sequence, /\.constraintSize\(\{ maxHeight: 120 \}\)/);
  assert.match(sequence, /maxHeight: stackedAt\(textScaleSignal.fontScale\) \? undefined : 120/);
});
test('today name and sequence note share one vertical name block at every scale', () => {
  const source = read('today/TaskRow');
  assert.equal((source.match(/Text\(this.row.nameNote\)/g) ?? []).length, 1);
  assert.match(source, /Column\(\)[\s\S]*?Text\(this.row.name\)[\s\S]*?Text\(this.row.nameNote\)[\s\S]*?\.layoutWeight\(stackedAt\(this.textScale.fontScale\) \? 0 : 1\)/);
});
