import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../entry/src/main/', import.meta.url);
const feedbackPage = 'pages/settings/FeedbackPage.ets';

function permissionViolations(names) {
  // Fail closed: any new permission needs review, including new network permission names.
  const allowed = new Set(['ohos.permission.INTERNET', 'ohos.permission.VIBRATE', 'ohos.permission.DETECT_GESTURE']);
  return names.filter(name => !allowed.has(name));
}

function networkViolations(files) {
  return files.filter(([name, source]) => name !== feedbackPage &&
    /@ohos\.web\.webview|@ohos\.net\.|\bWeb\s*\(/.test(source)).map(([name]) => name);
}

function sources(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return sources(path, base);
    return /\.(ets|ts)$/.test(item.name)
      ? [[relative(base, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')]] : [];
  });
}

test('INTERNET is present and no other network permission is allowed', () => {
  const module = JSON.parse(readFileSync(new URL('module.json5', root), 'utf8')).module;
  const names = module.requestPermissions.map(permission => permission.name);
  assert.equal(names.filter(name => name === 'ohos.permission.INTERNET').length, 1);
  assert.deepEqual(permissionViolations(names), []);
});

test('only FeedbackPage can reference network APIs or the Web component', () => {
  const files = sources(fileURLToPath(new URL('ets/', root)));
  assert.ok(files.some(([name]) => name === feedbackPage));
  assert.deepEqual(networkViolations(files), []);
});

test('network guard rejects added permissions and every forbidden reference outside the feedback page', () => {
  assert.deepEqual(permissionViolations(['ohos.permission.GET_NETWORK_INFO', 'ohos.permission.SET_WIFI_INFO']),
    ['ohos.permission.GET_NETWORK_INFO', 'ohos.permission.SET_WIFI_INFO']);
  for (const source of ["import webview from '@ohos.web.webview';", "import http from '@ohos.net.http';", 'Web ({ src: url })']) {
    assert.deepEqual(networkViolations([['pages/Other.ets', source]]), ['pages/Other.ets']);
    assert.deepEqual(networkViolations([[feedbackPage, source]]), []);
  }
});
