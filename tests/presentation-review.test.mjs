import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canStepNextMonth, canStepNextYear, customPresetRange, formatReportText, matchingCustomPreset,
  milestoneSummaryText, periodHeading, periodRange, rangeTaskRowText, reportDatePrefix,
  shiftReviewMonth, shiftReviewYear
} from '../entry/src/main/ets/presentation/ReviewView.ts';

test('periodRange truncates current month/year to today and returns full historical spans', () => {
  assert.deepEqual(periodRange('MONTH', 2026, 5, '2026-05-12'), { from: '2026-05-01', to: '2026-05-12' });
  assert.deepEqual(periodRange('MONTH', 2026, 4, '2026-05-12'), { from: '2026-04-01', to: '2026-04-30' });
  assert.deepEqual(periodRange('MONTH', 2024, 2, '2026-05-12'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(periodRange('YEAR', 2026, 5, '2026-05-12'), { from: '2026-01-01', to: '2026-05-12' });
  assert.deepEqual(periodRange('YEAR', 2025, 1, '2026-05-12'), { from: '2025-01-01', to: '2025-12-31' });
  // Future clamped back to current month/year
  assert.deepEqual(periodRange('MONTH', 2026, 8, '2026-05-12'), { from: '2026-05-01', to: '2026-05-12' });
  assert.deepEqual(periodRange('YEAR', 2028, 1, '2026-05-12'), { from: '2026-01-01', to: '2026-05-12' });
});

test('shiftReviewMonth and shiftReviewYear cross year boundaries and never step into the future', () => {
  const today = '2026-05-12';
  assert.equal(canStepNextMonth(2026, 5, today), false);
  assert.equal(canStepNextMonth(2026, 4, today), true);
  assert.deepEqual(shiftReviewMonth(2026, 1, -1, today), { year: 2025, month: 12 });
  assert.deepEqual(shiftReviewMonth(2025, 12, 1, today), { year: 2026, month: 1 });
  assert.deepEqual(shiftReviewMonth(2026, 5, 1, today), { year: 2026, month: 5 });

  assert.equal(canStepNextYear(2026, today), false);
  assert.equal(canStepNextYear(2025, today), true);
  assert.equal(shiftReviewYear(2026, -1, today), 2025);
  assert.equal(shiftReviewYear(2026, 1, today), 2026);
  assert.equal(periodHeading('MONTH', 2026, 5), '2026年5月');
  assert.equal(periodHeading('YEAR', 2026, 5), '2026年');
});

test('customPresetRange computes inclusive 7/21/49/100 day ranges and matches back', () => {
  const today = '2026-05-12';
  assert.deepEqual(customPresetRange('7D', today), { from: '2026-05-06', to: '2026-05-12' });
  assert.deepEqual(customPresetRange('21D', today), { from: '2026-04-22', to: '2026-05-12' });
  assert.deepEqual(customPresetRange('49D', today), { from: '2026-03-25', to: '2026-05-12' });
  assert.deepEqual(customPresetRange('100D', today), { from: '2026-02-02', to: '2026-05-12' });
  assert.equal(matchingCustomPreset('2026-05-06', today, today), '7D');
  assert.equal(matchingCustomPreset('2026-05-01', today, today), null);
  assert.equal(matchingCustomPreset('2026-05-06', '2026-05-11', today), null);
});

test('reportDatePrefix formats single day, same month, cross month, and cross year', () => {
  assert.equal(reportDatePrefix('2026-05-12', '2026-05-12'), '5月12日');
  assert.equal(reportDatePrefix('2026-05-01', '2026-05-12'), '5月1日～12日');
  assert.equal(reportDatePrefix('2026-04-22', '2026-05-12'), '4月22日～5月12日');
  assert.equal(reportDatePrefix('2025-12-20', '2026-01-10'), '2025年12月20日～2026年1月10日');
});

test('milestoneSummaryText produces clean gold copy without asterisks', () => {
  assert.equal(milestoneSummaryText('MONTH', []), '');
  assert.equal(milestoneSummaryText('MONTH', ['念佛']), '本月圆满 1 项 · 念佛');
  assert.equal(milestoneSummaryText('YEAR', ['念佛', '法华经']), '全年圆满 2 项 · 念佛、法华经');
  assert.equal(milestoneSummaryText('CUSTOM', ['拜佛']), '这段时间圆满 1 项 · 拜佛');
  assert.equal(milestoneSummaryText('MONTH', ['念佛']).includes('*'), false);
  assert.equal(milestoneSummaryText('MONTH', ['念佛']).includes('★'), false);
});

test('rangeTaskRowText handles count, sequential full books, sequential partial (no 0 部), and custom segmentUnit', () => {
  assert.deepEqual(
    rangeTaskRowText({
      taskId: '1', name: '念佛', kind: 'COUNT', unit: '声', archived: false,
      total: 12000, recordedDays: 10, booksCompleted: 0, chaptersRead: 0,
    }),
    { value: '12,000 声', note: '记过 10 天' }
  );
  assert.deepEqual(
    rangeTaskRowText({
      taskId: '2', name: '金刚经', kind: 'SEQUENTIAL', unit: '卷', archived: false,
      total: 4, recordedDays: 2, booksCompleted: 1, chaptersRead: 4,
    }),
    { value: '1 部', note: '共读 4 卷 · 记过 2 天' }
  );
  assert.deepEqual(
    rangeTaskRowText({
      taskId: '3', name: '法华经', kind: 'SEQUENTIAL', unit: '品', archived: true,
      total: 12, recordedDays: 6, booksCompleted: 0, chaptersRead: 12,
    }),
    { value: '12 品', note: '记过 6 天 · 已归档' }
  );
});

test('formatReportText formats selected tasks and free chapters with real units and returns empty when all unchecked', () => {
  assert.equal(formatReportText('2026-05-01', '2026-05-12', [], []), '');
  const tasks = [
    {
      taskId: '1', name: '念佛', kind: 'COUNT', unit: '声', archived: false,
      total: 10000, recordedDays: 10, booksCompleted: 0, chaptersRead: 0,
    },
    {
      taskId: '2', name: '金刚经', kind: 'SEQUENTIAL', unit: '卷', archived: false,
      total: 4, recordedDays: 2, booksCompleted: 1, chaptersRead: 4,
    },
    {
      taskId: '3', name: '法华经', kind: 'SEQUENTIAL', unit: '品', archived: false,
      total: 7, recordedDays: 3, booksCompleted: 0, chaptersRead: 7,
    },
  ];
  const free = [{ scriptureId: 's1', title: '金刚经', segmentUnit: '卷', instances: 5 }];
  assert.equal(
    formatReportText('2026-05-01', '2026-05-12', tasks, free),
    '5月1日～12日：念佛 10,000 声，金刚经 1 部（读 4 卷），法华经 7 品，金刚经自由选品 5 卷次'
  );
});
