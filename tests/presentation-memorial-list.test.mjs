import test from 'node:test';
import assert from 'node:assert/strict';
import { memorialSections } from '../entry/src/main/ets/presentation/MemorialList.ts';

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
    spoken: '阿弥陀佛圣诞，12月25日 周五，十一月十七，还有 33 天',
  });
  assert.equal(sections[1].rows[0].id, 'memorial-1');
});

test('a memorial on the day itself says today', () => {
  const sections = memorialSections([{ name: '释迦牟尼佛涅槃', date: '2026-03-22', lunar: lunar(2, 15), daysAway: 0 }]);
  assert.equal(sections[0].rows[0].countdown, '今天');
  assert.equal(sections[0].rows[0].spoken, '释迦牟尼佛涅槃，3月22日 周日，二月十五，今天');
});
