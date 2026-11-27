import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../entry/src/main/ets/${path}`, import.meta.url), 'utf8');

// 删除只有两档：删日课、删经典须按住；删记录仍点一下确认（2026-11-22 用户选定）。
test('task and scripture deletes require holding the confirm button', () => {
  const taskEdit = read('pages/task/TaskEditPage.ets');
  assert.match(taskEdit, /if \(this\.action === 'DELETE'\)[\s\S]*?confirmId: 'task-edit-confirm', danger: true, hold: true/);
  assert.match(read('pages/scripture/ScriptureEditPage.ets'), /confirmId: 'scripture-delete-confirm', danger: true, hold: true/);
});

test('record deletes keep the one-tap confirm', () => {
  for (const page of ['pages/today/RecordSheet.ets', 'pages/today/FreeSheet.ets', 'pages/today/SequenceSheet.ets']) {
    assert.doesNotMatch(read(page), /hold: true/, page);
  }
});

test('a hold button ignores plain taps unless the screen reader is on, and fires only when the hold completes', () => {
  const parts = read('pages/form/FormParts.ets');
  assert.match(parts, /\.onClick\(\(\): void => \{ if \(screenReaderOn\(\)\) this\.onConfirm\(\); \}\)/);
  assert.match(parts, /duration: HOLD_DELETE_MS/);
  assert.match(parts, /animator\.onFinish = \(\): void => \{\s*this\.holdAnimator = null;\s*this\.holdProgress = 0;\s*this\.onConfirm\(\);/);
  // 提前松手：先摘掉 onFinish 再取消，取消不会顺带删除。
  assert.match(parts, /animator\.onFinish = \(\): void => \{\};\s*animator\.cancel\(\);/);
  assert.match(parts, /TouchType\.Up \|\| event\.type === TouchType\.Cancel\) this\.stopHold\(\)/);
});
