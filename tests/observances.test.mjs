import test from 'node:test';
import assert from 'node:assert/strict';
import { MEMORIALS, isTenFastDay, memorialsOn, nextMemorials, observancesOn } from '../entry/src/main/ets/domain/Observances.ts';

const day = (month, d, changes = {}) => ({ month, day: d, leap: false, smallMonth: false, ...changes });

test('ten fast days in a big month', () => {
  const fast = [];
  for (let d = 1; d <= 30; d++) if (isTenFastDay(day(3, d))) fast.push(d);
  assert.deepEqual(fast, [1, 8, 14, 15, 18, 23, 24, 28, 29, 30]);
});

test('a small month moves the last three fast days to 27-29', () => {
  const fast = [];
  for (let d = 1; d <= 29; d++) if (isTenFastDay(day(3, d, { smallMonth: true }))) fast.push(d);
  assert.deepEqual(fast, [1, 8, 14, 15, 18, 23, 24, 27, 28, 29]);
});

test('a leap month still keeps the ten fast days', () => {
  assert.equal(isTenFastDay(day(6, 8, { leap: true })), true);
  assert.equal(isTenFastDay(day(6, 9, { leap: true })), false);
});

test('the memorial list has the 25 days the user chose, in calendar order', () => {
  assert.equal(MEMORIALS.length, 25);
  const keys = MEMORIALS.map(m => m.month * 100 + m.day);
  assert.deepEqual(keys, [...keys].sort((a, b) => a - b));
  assert.equal(new Set(keys).size, 25);
  assert.deepEqual(MEMORIALS[0], { month: 1, day: 1, name: '弥勒菩萨圣诞' });
  assert.deepEqual(MEMORIALS[24], { month: 12, day: 29, name: '华严菩萨圣诞' });
});

test('memorials fall on their own month and day', () => {
  assert.deepEqual(memorialsOn(day(2, 15)), ['释迦牟尼佛涅槃']);
  assert.deepEqual(memorialsOn(day(4, 8)), ['释迦牟尼佛圣诞']);
  assert.deepEqual(memorialsOn(day(4, 9)), []);
});

test('memorials are not repeated in a leap month', () => {
  assert.deepEqual(memorialsOn(day(6, 19, { leap: true })), []);
  assert.deepEqual(memorialsOn(day(6, 19)), ['观世音菩萨成道']);
});

test('a memorial on the 30th moves to the 29th in a small month', () => {
  assert.deepEqual(memorialsOn(day(7, 29, { smallMonth: true })), ['地藏菩萨圣诞']);
  assert.deepEqual(memorialsOn(day(7, 29)), []);
  assert.deepEqual(memorialsOn(day(7, 30)), ['地藏菩萨圣诞']);
  assert.deepEqual(memorialsOn(day(9, 29, { smallMonth: true })), ['药师佛圣诞']);
});

test('a memorial on the 29th stays there in a small month', () => {
  assert.deepEqual(memorialsOn(day(12, 29, { smallMonth: true })), ['华严菩萨圣诞']);
});

test('marks list the fast day first, then memorials', () => {
  assert.deepEqual(observancesOn(day(2, 15)), ['十斋日', '释迦牟尼佛涅槃']);
  assert.deepEqual(observancesOn(day(2, 19)), ['观世音菩萨圣诞']);
  assert.deepEqual(observancesOn(day(2, 8)), ['十斋日', '释迦牟尼佛出家']);
  assert.deepEqual(observancesOn(day(2, 17)), []);
  assert.deepEqual(observancesOn(day(7, 29, { smallMonth: true })), ['十斋日', '地藏菩萨圣诞']);
});

// 假日历：从 start 起按给定的农历月逐日排开，start 是第一个月的 startDay。
function fakeCalendar(start, months, startDay = 1) {
  const days = new Map();
  let date = new Date(`${start}T00:00:00Z`);
  let first = startDay;
  for (const m of months) {
    for (let d = first; d <= m.length; d++) {
      days.set(date.toISOString().slice(0, 10), { month: m.month, day: d, leap: m.leap === true, smallMonth: m.length === 29 });
      date = new Date(date.getTime() + 86400000);
    }
    first = 1;
  }
  return (iso) => {
    const found = days.get(iso);
    if (found === undefined) throw new Error(`outside the fake calendar: ${iso}`);
    return found;
  };
}

const plainYear = (fromMonth) => {
  const months = [];
  for (let i = 0; i < 14; i++) months.push({ month: ((fromMonth - 1 + i) % 12) + 1, length: i % 2 === 0 ? 30 : 29 });
  return months;
};

test('each memorial is listed once, at its next occurrence, in date order', () => {
  const list = nextMemorials('2026-11-22', fakeCalendar('2026-11-22', plainYear(10), 14));
  assert.equal(list.length, MEMORIALS.length);
  assert.equal(new Set(list.map((m) => m.name)).size, MEMORIALS.length);
  const dates = list.map((m) => m.date);
  assert.deepEqual([...dates].sort(), dates);
  assert.equal(list[0].name, '阿弥陀佛圣诞');            // 十一月十七，在十月十四之后最先到
  assert.equal(list[list.length - 1].name, '达摩祖师圣诞'); // 十月初五已过，要等到明年
  assert.equal(list[0].daysAway, 16 + 17);               // 十月余下 16 天 + 十一月 17 天
});

test('a memorial on the start day counts as today', () => {
  const list = nextMemorials('2026-03-22', fakeCalendar('2026-03-22', plainYear(2), 15));
  assert.equal(list[0].name, '释迦牟尼佛涅槃');
  assert.equal(list[0].daysAway, 0);
});

test('a leap month is skipped and a small month moves the 30th to the 29th', () => {
  // 六月后接闰六月；七月是小月，地藏菩萨圣诞落在七月廿九
  const months = [{ month: 6, length: 30 }, { month: 6, leap: true, length: 29 }, { month: 7, length: 29 },
    ...plainYear(8)];
  const list = nextMemorials('2026-07-01', fakeCalendar('2026-07-01', months, 20));
  const jizo = list.find((m) => m.name === '地藏菩萨圣诞');
  assert.deepEqual(jizo.lunar, { month: 7, day: 29, leap: false, smallMonth: true });
  const guanyin = list.find((m) => m.name === '观世音菩萨成道'); // 六月十九已过，闰六月十九不算
  assert.equal(guanyin.lunar.leap, false);
  assert.ok(guanyin.daysAway > 300);
});
