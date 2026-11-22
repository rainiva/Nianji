// 保存栏里按钮上方有说明或提示时，与按钮之间留一组间距（SPACE_M）；只有按钮时不加（2026-11-22 用户发现“以前的日子不变”紧贴保存按钮）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../entry/src/main/ets/pages/${name}.ets`, import.meta.url), 'utf8');
const saveButton = (source, id) => {
  const start = source.indexOf(`.id('${id}')`);
  assert.ok(start >= 0, id);
  return source.slice(start, source.indexOf('.onClick(', start));
};

test('the edit page save button keeps a group gap below the goal start, unit and failure notes', () => {
  const source = read('task/TaskEditPage');
  assert.match(saveButton(source, 'task-save'), /\.margin\(\{ top: this\.saveHasNotes\(\) \? SPACE_M : 0 \}\)/);
  const notes = source.slice(source.indexOf('private saveHasNotes(): boolean'), source.indexOf('footer(): void'));
  for (const part of ['showGoalStart', 'this.unitLine !== null', 'this.failure !== null']) assert.ok(notes.includes(part), part);
});

test('other save bars also leave a group gap between their notes and the button', () => {
  assert.match(saveButton(read('scripture/ScriptureEditPage'), 'scripture-save'), /\.margin\(\{ top: this\.failure !== null \? SPACE_M : 0 \}\)/);
  const create = read('task/TaskCreatePage');
  const failure = create.slice(create.indexOf('if (this.failure !== null)', create.indexOf('SAVE_BAR') - 2000), create.indexOf(".id('task-save')"));
  assert.match(failure, /\.margin\(\{ bottom: SPACE_M \}\)/);
  const feedback = read('settings/FeedbackPage');
  const version = feedback.slice(feedback.indexOf(".id('feedback-version')"), feedback.indexOf(".id('feedback-send')"));
  assert.match(version, /\.margin\(\{ bottom: SPACE_M \}\)/);
});
