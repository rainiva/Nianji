import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ANDROID_COLORS_REL,
  DESIGN_CSS_REL,
  buildAllTargets,
  buildAndroidColorsKotlin,
  cssColorToArgbHex,
  parseDesignColors,
} from '../scripts/design-tokens.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('generated HarmonyOS (and Android when mounted) color resources match docs/design/design.css byte-for-byte', () => {
  const css = readFileSync(join(ROOT, DESIGN_CSS_REL), 'utf8');
  const outputs = buildAllTargets(css, ROOT);
  for (const [rel, expected] of outputs) {
    const abs = join(ROOT, rel);
    assert.ok(existsSync(abs), `missing generated token artifact: ${rel}`);
    const actual = readFileSync(abs, 'utf8').replaceAll('\r\n', '\n');
    assert.equal(actual, expected, `${rel} drifted from ${DESIGN_CSS_REL}; regenerate via \`node scripts/design-tokens.mjs\``);
  }
});

test('Android Kotlin color emitter formats all light & dark semantic tokens as Compose Color(0xAARRGGBB)', () => {
  const css = readFileSync(join(ROOT, DESIGN_CSS_REL), 'utf8');
  const { light } = parseDesignColors(css);
  const kt = buildAndroidColorsKotlin(css);
  assert.match(kt, /^\/\/ GENERATED FILE - DO NOT EDIT BY HAND\./);
  assert.match(kt, /package com\.app\.nianji\.ui\.theme/);
  assert.match(kt, /paper = Color\(0xFFF3EEE2\)/);
  assert.match(kt, /scrim = Color\(0x612B2A27\)/);
  assert.match(kt, /paper = Color\(0xFF131716\)/);
  assert.equal((kt.match(/val [a-zA-Z0-9]+: Color,/g) ?? []).length, light.length);

  if (existsSync(join(ROOT, ANDROID_COLORS_REL))) {
    assert.equal(readFileSync(join(ROOT, ANDROID_COLORS_REL), 'utf8').replaceAll('\r\n', '\n'), kt);
    const { dark } = parseDesignColors(css);
    const lightPaper = light.find(([k]) => k === 'paper')?.[1];
    const darkPaper = dark.find(([k]) => k === 'paper')?.[1];
    const lightTheme = readFileSync(join(ROOT, 'android/app/src/main/res/values/themes.xml'), 'utf8');
    const darkTheme = readFileSync(join(ROOT, 'android/app/src/main/res/values-night/themes.xml'), 'utf8');
    assert.ok(lightTheme.includes(`<color name="nianji_window_bg">${lightPaper}</color>`), `values/themes.xml nianji_window_bg must match --paper (${lightPaper})`);
    assert.ok(darkTheme.includes(`<color name="nianji_window_bg">${darkPaper}</color>`), `values-night/themes.xml nianji_window_bg must match dark --paper (${darkPaper})`);
  }
});

test('design-tokens parser strips CSS comments, supports digits and rejects mismatched keys or invalid colors (negative tests)', () => {
  assert.equal(cssColorToArgbHex('#f3eee2'), '#F3EEE2');
  assert.equal(cssColorToArgbHex('rgba(43, 42, 39, .38)'), '#612B2A27');
  assert.throws(() => cssColorToArgbHex('rgb(1,2,3)'), /Unsupported color literal/);
  const parsed = parseDesignColors(
    ':root { /* --ghost: #000000; */ --paper-2: #F3EEE2; }\n:root[data-theme="dark"] { --paper-2: #131716; }\n',
  );
  assert.deepEqual(parsed.light, [['paper_2', '#F3EEE2']]);
  assert.throws(
    () => parseDesignColors(':root { --paper: #F3EEE2; }\n:root[data-theme="dark"] { --surface: #1C2220; }\n'),
    /must match/,
  );
});
