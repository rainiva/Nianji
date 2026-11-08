import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

test('font preferences map roles, scale levels and settings summaries', async () => {
  const moduleUrl = new URL('../entry/src/main/ets/presentation/FontPrefs.ts', import.meta.url);
  assert.ok(existsSync(moduleUrl), 'font preference presentation module exists');
  const { fontFamilies, fontScaleLevels, fontSummary, FONT_KAI, FONT_SYSTEM } = await import(moduleUrl.href);
  assert.deepEqual(fontFamilies('STANDARD'), { title: FONT_KAI, name: FONT_SYSTEM });
  assert.deepEqual(fontFamilies('KAI'), { title: FONT_KAI, name: FONT_KAI });
  assert.deepEqual(fontFamilies('SANS'), { title: FONT_SYSTEM, name: FONT_SYSTEM });
  assert.notEqual(FONT_KAI, FONT_SYSTEM);
  const levels = fontScaleLevels();
  assert.deepEqual(levels.map(level => level.multiplier), [1, 1.25, 1.5, 1.75, 2]);
  assert.deepEqual(levels.map(level => level.label), ['标准', '大', '较大', '特大', '最大']);
  assert.equal(fontSummary({ fontStyle: 'STANDARD', fontScale: 'SYSTEM' }), '标准 · 跟随系统');
  for (const [style, label] of [['STANDARD', '标准'], ['KAI', '楷体'], ['SANS', '黑体']]) {
    for (const level of levels) {
      assert.equal(fontSummary({ fontStyle: style, fontScale: level.value }), `${label} · ${level.label}`);
    }
  }
  levels[0].label = 'changed';
  assert.equal(fontScaleLevels()[0].label, '标准');
});
