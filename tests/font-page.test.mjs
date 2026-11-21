import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pagePath = 'entry/src/main/ets/pages/settings/FontPage.ets';
test('font page provides settings-only preview, accessible choices and one slider step per level', () => {
  assert.ok(existsSync(pagePath), 'font settings page must exist');
  const page = readFileSync(pagePath, 'utf8');
  for (const copy of ['念佛', '今日 30,000 / 50,000 声', '记 20,000 声', '字体样式', '字体大小']) assert.ok(page.includes(copy));
  assert.match(page, /accessibilityGroup\(true\)\.accessibilityText\('预览/);
  // 滑块格数跟着档位数走，不写死（档位由 FontPrefs 定义，现为三档）。
  assert.match(page, /Slider\(\{ value: this\.scaleIndex\(\), min: 0, max: this\.levels\.length - 1, step: 1 \}\)/);
  assert.match(page, /await services\.settings\.setFontStyle\(style\)/);
  assert.match(page, /await services\.settings\.setFontScale\(scale\)/);
  assert.doesNotMatch(page, /services\.(records|tasks)\./);
  for (const copy of [
    '页面标题用楷体，如“今日”“设置”；日课名、经名和各项设置用鸿蒙黑体。',
    '页面标题，以及日课名、经名和各项设置的名称都用楷体。',
    '全部文字都用鸿蒙黑体，页面标题也是。',
    '数字、按钮和说明文字在三种样式下都用鸿蒙黑体，小字号也清楚。楷体没有收录的生僻字会用黑体显示。',
    '随手机设置里的字体大小变化', '只改变念迹里的字，不影响其他应用。'
  ]) assert.ok(page.includes(copy), copy);
  for (const id of ['font-back', 'font-list', 'font-preview', 'font-scale-system', 'font-scale-custom',
    'font-scale-slider', 'font-scale-current']) assert.ok(page.includes(`'${id}'`), id);
  assert.ok(page.includes('`font-style-${style}`'));
  assert.match(page, /ForEach\(this\.levels,[\s\S]*?Text\(level\.label\)/);
});

test('font entry is routed between appearance and grip settings', () => {
  const settings = readFileSync('entry/src/main/ets/pages/settings/SettingsPage.ets', 'utf8');
  assert.ok(settings.includes("rowId: 'settings-font'"));
  assert.ok(settings.indexOf("rowId: 'settings-font'") > settings.indexOf(".id('settings-dark')"));
  assert.ok(settings.indexOf("rowId: 'settings-font'") < settings.indexOf(".id('settings-grip')"));
  assert.match(readFileSync('entry/src/main/ets/pages/Index.ets', 'utf8'), /name === 'font'[\s\S]*FontPage\(\{ stack: this.stack \}\)/);
});
