import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractKotlinCommentsAndMasks } from './helpers/kotlin-lexer.mjs';
import { checkAndroidAssetSync } from '../scripts/sync-android-assets.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID_ROOT = join(ROOT, 'android');

const ALLOWED_MANIFEST_PERMISSIONS = new Set([
  'android.permission.VIBRATE',
]);

const ALLOWED_FEEDBACK_URL_FILES = new Set([
  'android/core-presentation/src/main/kotlin/com/app/nianji/presentation/FeedbackLink.kt',
  'android/app/src/main/kotlin/com/app/nianji/infrastructure/AndroidExternalLink.kt',
]);

const FORBIDDEN_DEPS_RE = /\b(?:okhttp\d*|retrofit\d*|io\.ktor|ktor-client|volley|androidx\.webkit|com\.google\.android\.gms|firebase|crashlytics|sentry|umeng|bugly|jpush|getui|hms|push-sdk|admob|sensorsdata|growingio|coil|glide|androidx\.room)\b/i;

const FORBIDDEN_NET_API_RE = /(?:\b(?:java\.net|javax\.net|android\.webkit)\.[A-Za-z0-9_.*]+|\b(?:HttpURLConnection|HttpsURLConnection|OkHttpClient|WebView|URLConnection|InetAddress|ConnectivityManager|DownloadManager|DatagramSocket|ServerSocket|SocketChannel|Socket|URL)\s*(?:\(|::|\.)|\bimport\s+(?:java\.net|javax\.net|android\.webkit)\.)/;

const FORBIDDEN_PURE_ANDROID_RE = /\bandroid(?:x)?\.[a-z][A-Za-z0-9_.]*/;
const FORBIDDEN_PURE_CLOCK_RE = /\b(?:System\.currentTimeMillis|System\.nanoTime|Clock\.system(?:UTC|DefaultZone)?|Calendar\.getInstance|LocalDate\.now|LocalDateTime\.now|Instant\.now|ZonedDateTime\.now|OffsetDateTime\.now|java\.util\.Date)\s*\(/;

const URL_LITERAL_RE = /(?:https?|wss?|ftp):\/\/[^\s"'<>)]+/gi;
const ALLOWED_FEEDBACK_URL_RE = /^https:\/\/feedback\.ibooks\.cc(?:\/(?:\?v=[A-Za-z0-9._-]+)?|\?v=[A-Za-z0-9._-]+)?$/i;

function normPath(p) {
  return String(p).replaceAll('\\', '/');
}

function walkAndroidFiles(dir, pattern, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'build' || entry.name === '.gradle' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkAndroidFiles(full, pattern, out);
    else if (pattern.test(entry.name)) out.push(full);
  }
  return out;
}

export function checkAndroidManifest(manifestXml, rel = 'AndroidManifest.xml') {
  const errors = [];
  const stripped = String(manifestXml).replace(/<!--[\s\S]*?-->/g, '');

  for (const match of stripped.matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*\bandroid:name\s*=\s*"([^"]+)"/g)) {
    const perm = match[1];
    if (!ALLOWED_MANIFEST_PERMISSIONS.has(perm)) {
      errors.push(`${rel}: unauthorized permission "${perm}" violates strict offline allowlist`);
    }
  }

  const appTagMatch = /<application\b([^>]*)>/.exec(stripped);
  if (!appTagMatch) {
    errors.push(`${rel}: missing <application> element`);
  } else if (!/\bandroid:allowBackup\s*=\s*"false"/.test(appTagMatch[1])) {
    errors.push(`${rel}: <application> must explicitly declare android:allowBackup="false"`);
  }
  return errors;
}

export function checkAndroidDependencyFile(rel, text) {
  const errors = [];
  const { commentFree } = extractKotlinCommentsAndMasks(text);
  const m = FORBIDDEN_DEPS_RE.exec(commentFree);
  if (m) {
    errors.push(`${rel}: forbidden network/tracking/WebView/Room dependency "${m[0]}"`);
  }
  if (rel.endsWith('.gradle.kts')) {
    const lines = commentFree.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (/\bsqlite[.-]jdbc\b/i.test(lines[i]) && !/\btest(?:Implementation|RuntimeOnly|CompileOnly)\s*\(/.test(lines[i])) {
        errors.push(`${rel}:${i + 1}: sqlite-jdbc is JVM test-only and must use testImplementation(...)`);
      }
    }
  }
  return errors;
}

