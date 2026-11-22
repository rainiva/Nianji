import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../entry/src/main/ets/pages/task/TaskManagePage.ets', import.meta.url), 'utf8');

test('task management keeps the dragged item identity independent of its position', () => {
  // ArkUI appends the position to its generated key when itemGenerator accepts index
  // and keyGenerator does not. That recreates dragged rows despite a taskId key.
  const generator = source.match(/ForEach\(this\.activeRows,\s*\(([^)]*)\)/);
  assert.ok(generator, 'must find the sortable task list');
  assert.equal(generator[1].split(',').length, 1, 'the sortable itemGenerator must not accept index');
  assert.match(source, /\},\s*\(row:\s*ManageRow\):\s*string\s*=>\s*row\.taskId\)\s*\.onMove\(/);
});

// 按下底色与今日行一致：整行外扩 10vp，不只是左侧文字块（2026-11-21 真机：已归档行底色贴着文字、只盖半行）。
test('manage rows press as a whole row widened 10vp each side', () => {
  assert.match(source, /\.width\('calc\(100% \+ 20vp\)'\)\.margin\(\{ left: -10, right: -10 \}\)\.padding\(\{ left: 10, right: 10, top: 12, bottom: 12 \}\)\s*\.onClick\(\(\): void => this\.onOpen\(\)\)\s*\.attributeModifier\(this\.lifted \? noPressFeedback : pressFeedback\)/);
});
