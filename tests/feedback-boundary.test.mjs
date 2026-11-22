import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../entry/src/main/', import.meta.url);
const sender = 'infrastructure/FeedbackSender.ets';
const NETWORK = /@kit\.NetworkKit|@ohos\.net\.|@kit\.RemoteCommunicationKit|@hms\.collaboration\.rcp|@kit\.ArkWeb|@ohos\.web\.webview|\bWeb\s*\(/;
const WEB_VIEW = /@kit\.ArkWeb|@ohos\.web\.webview|\bWeb\s*\(/;

function permissionViolations(names) {
  // Fail closed: any new permission needs review, including new network permission names.
  // KEEP_BACKGROUND_RUNNING：桌面中卡上点两下记目标，卡片 call 事件在后台拉起 EntryAbility 写入，平台要求声明（ADR-032，2026-11-22 用户选定）；不涉及联网。
  const allowed = new Set(['ohos.permission.INTERNET', 'ohos.permission.VIBRATE', 'ohos.permission.DETECT_GESTURE',
    'ohos.permission.KEEP_BACKGROUND_RUNNING']);
  return names.filter(name => !allowed.has(name));
}

/** 只有发送器能碰网络接口；任何文件都不能内嵌网页；网址字面量只出现在发送器里。 */
function networkViolations(files) {
  return files.flatMap(([name, source]) => {
    const problems = [];
    if (name !== sender && NETWORK.test(source)) problems.push(`${name}: network API`);
    if (WEB_VIEW.test(source)) problems.push(`${name}: Web component`);
    if (name !== sender && /\bhttps?:\/\//i.test(source)) problems.push(`${name}: URL literal`);
    return problems;
  });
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

test('only FeedbackSender touches the network, and it posts to one HTTPS address', () => {
  const files = sources(fileURLToPath(new URL('ets/', root)));
  const own = files.find(([name]) => name === sender);
  assert.ok(own, 'FeedbackSender exists');
  assert.deepEqual(networkViolations(files), []);
  const urls = own[1].match(/https?:\/\/[^'"`\s]+/g) ?? [];
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/[a-z0-9.-]+\/v1\/feedback$/);
  assert.equal(/RequestMethod\.(?!POST\b)\w+|\.get\(/.test(own[1]), false);
});

test('network guard rejects permissions, network use, web views and URLs elsewhere', () => {
  assert.deepEqual(permissionViolations(['ohos.permission.GET_NETWORK_INFO']), ['ohos.permission.GET_NETWORK_INFO']);
  for (const source of ["import { http } from '@kit.NetworkKit';", "import http from '@ohos.net.http';",
    "import { rcp } from '@kit.RemoteCommunicationKit';"]) {
    assert.deepEqual(networkViolations([['pages/Other.ets', source]]), ['pages/Other.ets: network API']);
    assert.deepEqual(networkViolations([[sender, source]]), []);
  }
  assert.deepEqual(networkViolations([[sender, 'Web ({ src: url })']]), [`${sender}: Web component`]);
  assert.deepEqual(networkViolations([['presentation/X.ts', "const u = 'https://a.cn';"]]), ['presentation/X.ts: URL literal']);
});

// 不联网的应答只给设备界面测试用：应用代码里没有任何地方打开它，正式使用时反馈一定真的发出。
test('only device tests make the sender answer locally', () => {
  const files = sources(fileURLToPath(new URL('ets/', root)));
  const callers = files.filter(([name, source]) => name !== sender && /answerFeedbackLocally/.test(source)).map(([name]) => name);
  assert.deepEqual(callers, []);
  const own = files.find(([name]) => name === sender)[1];
  assert.match(own, /if \(localStatus !== null\) return localStatus;\n  const request = http\.createHttp\(\);/);
});