export function checkAndroidSource(rel, source) {
  const errors = [];
  const { codeMask, commentFree } = extractKotlinCommentsAndMasks(source);

  const netMatch = FORBIDDEN_NET_API_RE.exec(codeMask);
  if (netMatch) {
    errors.push(`${rel}: forbidden network/WebView API "${netMatch[0].trim()}" in offline app`);
  }

  for (const match of commentFree.matchAll(URL_LITERAL_RE)) {
    const url = match[0];
    if (ALLOWED_FEEDBACK_URL_FILES.has(rel) && ALLOWED_FEEDBACK_URL_RE.test(url)) continue;
    errors.push(`${rel}: unauthorized URL literal "${url}" (only ${[...ALLOWED_FEEDBACK_URL_FILES].join(' / ')} may emit feedback.ibooks.cc)`);
  }

  const isPureCore = /^android\/core-(?:domain|application|presentation)\/src\/(?!test\/|androidTest\/)/.test(rel);
  if (isPureCore) {
    const androidRef = FORBIDDEN_PURE_ANDROID_RE.exec(codeMask);
    if (androidRef) {
      errors.push(`${rel}: pure JVM core module must not reference "${androidRef[0]}"`);
    }
    const clockRef = FORBIDDEN_PURE_CLOCK_RE.exec(codeMask);
    if (clockRef) {
      errors.push(`${rel}: pure JVM core module must receive injected clock instead of "${clockRef[0].trim()}"`);
    }
  }
  return errors;
}

