#!/usr/bin/env node
/**
 * Single-source shared asset sync from HarmonyOS/docs into android/app.
 *
 * Usage:
 *   node scripts/sync-android-assets.mjs          # copy shared assets & remove orphan lotus webps
 *   node scripts/sync-android-assets.mjs --check  # verify byte-exact sync & zero orphans without writing
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MATCHED_GROUPS = [
  {
    srcDirRel: 'entry/src/main/resources/base/media',
    pattern: /^lotus_.+\.webp$/,
    dstDirRel: 'android/app/src/main/res/drawable-nodpi',
  },
  {
    srcDirRel: 'entry/src/main/resources/dark/media',
    pattern: /^lotus_.+\.webp$/,
    dstDirRel: 'android/app/src/main/res/drawable-night-nodpi',
  },
];

const EXACT_PAIRS = [
  ['AppScope/resources/base/media/app_icon_background.png', 'android/app/src/main/res/drawable-nodpi/app_icon_background.png'],
  ['AppScope/resources/base/media/app_icon_foreground.png', 'android/app/src/main/res/drawable-nodpi/app_icon_foreground.png'],
  ['entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf', 'android/app/src/main/res/font/lxgw_wenkai_subset.ttf'],
  ['entry/src/main/resources/rawfile/fonts/OFL.txt', 'android/app/src/main/assets/fonts/OFL.txt'],
  ['docs/privacy-policy.md', 'android/app/src/main/assets/privacy-policy.md'],
];

export function buildAndroidAssetMap(repoRoot = ROOT) {
  const pairs = [];
  for (const { srcDirRel, pattern, dstDirRel } of MATCHED_GROUPS) {
    const abs = join(repoRoot, srcDirRel);
    if (!existsSync(abs)) {
      throw new Error(`Missing source asset directory: ${srcDirRel}`);
    }
    const matched = readdirSync(abs).filter(name => pattern.test(name)).sort();
    if (matched.length === 0) {
      throw new Error(`No assets matching ${pattern} in ${srcDirRel}`);
    }
    for (const name of matched) {
      pairs.push([`${srcDirRel}/${name}`, `${dstDirRel}/${name}`]);
    }
  }
  pairs.push(...EXACT_PAIRS);
  return pairs;
}

function findOrphanAssets(repoRoot, expectedDstSet) {
  const orphans = [];
  for (const { pattern, dstDirRel } of MATCHED_GROUPS) {
    const dstAbs = join(repoRoot, dstDirRel);
    if (!existsSync(dstAbs)) continue;
    for (const name of readdirSync(dstAbs).sort()) {
      if (!pattern.test(name)) continue;
      const rel = `${dstDirRel}/${name}`;
      if (!expectedDstSet.has(rel)) orphans.push(rel);
    }
  }
  return orphans;
}

function sha256(absPath) {
  return createHash('sha256').update(readFileSync(absPath)).digest('hex');
}

export function checkAndroidAssetSync(repoRoot = ROOT) {
  const errors = [];
  let pairs;
  try {
    pairs = buildAndroidAssetMap(repoRoot);
  } catch (err) {
    return [err instanceof Error ? err.message : String(err)];
  }
  const expectedDstSet = new Set(pairs.map(([, dst]) => dst));
  for (const [srcRel, dstRel] of pairs) {
    const srcAbs = join(repoRoot, srcRel);
    const dstAbs = join(repoRoot, dstRel);
    if (!existsSync(srcAbs)) {
      errors.push(`missing source asset: ${srcRel}`);
      continue;
    }
    if (!existsSync(dstAbs)) {
      errors.push(`missing synced android asset: ${dstRel} (source: ${srcRel})`);
      continue;
    }
    if (sha256(srcAbs) !== sha256(dstAbs)) {
      errors.push(`asset drift: ${dstRel} differs from ${srcRel} - run \`node scripts/sync-android-assets.mjs\``);
    }
  }
  for (const orphanRel of findOrphanAssets(repoRoot, expectedDstSet)) {
    errors.push(`orphan android asset not present in source: ${orphanRel} - run \`node scripts/sync-android-assets.mjs\``);
  }
  return errors;
}

export function syncAndroidAssets(repoRoot = ROOT) {
  const pairs = buildAndroidAssetMap(repoRoot);
  const expectedDstSet = new Set(pairs.map(([, dst]) => dst));
  let copied = 0;
  for (const [srcRel, dstRel] of pairs) {
    const srcAbs = join(repoRoot, srcRel);
    const dstAbs = join(repoRoot, dstRel);
    if (!existsSync(srcAbs)) throw new Error(`Missing source asset: ${srcRel}`);
    mkdirSync(dirname(dstAbs), { recursive: true });
    if (!existsSync(dstAbs) || sha256(srcAbs) !== sha256(dstAbs)) {
      copyFileSync(srcAbs, dstAbs);
      copied += 1;
    }
  }
  let removed = 0;
  for (const orphanRel of findOrphanAssets(repoRoot, expectedDstSet)) {
    unlinkSync(join(repoRoot, orphanRel));
    removed += 1;
  }
  return { copied, removed, total: pairs.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--check')) {
    const errs = checkAndroidAssetSync(ROOT);
    if (errs.length > 0) {
      for (const e of errs) process.stderr.write(`${e}\n`);
      process.exit(1);
    }
    console.log(`android assets in sync (${buildAndroidAssetMap(ROOT).length} files)`);
  } else {
    const { copied, removed, total } = syncAndroidAssets(ROOT);
    console.log(`synced android assets (${copied} updated, ${removed} orphans removed / ${total} total)`);
  }
}
