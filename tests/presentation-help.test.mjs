import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FAQ } from '../entry/src/main/ets/presentation/Help.ts';

test('FAQ contains fourteen unique questions ending with ？ and up-to-date answers', () => {
  assert.equal(FAQ.length, 14);
  const questions = new Set();
  for (const item of FAQ) {
    assert.equal(typeof item.question, 'string');
    assert.equal(typeof item.answer, 'string');
    assert.ok(item.question.endsWith('？'), `question must end with ？: ${item.question}`);
    assert.ok(item.answer.trim().length > 0, `answer must be non-empty: ${item.question}`);
    assert.equal(questions.has(item.question), false, `duplicate question: ${item.question}`);
    questions.add(item.question);
  }
  const byQuestion = new Map(FAQ.map(item => [item.question, item.answer]));
  // 删除记录已统一改至面板右上角删除图标，不再引导用户靠清空数字删除。
  assert.match(byQuestion.get('为什么填 0 保存不了？') ?? '', /右上角的删除图标/);
  assert.doesNotMatch(byQuestion.get('为什么填 0 保存不了？') ?? '', /把数字清空/);
  assert.match(byQuestion.get('为什么没有内置经典？') ?? '', /整段粘贴/);
  assert.match(byQuestion.get('莲花会变小或枯萎吗？') ?? '', /不会让莲花变小/);
  assert.match(byQuestion.get('换手机或卸载，记录会丢吗？') ?? '', /导出备份/);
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
