import test from 'node:test';
import assert from 'node:assert/strict';
import { memorialPageModel, TEN_FAST_DAYS_NOTE } from '../entry/src/main/ets/presentation/MemorialList.ts';

const lunar = (month, day) => ({ month, day, leap: false, smallMonth: false });

test('memorialPageModel formats row details, spoken text and groups remaining entries by calendar year', () => {
  const model = memorialPageModel([
    { name: '阿弥陀佛圣诞', date: '2026-12-25', lunar: lunar(11, 17), daysAway: 33 },
    { name: '释迦牟尼佛成道', date: '2027-01-15', lunar: lunar(12, 8), daysAway: 54 },
    { name: '华严菩萨圣诞', date: '2028-01-25', lunar: lunar(12, 29), daysAway: 429 },
  ]);
  assert.deepEqual(model.featured, {
    id: 'memorial-0',
    name: '阿弥陀佛圣诞',
    detail: '12月25日 周五 · 十一月十七',
    detailSegments: ['12月25日 周五 ·', '十一月十七'],
    countdown: '还有 33 天',
    daysAway: 33,
    isToday: false,
    spoken: '阿弥陀佛圣诞，12月25日 周五，十一月十七，还有 33 天',
  });
  assert.deepEqual(model.sections.map((s) => s.title), ['2027年', '2028年']);
  assert.equal(model.sections[0].rows[0].id, 'memorial-1');
  assert.equal(model.sections[1].rows[0].id, 'memorial-2');
});

test('a memorial on the day itself says today', () => {
  const model = memorialPageModel([{ name: '释迦牟尼佛涅槃', date: '2026-03-22', lunar: lunar(2, 15), daysAway: 0 }]);
  assert.equal(model.featuredLabel, '今日');
  assert.equal(model.featured?.countdown, '今天');
  assert.equal(model.featured?.isToday, true);
  assert.equal(model.featured?.spoken, '释迦牟尼佛涅槃，3月22日 周日，二月十五，今天');
  assert.deepEqual(model.sections, []);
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
