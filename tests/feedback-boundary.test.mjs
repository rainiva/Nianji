import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedbackUrl, privacyPolicyUrl } from '../entry/src/main/ets/presentation/FeedbackLink.ts';

// App 本身不联网（ADR-031，2026-11-28 用户决定）：不申请联网权限、不引用任何网络接口或内嵌网页；
// 仅“问题反馈”与“关于与隐私 → 隐私政策”经系统浏览器打开登记的网页，不附带设备标识。
const root = new URL('../entry/src/main/', import.meta.url);
const LINK = 'presentation/FeedbackLink.ts';
const OPENER = 'infrastructure/FeedbackLink.ets';
const CLIPBOARD = 'infrastructure/Clipboard.ets';
const ABOUT = 'pages/settings/AboutPage.ets';
const PRIVACY_FALLBACK = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?lang=zh&agreementId=2099202333559757568';
const NETWORK = /@kit\.NetworkKit|@ohos\.net\.|@kit\.RemoteCommunicationKit|@hms\.collaboration\.rcp|@ohos\.request\b|@kit\.ArkWeb|@ohos\.web\.webview|\bWeb\s*\(/;
const PASTEBOARD = /\bpasteboard\b|getSystemPasteboard/;

function permissionViolations(names) {
  // Fail closed: any new permission needs review, including every network permission.
  // KEEP_BACKGROUND_RUNNING：桌面卡片上一点即记目标，卡片 call 事件在后台拉起 EntryAbility 写入，平台要求声明（ADR-032，2026-11-22 用户选定）；不涉及联网。
  const allowed = new Set(['ohos.permission.VIBRATE', 'ohos.permission.KEEP_BACKGROUND_RUNNING']);
  return names.filter(name => !allowed.has(name));
}

/** 任何文件都不能碰网络接口或内嵌网页；网址字面量只在 LINK 里，打开链接只在 OPENER 里，剪贴板只在 CLIPBOARD 里。 */
function networkViolations(files) {
  return files.flatMap(([name, source]) => {
    const problems = [];
    if (NETWORK.test(source)) problems.push(`${name}: network API`);
    if (name !== LINK && /\b(?:https?|wss?|ftp):\/\//i.test(source)) problems.push(`${name}: URL literal`);
    if (name !== OPENER && /\bopenLink\s*\(/.test(source)) problems.push(`${name}: openLink`);
    if (name !== CLIPBOARD && PASTEBOARD.test(source)) problems.push(`${name}: pasteboard`);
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

test('the app declares no network permission', () => {
  const module = JSON.parse(readFileSync(new URL('module.json5', root), 'utf8')).module;
  const names = module.requestPermissions.map(permission => permission.name);
  assert.equal(names.includes('ohos.permission.INTERNET'), false);
  assert.deepEqual(permissionViolations(names), []);
});

test('no app code touches the network; only registered feedback and hosted privacy URLs exist', () => {
  const files = sources(fileURLToPath(new URL('ets/', root)));
  assert.deepEqual(networkViolations(files), []);
  const link = files.find(([name]) => name === LINK);
  assert.ok(link, 'FeedbackLink exists');
  assert.deepEqual(link[1].match(/https?:\/\/[^'"`\s]+/g), ['https://feedback.ibooks.cc/', PRIVACY_FALLBACK]);
  const opener = files.find(([name]) => name === OPENER)[1];
  assert.match(opener, /context\.openLink\(feedbackUrl\(version\)\)/);
  assert.match(opener, /context\.openLink\(privacyPolicyUrl\(managedUrl\)\)/);
});

test('the feedback address carries only the version number', () => {
  assert.equal(feedbackUrl('1.2.0'), 'https://feedback.ibooks.cc/?v=1.2.0');
  assert.equal(feedbackUrl(''), 'https://feedback.ibooks.cc/');
  assert.equal(feedbackUrl('1.2 &x=1'), 'https://feedback.ibooks.cc/?v=1.2%20%26x%3D1');
  assert.deepEqual([...new URL(feedbackUrl('1.2.0')).searchParams.keys()], ['v']);
});

test('privacy policy address prefers managed https URL and falls back to registered hosted URL', () => {
  const managed = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?lang=zh&agreementId=999';
  assert.equal(privacyPolicyUrl(managed), managed);
  assert.equal(privacyPolicyUrl(`  ${managed}  `), managed);
  assert.equal(privacyPolicyUrl(null), PRIVACY_FALLBACK);
  assert.equal(privacyPolicyUrl(''), PRIVACY_FALLBACK);
  assert.equal(privacyPolicyUrl('http://insecure.example/policy'), PRIVACY_FALLBACK);
  assert.equal(privacyPolicyUrl('javascript:alert(1)'), PRIVACY_FALLBACK);
});

test('about page places privacy policy link above font license inside the action card', () => {
  const about = readFileSync(new URL(`ets/${ABOUT}`, root), 'utf8');
  const privacyAt = about.indexOf("rowId: 'about-privacy'");
  const licenseAt = about.indexOf("rowId: 'about-license'");
  assert.ok(privacyAt > 0, 'about-privacy row exists');
  assert.ok(licenseAt > privacyAt, 'about-privacy appears above about-license');
  assert.match(about, /openPrivacyPolicyPage\(/);
  assert.doesNotMatch(about, /不收集个人信息。/);
});

test('network guard rejects permissions, network use, web views, URLs and links elsewhere', () => {
  assert.deepEqual(permissionViolations(['ohos.permission.INTERNET', 'ohos.permission.GET_NETWORK_INFO']),
    ['ohos.permission.INTERNET', 'ohos.permission.GET_NETWORK_INFO']);
  for (const source of ["import { http } from '@kit.NetworkKit';", "import http from '@ohos.net.http';",
    "import { rcp } from '@kit.RemoteCommunicationKit';", "import request from '@ohos.request';",
    "import { webview } from '@kit.ArkWeb';", 'Web({ src: url })']) {
    assert.deepEqual(networkViolations([[LINK, source]]), [`${LINK}: network API`], source);
  }
  assert.deepEqual(networkViolations([['presentation/X.ts', "const u = 'https://a.cn';"]]), ['presentation/X.ts: URL literal']);
  assert.deepEqual(networkViolations([['pages/X.ets', 'context.openLink(url);']]), ['pages/X.ets: openLink']);
  assert.deepEqual(networkViolations([['pages/X.ets', 'pasteboard.getSystemPasteboard();']]), ['pages/X.ets: pasteboard']);
  assert.deepEqual(networkViolations([[CLIPBOARD, 'pasteboard.getSystemPasteboard();']]), []);
});
