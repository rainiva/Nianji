import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateDocSync,
  handleStopHook,
  validateDocSyncRules,
} from '../scripts/doc-sync-check.mjs';
import { evaluateHighLeverage } from '../scripts/high-leverage-check.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('doc-sync rules point to existing living docs and fire when contracts change without doc updates', () => {
  assert.deepEqual(validateDocSyncRules(ROOT), []);

  const schemaOnly = evaluateDocSync(['entry/src/main/ets/domain/Schema.ts']);
  assert.equal(schemaOnly.length, 1);
  assert.equal(schemaOnly[0].id, 'architecture-contract');

  const schemaWithArch = evaluateDocSync(['entry/src/main/ets/domain/Schema.ts', 'ARCHITECTURE.md']);
  assert.deepEqual(schemaWithArch, []);

  const androidManifest = evaluateDocSync(['android/app/src/main/AndroidManifest.xml']);
  assert.equal(androidManifest[0].id, 'architecture-contract');
});

test('high-leverage reminders detect untested core edits, high-risk state machines, large diffs and L7 rule edits', () => {
  const coreNoTest = evaluateHighLeverage(['entry/src/main/ets/application/SequenceService.ts'], { addedLines: 250 });
  const ids = coreNoTest.map(r => r.id);
  assert.ok(ids.includes('bug-to-property-test'));
  assert.ok(ids.includes('implicit-invariants'));
  assert.ok(ids.includes('diff-trim-3b'));

  const coreWithTest = evaluateHighLeverage([
    'entry/src/main/ets/domain/Goals.ts',
    'tests/daily-rules.test.mjs',
  ], { addedLines: 20 });
  assert.deepEqual(coreWithTest, []);

  const l7Only = evaluateHighLeverage(['AGENTS.md']);
  assert.deepEqual(l7Only.map(r => r.id), ['l7-rule-pushdown']);
});

test('Stop hook triggers once per turn and respects anti-loop guard', () => {
  const transcript = [
    JSON.stringify({ type: 'USER_INPUT', content: 'edit schema' }),
    JSON.stringify({
      type: 'MODEL_TURN',
      tool_calls: [{ name: 'edit_file', args: { Path: `${ROOT}/entry/src/main/ets/domain/Schema.ts`, Target: 'a', Replacement: 'b' } }],
    }),
  ].join('\n');

  const first = handleStopHook(
    { transcriptPath: 'fake.jsonl', continuationActive: false, terminationReason: 'NO_TOOL_CALL' },
    { repoRoot: ROOT, readTranscript: () => transcript },
  );
  assert.equal(first.decision, 'continue');
  assert.match(first.reason, /文档同步提醒/);

  const alreadyBlocked = `${transcript}\n${JSON.stringify({ type: 'SYSTEM_MESSAGE', content: 'Stop hook blocked termination: 【文档同步提醒】' })}`;
  const second = handleStopHook(
    { transcriptPath: 'fake.jsonl', continuationActive: false, terminationReason: 'NO_TOOL_CALL' },
    { repoRoot: ROOT, readTranscript: () => alreadyBlocked },
  );
  assert.deepEqual(second, {});
});
