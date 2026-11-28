import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FAQ } from '../entry/src/main/ets/presentation/Help.ts';

test('FAQ contains ten unique questions ending with ？ and non-empty answers', () => {
  assert.equal(FAQ.length, 10);
  const questions = new Set();
  for (const item of FAQ) {
    assert.equal(typeof item.question, 'string');
    assert.equal(typeof item.answer, 'string');
    assert.ok(item.question.endsWith('？'), `question must end with ？: ${item.question}`);
    assert.ok(item.answer.trim().length > 0, `answer must be non-empty: ${item.question}`);
    assert.equal(questions.has(item.question), false, `duplicate question: ${item.question}`);
    questions.add(item.question);
  }
  assert.deepEqual(FAQ[0], {
    question: '有记录的日课，为什么没有“删除”？',
    answer: '有记录的日课要先归档，归档生效后才能连同全部记录一起删除。今天已经记过的话，归档从明天起生效，要到明天才能删。从未记录过的日课，随时可以直接删。',
  });
});

test('HelpPage stays offline without database, service or network imports', () => {
  const page = readFileSync(new URL('../entry/src/main/ets/pages/settings/HelpPage.ets', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /AppServices|@kit\.NetworkKit|@ohos\.net\.|application\/|domain\//);
  // “问题反馈”用系统浏览器打开反馈网页，失败时就地提示，不再进 App 内的表单页（ADR-031）。
  assert.match(page, /onTap: \(\): void => \{ this\.openFeedback\(\); \}/);
  assert.match(page, /await openFeedbackPage\(/);
  assert.match(page, /FEEDBACK_OPEN_FAILED/);
  assert.doesNotMatch(page, /pushPathByName\('feedback'/);
  assert.match(page, /PageHeader\(\{/);
  assert.match(page, /titleId: 'help-title'/);
  assert.match(page, /help-q-\$\{index \+ 1\}/);
  assert.match(page, /help-a-\$\{index \+ 1\}/);
  assert.match(page, /buttonId: 'help-feedback'/);
});
