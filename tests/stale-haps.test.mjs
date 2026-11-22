import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { SIGNED, staleTargets } from '../scripts/stale-haps.mjs';

function file(root, path, seconds) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, 'x');
  utimesSync(full, seconds, seconds);
}

function setTreeTime(path, seconds) {
  utimesSync(path, seconds, seconds);
}

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'stale-haps-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  file(root, 'entry/src/main/ets/pages/Page.ets', 100);
  file(root, 'entry/src/main/ets/pages/Extra.ets', 100);
  file(root, 'entry/src/ohosTest/ets/test/Ui.test.ets', 100);
  for (const dir of [
    'entry/src/main/ets/pages', 'entry/src/main/ets', 'entry/src/main',
    'entry/src/ohosTest/ets/test', 'entry/src/ohosTest/ets', 'entry/src/ohosTest',
  ]) setTreeTime(join(root, dir), 100);
  file(root, SIGNED.default, 200);
  file(root, SIGNED.ohosTest, 200);
  return root;
}

test('signed packages newer than every source are not re-signed', (t) => {
  assert.deepEqual(staleTargets(project(t)), []);
});

test('a main source edit re-signs both packages; a test edit only the test package', (t) => {
  const root = project(t);
  file(root, 'entry/src/ohosTest/ets/test/Ui.test.ets', 300);
  assert.deepEqual(staleTargets(root), ['ohosTest']);
  file(root, 'entry/src/main/ets/pages/Page.ets', 300);
  assert.deepEqual(staleTargets(root), ['default', 'ohosTest']);
});

test('a missing signed package counts as stale', (t) => {
  const root = project(t);
  rmSync(join(root, SIGNED.ohosTest));
  assert.deepEqual(staleTargets(root), ['ohosTest']);
});

test('deleting a source file marks affected signed packages stale', (t) => {
  const root = project(t);
  rmSync(join(root, 'entry/src/main/ets/pages/Extra.ets'));
  assert.deepEqual(staleTargets(root), ['default', 'ohosTest']);
});

test('the device runner signs stale packages before installing', () => {
  const source = readFileSync('scripts/device-test.ps1', 'utf8');
  const check = source.indexOf("'stale-haps.mjs'");
  assert.ok(check > 0, 'device-test.ps1 runs stale-haps.mjs');
  assert.ok(check < source.indexOf('install -r $main'), 'stale check runs before install');
  assert.match(source, /-Task "\$hapTarget@SignHap" -Target \$hapTarget -NoIncremental/);
  assert.match(source, /if \(\$LASTEXITCODE -ne 0\) \{ throw "Signing \$hapTarget failed" \}/);
});
