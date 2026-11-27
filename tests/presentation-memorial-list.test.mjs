import test from 'node:test';
import assert from 'node:assert/strict';
import { memorialPageModel, memorialSections, TEN_FAST_DAYS_NOTE } from '../entry/src/main/ets/presentation/MemorialList.ts';

const lunar = (month, day) => ({ month, day, leap: false, smallMonth: false });

test('rows are grouped by calendar year and count the days left', () => {
  const sections = memorialSections([
    { name: '阿弥陀佛圣诞', date: '2026-12-25', lunar: lunar(11, 17), daysAway: 33 },
    { name: '释迦牟尼佛成道', date: '2027-01-15', lunar: lunar(12, 8), daysAway: 54 },
  ]);
  assert.deepEqual(sections.map((s) => s.title), ['2026年', '2027年']);
  assert.deepEqual(sections[0].rows[0], {
    id: 'memorial-0',
    name: '阿弥陀佛圣诞',
    detail: '12月25日 周五 · 十一月十七',
    detailSegments: ['12月25日 周五 ·', '十一月十七'],
    countdown: '还有 33 天',
    daysAway: 33,
    isToday: false,
    spoken: '阿弥陀佛圣诞，12月25日 周五，十一月十七，还有 33 天',
  });
  assert.equal(sections[1].rows[0].id, 'memorial-1');
});

test('a memorial on the day itself says today', () => {
  const sections = memorialSections([{ name: '释迦牟尼佛涅槃', date: '2026-03-22', lunar: lunar(2, 15), daysAway: 0 }]);
  assert.equal(sections[0].rows[0].countdown, '今天');
  assert.equal(sections[0].rows[0].isToday, true);
  assert.equal(sections[0].rows[0].spoken, '释迦牟尼佛涅槃，3月22日 周日，二月十五，今天');
});

test('memorialPageModel promotes the nearest entry as 最近 or 今日 and groups the rest by year with the ten-fast-days note', () => {
  const upcoming = memorialPageModel([
    { name: '阿弥陀佛圣诞', date: '2026-12-25', lunar: lunar(11, 17), daysAway: 29 },
    { name: '释迦牟尼佛成道', date: '2027-01-15', lunar: lunar(12, 8), daysAway: 50 },
    { name: '监斋菩萨圣诞', date: '2027-01-30', lunar: lunar(12, 23), daysAway: 65 },
  ]);
  assert.equal(upcoming.featuredLabel, '最近');
  assert.equal(upcoming.featured?.id, 'memorial-0');
  assert.equal(upcoming.featured?.isToday, false);
  assert.deepEqual(upcoming.sections.map((s) => s.title), ['2027年']);
  assert.deepEqual(upcoming.sections[0].rows.map((r) => r.id), ['memorial-1', 'memorial-2']);
  assert.equal(upcoming.fastDaysNote, TEN_FAST_DAYS_NOTE);

  const today = memorialPageModel([
    { name: '释迦牟尼佛涅槃', date: '2026-03-22', lunar: lunar(2, 15), daysAway: 0 },
    { name: '观世音菩萨圣诞', date: '2026-03-26', lunar: lunar(2, 19), daysAway: 4 },
  ]);
  assert.equal(today.featuredLabel, '今日');
  assert.equal(today.featured?.isToday, true);
  assert.equal(today.featured?.countdown, '今天');
  assert.deepEqual(today.sections.map((s) => s.title), ['2026年']);
  assert.equal(today.sections[0].rows[0].id, 'memorial-1');
});
