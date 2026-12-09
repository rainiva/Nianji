import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../entry/src/main/ets/${path}`, import.meta.url), 'utf8');

// 删除按历史记录分级：有记录的日课与有自由记录的经典须按住 1 秒删除；0 记录日课、0 自由记录经典与单日记录点一下确认（2026-11-28 定稿）。
test('task and scripture deletes require holding only when history records exist', () => {
  const taskEdit = read('pages/task/TaskEditPage.ets');
  assert.match(taskEdit, /ConfirmSheetBody\(\{[\s\S]*?confirmId: 'task-edit-confirm'[\s\S]*?danger: this\.sheetKind === 'DELETE'[\s\S]*?hold: this\.sheetKind === 'DELETE' && deleteRequiresHold\(\(this\.view as TaskView\)\.recordCount\)/);
  const scriptureEdit = read('pages/scripture/ScriptureEditPage.ets');
  assert.match(scriptureEdit, /ConfirmSheetBody\(\{[\s\S]*?confirmId: 'scripture-delete-confirm'[\s\S]*?danger: true[\s\S]*?hold: this\.freeDays > 0/);
});

test('record deletes keep the one-tap confirm', () => {
  for (const page of ['pages/today/RecordSheet.ets', 'pages/today/FreeSheet.ets', 'pages/today/SequenceSheet.ets', 'pages/today/NoteSheet.ets']) {
    assert.doesNotMatch(read(page), /hold: true/, page);
  }
});

// 右上角垃圾桶与关闭 × 同尺寸，不单独缩小（2026-11-28 用户真机反馈“删除按钮太小”）。
test('record sheet trash icon matches the close icon size', () => {
  const iconSize = (source, icon) => {
    const call = source.match(new RegExp(`Icon\\(\\{[^}]*path: ${icon}[^}]*\\}\\)`));
    assert.ok(call, icon);
    return call[0].match(/iconSize: (\w+)/)?.[1] ?? 'default';
  };
  for (const page of ['pages/today/RecordSheet.ets', 'pages/today/FreeSheet.ets', 'pages/today/SequenceSheet.ets', 'pages/form/SheetHeader.ets']) {
    const source = read(page);
    assert.equal(iconSize(source, 'ICON_TRASH'), iconSize(source, 'ICON_CLOSE'), page);
  }
  assert.match(read('pages/today/NoteSheet.ets'), /SheetHeader\(\{/);
});

test('a hold button ignores plain taps unless the screen reader is on, warns on early release, and fires only when completed', () => {
  const sheet = read('pages/form/ConfirmSheet.ets');
  assert.match(sheet, /\.onClick\(\(\): void => \{ if \(screenReaderOn\(\)\) this\.onConfirm\(\); \}\)/);
  assert.match(sheet, /duration: HOLD_DELETE_MS/);
  assert.match(sheet, /animator\.onFinish = \(\): void => \{\s*this\.holdAnimator = null;\s*this\.holdProgress = 0;\s*this\.onConfirm\(\);/);
  // 提前松手：先摘掉 onFinish 再取消，并显示轻提示，取消不会顺带删除。
  assert.match(sheet, /animator\.onFinish = \(\): void => \{\};\s*animator\.cancel\(\);/);
  assert.match(sheet, /this\.holdHint = '需按住不松约 1 秒'/);
  assert.match(sheet, /TouchType\.Up \|\| event\.type === TouchType\.Cancel\) this\.stopHold\(\)/);
});
