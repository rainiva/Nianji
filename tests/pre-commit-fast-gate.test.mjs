import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkAddedLines,
  checkFileBytesHygiene,
  checkLocMarginFreeze,
  checkSchemaVersionBump,
  checkStagedPathPolicy,
  parseAddedLinesFromUnifiedDiff,
  runFastGate,
} from '../scripts/pre-commit-fast-gate.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('staged path policy blocks secrets, signing keystores, heavy binaries and oversize files while allowing WenKai font subset', () => {
  assert.match(checkStagedPathPolicy('build-profile.json5', 100).join('\n'), /本地签名/);
  assert.match(checkStagedPathPolicy('android/local.properties', 100).join('\n'), /本地签名/);
  assert.match(checkStagedPathPolicy('android/release.jks', 100).join('\n'), /密钥或证书/);
  assert.match(checkStagedPathPolicy('android/app.keystore', 100).join('\n'), /密钥或证书/);
  assert.match(checkStagedPathPolicy('out/nianji.apk', 100).join('\n'), /重型二进制/);
  assert.match(checkStagedPathPolicy('out/nianji.aab', 100).join('\n'), /重型二进制/);
  assert.match(checkStagedPathPolicy('entry/src/main/ets/Huge.ts', 2 * 1024 * 1024).join('\n'), /超过上限/);
  assert.deepEqual(checkStagedPathPolicy('entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf', 3.5 * 1024 * 1024), []);
  assert.deepEqual(checkStagedPathPolicy('android/app/src/main/res/font/lxgw_wenkai_subset.ttf', 3.5 * 1024 * 1024), []);
});

test('byte hygiene checks enforce no UTF-8 BOM, valid UTF-8, LF hooks and ASCII .ps1', () => {
  assert.match(checkFileBytesHygiene('entry/src/main/ets/domain/A.ts', Buffer.from([0xef, 0xbb, 0xbf, 0x61])).join('\n'), /BOM/);
  assert.match(checkFileBytesHygiene('entry/src/main/ets/domain/A.ts', Buffer.from([0xff, 0xfe])).join('\n'), /非法 UTF-8/);
  assert.match(checkFileBytesHygiene('.githooks/pre-commit', Buffer.from('#!/bin/sh\r\necho ok\r\n')).join('\n'), /LF/);
  assert.match(checkFileBytesHygiene('scripts/check.ps1', Buffer.from('# 中文\n', 'utf8')).join('\n'), /ASCII/);
  assert.deepEqual(checkFileBytesHygiene('.githooks/pre-commit', readFileSync(join(ROOT, '.githooks/pre-commit'))), []);
  assert.deepEqual(checkFileBytesHygiene('.githooks/pre-push', readFileSync(join(ROOT, '.githooks/pre-push'))), []);
  assert.deepEqual(checkFileBytesHygiene('scripts/check.ps1', readFileSync(join(ROOT, 'scripts/check.ps1'))), []);
  assert.deepEqual(checkFileBytesHygiene('scripts/android-gradle.ps1', readFileSync(join(ROOT, 'scripts/android-gradle.ps1'))), []);
  assert.deepEqual(checkFileBytesHygiene('android/gradlew', readFileSync(join(ROOT, 'android/gradlew'))), []);
});

test('added lines guard blocks conflict markers, secrets, @ts-ignore, debugger, .only/.skip and Math.random', () => {
  const fakeAk = 'LTAI' + '5t1234567890abcd';
  const diff = [
    'diff --git a/entry/src/main/ets/domain/X.ts b/entry/src/main/ets/domain/X.ts',
    '@@ -1,0 +1,4 @@',
    '+<<<<<<< HEAD',
    '+// @ts-ignore',
    '+debugger;',
    `+const k = "${fakeAk}";`,
  ].join('\n');
  const added = parseAddedLinesFromUnifiedDiff(diff);
  const errs = checkAddedLines('entry/src/main/ets/domain/X.ts', added).join('\n');
  assert.match(errs, /冲突标记/);
  assert.match(errs, /@ts-ignore/);
  assert.match(errs, /debugger/);
  assert.match(errs, /AccessKey/);

  const testErrs = checkAddedLines('tests/new.test.mjs', [{ line: 1, text: "test.only('x', () => Math.random());" }]).join('\n');
  assert.match(testErrs, /聚焦测试/);
  assert.match(testErrs, /非确定性随机源/);
});

test('schema version bump & LOC margin freeze gates catch missing bumps and tight-margin growth', () => {
  const oldSchema = 'export const SCHEMA_VERSION: number = 3;\nexport const S = [`CREATE TABLE task (id TEXT)`];\n';
  const badSchema = 'export const SCHEMA_VERSION: number = 3;\nexport const S = [`CREATE TABLE task (id TEXT, x INT)`];\n';
  const goodSchema = 'export const SCHEMA_VERSION: number = 4;\nexport const S = [`CREATE TABLE task (id TEXT, x INT)`];\n';
  assert.match(checkSchemaVersionBump(oldSchema, badSchema).join('\n'), /SCHEMA_VERSION 未递增/);
  assert.deepEqual(checkSchemaVersionBump(oldSchema, goodSchema), []);

  const nearLimit = Array.from({ length: 685 }, (_, i) => `const a${i} = ${i};`).join('\n');
  const grown = `${nearLimit}\nconst extra = 1;`;
  assert.match(checkLocMarginFreeze('entry/src/main/ets/domain/Big.ts', nearLimit, grown, 700, 20).join('\n'), /余量不足 20 行/);
  assert.deepEqual(checkLocMarginFreeze('entry/src/main/ets/domain/Big.ts', grown, nearLimit, 700, 20), []);
});

test('runFastGate works end-to-end on a temporary staged Git repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-fastgate-'));
  try {
    const git = args => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' });
    git(['init', '-q']);
    mkdirSync(join(dir, 'entry/src/main/ets/domain'), { recursive: true });
    writeFileSync(join(dir, 'entry/src/main/ets/domain/Ok.ts'), 'export const ok = 1;\n', 'utf8');
    git(['add', '.']);
    git(['commit', '-q', '-m', 'init']);

    writeFileSync(join(dir, 'android-secret.jks'), 'secret', 'utf8');
    git(['add', 'android-secret.jks']);
    assert.match(runFastGate(dir).join('\n'), /密钥或证书/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
