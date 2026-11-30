import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCommitMessage } from '../scripts/hooks/commit-docs.mjs';

const code = ['entry/src/main/ets/pages/today/TodayPage.ets'];

test('code without docs needs a 文档 line in the commit message', () => {
  assert.notEqual(checkCommitMessage(code, '精修今日页\n\n验证：通过。\n'), '');
  assert.notEqual(checkCommitMessage(['tests/a.test.mjs'], '补测试\n'), '');
  assert.notEqual(checkCommitMessage(['server/feedback/form.mjs'], '改网页\n'), '');
  assert.notEqual(checkCommitMessage(code, '精修\n# 文档：无需更新\n'), '', 'git 注释行不算');
  assert.notEqual(checkCommitMessage(code, '精修\n文档：\n'), '', '空的“文档：”不算');
});

test('a 文档 line, a docs change, docs-only or merge commits pass', () => {
  assert.equal(checkCommitMessage(code, '精修今日页\n\n文档：无需更新（只修 bug）\n'), '');
  assert.equal(checkCommitMessage([...code, 'docs/work.md'], '精修今日页\n'), '');
  assert.equal(checkCommitMessage([...code, 'README.md'], '改命令\n'), '');
  assert.equal(checkCommitMessage(['docs/product.md'], '改规划\n'), '');
  assert.equal(checkCommitMessage(code, "Merge branch 'x'\n"), '');
});
