#!/usr/bin/env node
/**
 * Single-source visual token generator from docs/design/design.css.
 *
 * Emits:
 *   - HarmonyOS: entry/src/main/resources/{base,dark}/element/color.json
 *   - Android (when android/app/src/main/kotlin/... exists): NianjiColors.kt
 *
 * Usage:
 *   node scripts/design-tokens.mjs          # write generated targets
 *   node scripts/design-tokens.mjs --check  # verify zero drift without writing
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DESIGN_CSS_REL = 'docs/design/design.css';
export const HARMONY_LIGHT_REL = 'entry/src/main/resources/base/element/color.json';
export const HARMONY_DARK_REL = 'entry/src/main/resources/dark/element/color.json';
export const ANDROID_COLORS_REL = 'android/app/src/main/kotlin/com/app/nianji/ui/theme/NianjiColors.kt';

const TOKEN_NAME_RE = /^[a-z][a-z0-9_]*$/;

export function cssColorToArgbHex(value) {
  const trimmed = String(value ?? '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9]*\.?[0-9]+)\s*\)$/.exec(trimmed);
  if (!m) throw new Error(`Unsupported color literal: ${trimmed}`);
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const a = Number(m[4]);
  if (r > 255 || g > 255 || b > 255 || a < 0 || a > 1) {
    throw new Error(`Color channel out of range: ${trimmed}`);
  }
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(Math.round(a * 255))}${hex(r)}${hex(g)}${hex(b)}`;
}

export function argbHexToKotlinLong(argbHex) {
  const raw = argbHex.replace(/^#/, '').toUpperCase();
  const full = raw.length === 6 ? `FF${raw}` : raw;
  if (!/^[0-9A-F]{8}$/.test(full)) throw new Error(`Invalid ARGB hex: ${argbHex}`);
  return `0x${full}`;
}

export function snakeToCamel(name) {
  return name.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function parseCssBlock(cssText, selector) {
  const marker = `${selector} {`;
  const start = cssText.indexOf(marker);
  if (start < 0) throw new Error(`Missing CSS selector block: ${selector}`);
  const end = cssText.indexOf('}', start);
  if (end < 0) throw new Error(`Unterminated CSS selector block: ${selector}`);
  const block = cssText.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, '');
  const entries = [];
  const seen = new Set();
  for (const [, rawName, rawValue] of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))/g)) {
    const name = rawName.replace(/-/g, '_');
    if (!TOKEN_NAME_RE.test(name)) throw new Error(`Invalid token name: ${name}`);
    if (seen.has(name)) throw new Error(`Duplicate color token "${name}" in ${selector}`);
    seen.add(name);
    entries.push([name, cssColorToArgbHex(rawValue)]);
  }
  if (entries.length === 0) throw new Error(`No color tokens found in ${selector}`);
  return entries;
}

export function parseDesignColors(cssText) {
  const light = parseCssBlock(cssText, ':root');
  const dark = parseCssBlock(cssText, ':root[data-theme="dark"]');
  const lightKeys = light.map(([k]) => k).sort().join(',');
  const darkKeys = dark.map(([k]) => k).sort().join(',');
  if (lightKeys !== darkKeys) {
    throw new Error('Light (:root) and dark (:root[data-theme="dark"]) color token keys must match');
  }
  return { light, dark };
}

function formatHarmonyColorJson(entries) {
  const lines = entries.map(([name, value]) => `    { "name": "${name}", "value": "${value}" }`);
  return `{\n  "color": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

export function buildHarmonyColorResources(cssText) {
  const { light, dark } = parseDesignColors(cssText);
  return new Map([
    [HARMONY_LIGHT_REL, formatHarmonyColorJson(light)],
    [HARMONY_DARK_REL, formatHarmonyColorJson(dark)],
  ]);
}

export function buildAndroidColorsKotlin(cssText) {
  const { light, dark } = parseDesignColors(cssText);
  const props = light.map(([name]) => `    val ${snakeToCamel(name)}: Color,`);
  const renderPalette = (valName, entries) => [
    `val ${valName} = NianjiColorScheme(`,
    ...entries.map(([name, hex]) => `    ${snakeToCamel(name)} = Color(${argbHexToKotlinLong(hex)}),`),
    ')',
  ];
  return [
    '// GENERATED FILE - DO NOT EDIT BY HAND.',
    '// Source of truth: docs/design/design.css (regenerate via `node scripts/design-tokens.mjs`).',
    'package com.app.nianji.ui.theme',
    '',
    'import androidx.compose.runtime.Immutable',
    'import androidx.compose.ui.graphics.Color',
    '',
    '@Immutable',
    'data class NianjiColorScheme(',
    ...props,
    ')',
    '',
    ...renderPalette('LightNianjiColors', light),
    '',
    ...renderPalette('DarkNianjiColors', dark),
    '',
  ].join('\n');
}

export function buildAllTargets(cssText, repoRoot = ROOT) {
  const outputs = buildHarmonyColorResources(cssText);
  const androidTargetDir = dirname(join(repoRoot, ANDROID_COLORS_REL));
  if (existsSync(androidTargetDir)) {
    outputs.set(ANDROID_COLORS_REL, buildAndroidColorsKotlin(cssText));
  }
  return outputs;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const cssText = readFileSync(join(ROOT, DESIGN_CSS_REL), 'utf8');
  const outputs = buildAllTargets(cssText, ROOT);
  const drifted = [];
  for (const [rel, expected] of outputs) {
    const abs = join(ROOT, rel);
    const current = existsSync(abs) ? readFileSync(abs, 'utf8').replaceAll('\r\n', '\n') : '';
    if (checkOnly) {
      if (current !== expected) drifted.push(rel);
    } else {
      writeFileSync(abs, expected, 'utf8');
      console.log(`wrote ${rel}`);
    }
  }
  if (checkOnly && drifted.length > 0) {
    process.stderr.write(`design-tokens drift detected (run \`node scripts/design-tokens.mjs\`):\n`);
    for (const rel of drifted) process.stderr.write(`  - ${rel}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
