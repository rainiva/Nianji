// 界面文案用到的每个字都必须在字体子集里，且子集字体真有这个字的字形；改了文案后运行 python 品牌/subset_font.py 重新生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = [
  'entry/src/main/ets/domain',
  'entry/src/main/ets/presentation',
  'entry/src/main/ets/pages',
  'entry/src/main/ets/widget',
  'android/core-domain/src/main/kotlin',
  'android/core-presentation/src/main/kotlin',
  'android/app/src/main/kotlin',
  'android/app/src/main/res/values',
];
const FONT = join(root, 'entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf');
const MANIFEST = join(root, '品牌/字体子集.txt');

function files(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (name.endsWith('.ts') || name.endsWith('.ets') || name.endsWith('.kt') || name === 'strings.xml') out.push(full);
  }
  return out;
}

// 读 TrueType 字体的 cmap，返回有字形的码位（只认 Windows Unicode 的格式 4 与格式 12）。表缺失或不是 TrueType 时断言失败。
function mappedCodePoints(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const version = view.getUint32(0);
  assert.ok(version === 0x00010000 || version === 0x4f54544f, 'not a TrueType/OpenType font');
  const tables = new Map();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...buffer.subarray(at, at + 4)), view.getUint32(at + 8));
  }
  for (const tag of ['cmap', 'maxp', 'glyf', 'loca']) assert.ok(tables.has(tag), `font has no ${tag} table`);
  const numGlyphs = view.getUint16(tables.get('maxp') + 4);
  const cmap = tables.get('cmap');
  const points = new Set();
  const add = (codePoint, glyph) => { if (glyph !== 0 && glyph < numGlyphs) points.add(codePoint); };
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const platform = view.getUint16(cmap + 4 + i * 8);
    const encoding = view.getUint16(cmap + 6 + i * 8);
    const sub = cmap + view.getUint32(cmap + 8 + i * 8);
    if (platform !== 3 || (encoding !== 1 && encoding !== 10)) continue;
    const format = view.getUint16(sub);
    if (format === 4) {
      const segX2 = view.getUint16(sub + 6);
      const ends = sub + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const offsets = deltas + segX2;
      for (let s = 0; s < segX2; s += 2) {
        const start = view.getUint16(starts + s);
        const end = view.getUint16(ends + s);
        const delta = view.getInt16(deltas + s);
        const rangeOffset = view.getUint16(offsets + s);
        for (let codePoint = start; codePoint <= end && codePoint !== 0xffff; codePoint++) {
          if (rangeOffset === 0) {
            add(codePoint, (codePoint + delta) & 0xffff);
          } else {
            const glyph = view.getUint16(offsets + s + rangeOffset + (codePoint - start) * 2);
            add(codePoint, glyph === 0 ? 0 : (glyph + delta) & 0xffff);
          }
        }
      }
    } else if (format === 12) {
      for (let g = 0; g < view.getUint32(sub + 12); g++) {
        const at = sub + 16 + g * 12;
        const start = view.getUint32(at);
        const end = view.getUint32(at + 4);
        const first = view.getUint32(at + 8);
        for (let codePoint = start; codePoint <= end; codePoint++) add(codePoint, first + codePoint - start);
      }
    }
  }
  return points;
}

test('every character the interface shows is in the bundled font subset', () => {
  const manifest = new Set(readFileSync(MANIFEST, 'utf8').replace(/\r?\n/g, ''));
  const missing = new Set();
  for (const dir of SOURCES) {
    for (const file of files(join(root, dir))) {
      for (const ch of readFileSync(file, 'utf8')) if (ch.codePointAt(0) > 0x7e && !/\s/.test(ch) && !manifest.has(ch)) missing.add(ch);
    }
  }
  assert.deepEqual([...missing], [], 'run: python 品牌/subset_font.py');
  assert.ok(existsSync(join(root, 'entry/src/main/resources/rawfile/fonts/OFL.txt')));
});

test('the subset font has a glyph for every listed character', () => {
  const mapped = mappedCodePoints(readFileSync(FONT));
  const listed = [...readFileSync(MANIFEST, 'utf8').replace(/\r?\n/g, '')];
  assert.ok(listed.length > 7000, 'the list should hold GB2312 and the interface text');
  assert.deepEqual(listed.filter(ch => !mapped.has(ch.codePointAt(0))), [], 'run: python 品牌/subset_font.py');
});
