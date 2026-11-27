import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';
import { APP_MAX_FONT_SCALE, FONT_SCALE_MULTIPLIERS } from '../entry/src/main/ets/domain/FontPreferences.ts';

const require = createRequire(import.meta.url);
const ts = require(join(process.env.DEVECO_HOME ?? 'D:/Apps/DevEco Studio',
  'sdk/default/openharmony/ets/build-tools/ets-loader/node_modules/typescript'));

function harness(system = 1.3) {
  const file = new URL('../entry/src/main/ets/infrastructure/FontScaleAdapter.ets', import.meta.url);
  assert.ok(existsSync(file), 'font scale adapter exists');
  const compiled = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  } }).outputText;
  const signal = { fontScale: 1 };
  const dependencies = { '../domain/FontPreferences': { APP_MAX_FONT_SCALE, FONT_SCALE_MULTIPLIERS },
    './TextScaleSignal': { textScaleSignal: signal } };
  const api = {};
  vm.runInNewContext(compiled, { exports: api, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  } });
  const calls = [];
  const app = { setFontSizeScale: value => calls.push(value) };
  const context = { config: { fontSizeScale: system }, getApplicationContext: () => app };
  api.captureSystemFontScale(context);
  return { api, signal, context, calls, app };
}

test('SYSTEM leaves platform following untouched until a fixed scale was applied', () => {
  const h = harness();
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.deepEqual(h.calls, []);
  h.api.updateFontScale(1.6);
  assert.equal(h.signal.fontScale, 1.6);
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.equal(h.signal.fontScale, 1.6);
});

test('following the system is paused only after a fixed scale was applied in this process', () => {
  const h = harness();
  assert.equal(h.api.systemFollowPaused(), false);
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.equal(h.api.systemFollowPaused(), false);
  h.api.applyFontScale(h.context, 'LARGE');
  assert.equal(h.api.systemFollowPaused(), false);
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.equal(h.api.systemFollowPaused(), true);
});

test('fixed scales replace system scale; SYSTEM restores the original capture', () => {
  const h = harness();
  for (const [choice, multiplier] of Object.entries(FONT_SCALE_MULTIPLIERS)) {
    h.api.applyFontScale(h.context, choice);
    assert.equal(h.calls.at(-1), multiplier);
    assert.equal(h.signal.fontScale, multiplier);
    h.api.updateFontScale(1.9); // A late configuration callback must not override a fixed preference.
    assert.equal(h.signal.fontScale, multiplier);
  }
  h.context.config.fontSizeScale = 2;
  h.api.captureSystemFontScale(h.context); // Ability recreation must not capture the app override.
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.equal(h.calls.at(-1), 1.3);
  assert.equal(h.signal.fontScale, 1.3);
  // 切回系统档后，前一次固定档迟到的异步 onConfigurationUpdated 回声不得把图标和排版信号篡改回大倍率。
  h.api.updateFontScale(FONT_SCALE_MULTIPLIERS.MAXIMUM);
  assert.equal(h.signal.fontScale, 1.3);
});

test('effective signal respects the app maximum and failed platform calls leave it unchanged', () => {
  const h = harness(3);
  assert.equal(h.signal.fontScale, APP_MAX_FONT_SCALE);
  h.app.setFontSizeScale = () => { throw new Error('platform failed'); };
  assert.throws(() => h.api.applyFontScale(h.context, 'LARGE'), /platform failed/);
  assert.equal(h.signal.fontScale, APP_MAX_FONT_SCALE);
  h.api.applyFontScale(h.context, 'SYSTEM');
  assert.deepEqual(h.calls, []);
});