export function checkAndroidModuleLayering(repoRoot = ROOT) {
  const errors = [];
  const androidPluginRules = [
    /com\.android\./,
    /androidx\./,
    /libs\.plugins\.android\b/,
    /libs\.plugins\.kotlin\.android\b/,
    /libs\.plugins\.kotlin\.compose\b/,
    /libs\.kotlinx\.coroutines\.android\b/,
  ];
  const checks = [
    ['android/core-domain/build.gradle.kts', [/project\(\s*":core-application"\s*\)/, /project\(\s*":core-presentation"\s*\)/, /project\(\s*":app"\s*\)/, ...androidPluginRules]],
    ['android/core-application/build.gradle.kts', [/project\(\s*":core-presentation"\s*\)/, /project\(\s*":app"\s*\)/, ...androidPluginRules]],
    ['android/core-presentation/build.gradle.kts', [/project\(\s*":app"\s*\)/, ...androidPluginRules]],
  ];
  for (const [rel, forbidden] of checks) {
    const abs = join(repoRoot, rel);
    if (!existsSync(abs)) {
      errors.push(`${rel}: required Android core module build file is missing`);
      continue;
    }
    const { commentFree } = extractKotlinCommentsAndMasks(readFileSync(abs, 'utf8'));
    for (const re of forbidden) {
      if (re.test(commentFree)) errors.push(`${rel}: layering violation matching ${re}`);
    }
  }
  return errors;
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('Android manifests, dependencies, Kotlin/Java sources, module layering and synced shared assets satisfy offline purity invariants', () => {
    assert.ok(existsSync(ANDROID_ROOT), 'android/ directory must exist');
    const errors = [];

    const manifests = walkAndroidFiles(ANDROID_ROOT, /^AndroidManifest\.xml$/)
      .filter(f => !/[\\/](?:test|androidTest)[\\/]/.test(f));
    assert.ok(manifests.length >= 1, 'at least one production AndroidManifest.xml must exist');
    for (const manifestPath of manifests) {
      const rel = `android/${normPath(relative(ANDROID_ROOT, manifestPath))}`;
      errors.push(...checkAndroidManifest(readFileSync(manifestPath, 'utf8'), rel));
    }

    for (const file of walkAndroidFiles(ANDROID_ROOT, /\.(?:kts|toml)$/)) {
      const rel = `android/${normPath(relative(ANDROID_ROOT, file))}`;
      errors.push(...checkAndroidDependencyFile(rel, readFileSync(file, 'utf8')));
    }

    for (const file of walkAndroidFiles(ANDROID_ROOT, /\.(?:kt|java)$/)) {
      const rel = `android/${normPath(relative(ANDROID_ROOT, file))}`;
      if (/^android\/[^/]+\/src\/(?:test|androidTest)\//.test(rel)) continue;
      errors.push(...checkAndroidSource(rel, readFileSync(file, 'utf8')));
    }

    errors.push(...checkAndroidModuleLayering(ROOT));
    errors.push(...checkAndroidAssetSync(ROOT));
    assert.deepEqual(errors, []);
  });

  test('Android offline and layering guards catch bypass attempts without false positives on comments (negative & positive tests)', () => {
    // Manifest allowlist + XML comment stripping
    const badManifest = [
      '<manifest>',
      '  <uses-permission android:name="android.permission.CAMERA"/>',
      '  <!-- <application android:allowBackup="false"/> -->',
      '  <application android:label="x"/>',
      '</manifest>',
    ].join('\n');
    const manErrs = checkAndroidManifest(badManifest).join('\n');
    assert.match(manErrs, /unauthorized permission "android\.permission\.CAMERA"/);
    assert.match(manErrs, /android:allowBackup="false"/);

    const commentOnlyManifest = [
      '<manifest>',
      '  <!-- Never declare android.permission.INTERNET -->',
      '  <uses-permission android:name="android.permission.VIBRATE"/>',
      '  <application android:allowBackup="false"/>',
      '</manifest>',
    ].join('\n');
    assert.deepEqual(checkAndroidManifest(commentOnlyManifest), []);

    // Dependency checks catch okhttp3, retrofit2, Room, GMS and non-test sqlite-jdbc
    assert.match(checkAndroidDependencyFile('android/app/build.gradle.kts', 'implementation("com.squareup.okhttp3:okhttp:4.12.0")').join('\n'), /okhttp3/i);
    assert.match(checkAndroidDependencyFile('android/app/build.gradle.kts', 'implementation("com.squareup.retrofit2:retrofit:2.11.0")').join('\n'), /retrofit2/i);
    assert.match(checkAndroidDependencyFile('android/app/build.gradle.kts', 'implementation(libs.sqlite.jdbc)').join('\n'), /testImplementation/);
    assert.deepEqual(checkAndroidDependencyFile('android/core-application/build.gradle.kts', 'testImplementation(libs.sqlite.jdbc)\n'), []);

    // Source checks catch URL(), wss://, qualified android.*, LocalDate.now(), and scattered feedback URLs
    const badKt = [
      'val a = java.net.URL("https://feedback.ibooks.cc/").readText()',
      'val ws = "wss://evil.example.com/ws"',
      'val sdk = android.os.Build.VERSION.SDK_INT',
      'val today = LocalDate.now()',
    ].join('\n');
    const ktErrs = checkAndroidSource('android/core-domain/src/main/kotlin/Bad.kt', badKt).join('\n');
    assert.match(ktErrs, /forbidden network\/WebView API "java\.net\.URL"/);
    assert.match(ktErrs, /unauthorized URL literal "wss:\/\/evil\.example\.com\/ws"/);
    assert.match(ktErrs, /must not reference "android\.os\.Build\.VERSION\.SDK_INT"/);
    assert.match(ktErrs, /LocalDate\.now/);

    // Comments mentioning WebView / URLs / clocks must not false-positive; designated link owner may emit feedback URL
    const commentClean = '// Never call WebView, LocalDate.now(), or https://example.com\nval ok = 1\n';
    assert.deepEqual(checkAndroidSource('android/core-domain/src/main/kotlin/Clean.kt', commentClean), []);
    assert.deepEqual(
      checkAndroidSource('android/app/src/main/kotlin/com/app/nianji/infrastructure/AndroidExternalLink.kt', 'val u = "https://feedback.ibooks.cc/?v=1.1.0"\n'),
      [],
    );
    assert.match(
      checkAndroidSource('android/app/src/main/kotlin/com/app/nianji/infrastructure/AndroidExternalLink.kt', 'val u = "https://feedback.ibooks.cc/?uid=leak"\n').join('\n'),
      /unauthorized URL literal/,
    );
    assert.match(
      checkAndroidSource('android/app/src/main/kotlin/com/app/nianji/MainActivity.kt', 'val u = "https://feedback.ibooks.cc/?v=1.1.0"\n').join('\n'),
      /unauthorized URL literal/,
    );
  });
}
