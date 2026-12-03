import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pagePath = 'entry/src/main/ets/pages/settings/FontPage.ets';
test('font page reuses real TaskRow for canvas preview and zero-jump style and scale segments', () => {
  assert.ok(existsSync(pagePath), 'font settings page must exist');
  const page = readFileSync(pagePath, 'utf8');
  for (const copy of ['11月27日', '十月十五 · 小雪', '每日静心临帖', '古文观止通读', '字体样式', '字体大小']) assert.ok(page.includes(copy), copy);
  assert.doesNotMatch(page, /十斋日|阿弥陀佛|地藏菩萨|经名/);
  assert.match(page, /TaskRow\(\{ row: row, preview: true \}\)/, 'preview must render real TaskRow so default and large-font layouts never drift');
  assert.match(page, /taskRow\(PREVIEW_COUNT_TASK\)/);
  assert.match(page, /taskRow\(PREVIEW_SEQUENCE_TASK\)/);
  assert.match(page, /status:\s*'REACHED'/);
  assert.match(page, /booksCompletedOnDay:\s*1/);
  assert.match(page, /SegmentLine\(\{\s*styledSegments: PREVIEW_SUMMARY\.segments/);
  assert.match(page, /accessibilityGroup\(true\)\s*\.accessibilityText\('预览/);
  assert.equal((page.match(/SegmentSwitch\(\{/g) ?? []).length, 2, 'style and scale both use SegmentSwitch');
  assert.match(page, /label:\s*'系统',\s*value:\s*'SYSTEM',\s*id:\s*'font-scale-system'/);
  assert.match(page, /id:\s*`font-scale-\$\{level\.value\}`/);
  assert.match(page, /await services\.settings\.setFontStyle\(style\)/);
  assert.match(page, /await services\.settings\.setFontScale\(scale\)/);
  assert.doesNotMatch(page, /services\.(records|tasks)\./);
  assert.doesNotMatch(page, /只改变念迹|Slider\(/);
  for (const copy of [
    '标题用楷体，日课与书目用鸿蒙黑体',
    '标题、日课与书目都用楷体',
    '全部文字都用鸿蒙黑体',
    '随手机设置里的字体大小变化',
  ]) assert.ok(page.includes(copy), copy);
  for (const id of ['font-back', 'font-list', 'font-preview', 'font-style-STANDARD', 'font-style-KAI',
    'font-style-SANS', 'font-scale-system', 'font-follow-restart-note']) assert.ok(page.includes(`'${id}'`), id);
});

test('font entry is routed between appearance and lunar settings', () => {
  const settings = readFileSync('entry/src/main/ets/pages/settings/SettingsPage.ets', 'utf8');
  assert.ok(settings.includes("rowId: 'settings-font'"));
  assert.ok(settings.indexOf("rowId: 'settings-font'") > settings.indexOf(".id('settings-dark')"));
  assert.ok(settings.indexOf("rowId: 'settings-font'") < settings.indexOf(".id('settings-lunar')"));
  assert.match(readFileSync('entry/src/main/ets/pages/Index.ets', 'utf8'), /name === 'font'[\s\S]*FontPage\(\{ stack: this.stack \}\)/);
});
