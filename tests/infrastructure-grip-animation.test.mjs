import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';
import { GripSideRule } from '../entry/src/main/ets/presentation/GripSide.ts';

const require = createRequire(import.meta.url);
const ts = require(join(process.env.DEVECO_HOME ?? 'D:/Apps/DevEco Studio',
  'sdk/default/openharmony/ets/build-tools/ets-loader/node_modules/typescript'));
// Execute the adapter itself with platform boundaries replaced; never infer behavior from source text matches.
const source = readFileSync(new URL('../entry/src/main/ets/infrastructure/GripSideAdapter.ets', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
} }).outputText;

for (const reduced of [false, true]) {
  test(`grip changes use ${reduced ? 'zero' : '200ms'} duration when reduced motion is ${reduced}`, async () => {
    let now = 0;
    let callback;
    const durations = [];
    const exports = {};
    const dependencies = {
      '@kit.MultimodalAwarenessKit': { motion: { on: (_event, handler) => { callback = handler; } } },
      '@kit.PerformanceAnalysisKit': { hilog: { error: () => {} } },
      '../presentation/GripSide': { GripSideRule },
      './AppServices': { appServices: async () => ({ settings: {
        getSettings: async () => ({ oneHandMode: 'FOLLOW_GRIP' }),
      } }) },
      './Feedback': { motionReduced: () => reduced },
    };
    vm.runInNewContext(compiled, {
      exports, require: name => {
        assert.ok(name in dependencies, `Unexpected dependency ${name}`);
        return dependencies[name];
      },
      ObservedV2: type => type, Trace: () => {}, Date: { now: () => now },
      setTimeout: () => 1, clearTimeout: () => {},
      animateTo: (options, change) => { durations.push(options.duration); change(); },
    });
    const adapter = exports.gripSideAdapter;
    adapter.foreground = true;
    await adapter.sync();
    callback(1);
    const token = adapter.hold();
    now = 1000;
    adapter.release(token);
    assert.equal(adapter.side, 'LEFT');
    assert.deepEqual(durations, [reduced ? 0 : 200]);
  });
}
