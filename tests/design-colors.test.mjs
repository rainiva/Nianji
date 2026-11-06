// 色值只在 docs/design/design.css 定义；应用资源 color.json 是它的副本，浅色与深色须逐项一致（名称里的 - 换成 _）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const css = read('docs/design/design.css');

// 设计稿的颜色写作 #RRGGBB 或 rgba()；ArkUI 资源写作 #RRGGBB 或 #AARRGGBB。
function arkColor(value) {
  if (value.startsWith('#')) return value.toUpperCase();
  const [r, g, b, a] = value.slice(5, -1).split(',').map(part => Number(part.trim()));
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(Math.round(a * 255))}${hex(r)}${hex(g)}${hex(b)}`;
}

function designTokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  const block = css.slice(start, css.indexOf('}', start));
  const tokens = {};
  for (const [, name, value] of block.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))/g)) tokens[name.replace(/-/g, '_')] = arkColor(value);
  return tokens;
}

function appColors(path) {
  const colors = {};
  for (const { name, value } of JSON.parse(read(path)).color) colors[name] = value.toUpperCase();
  return colors;
}

test('the app colors are the design tokens, in light and in dark', () => {
  assert.equal(arkColor('rgba(43, 42, 39, .38)'), '#612B2A27');
  assert.deepEqual(appColors('entry/src/main/resources/base/element/color.json'), designTokens(':root'));
  assert.deepEqual(appColors('entry/src/main/resources/dark/element/color.json'), designTokens(':root[data-theme="dark"]'));
});
