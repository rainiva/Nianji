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

// 日课管理采用与今日页同源的独立润玉轻卡，拖起时不叠加按压底色，静止态整卡按压反馈。
test('manage rows use standalone jade cards with whole-card press and surface lift modifiers', () => {
  assert.match(source, /borderRadius\(RADIUS_CARD\)[\s\S]*?card_border[\s\S]*?\.onClick\(\(\): void => this\.onOpen\(\)\)\s*\.attributeModifier\(this\.lifted \? noPressFeedback : cardRestFeedback\)/);
  assert.match(source, /\.attributeModifier\(this\.draggingId === row\.taskId \? LIFTED_SURFACE_CARD : RESTING_SURFACE_CARD\)/);
});
