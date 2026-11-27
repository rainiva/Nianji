import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsService, DEFAULT_ONE_HAND_MODE, DEFAULT_COLOR_MODE, parseSettings } from '../entry/src/main/ets/application/SettingsService.ts';
import { DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX } from '../entry/src/main/ets/domain/LocalDate.ts';
import { FONT_SCALE_MULTIPLIERS } from '../entry/src/main/ets/domain/FontPreferences.ts';
import { fixedClock, openPreparedDatabase } from './support/fixture.mjs';

const violation = code => error => error.code === code;

async function open(local) {
  const db = await openPreparedDatabase();
  return { db, settings: new SettingsService(db, fixedClock(local)) };
}

test('settings use their defaults until the user sets them', async () => {
  const { settings } = await open();
  assert.deepEqual(await settings.getSettings(), { dayStartHour: DEFAULT_DAY_START_HOUR, oneHandMode: DEFAULT_ONE_HAND_MODE, colorMode: DEFAULT_COLOR_MODE, fontStyle: 'STANDARD', fontScale: 'SYSTEM', lunarMarks: true });
  assert.equal(DEFAULT_COLOR_MODE, 'SYSTEM');
});

test('the lunar switch is on by default, saved both ways, and a corrupt value is reported', async () => {
  const { db, settings } = await open();
  assert.equal((await settings.getSettings()).lunarMarks, true);
  await settings.setLunarMarks(false);
  assert.equal((await settings.getSettings()).lunarMarks, false);
  await settings.setLunarMarks(true);
  assert.equal((await settings.getSettings()).lunarMarks, true);
  assert.equal(parseSettings({ lunar_marks: 'off' }).lunarMarks, false);
  assert.throws(() => parseSettings({ lunar_marks: 'x' }), /lunar_marks/);
  await db.run("UPDATE app_meta SET value = 'maybe' WHERE key = 'lunar_marks'");
  await assert.rejects(settings.getSettings(), /lunar_marks/);
});

test('settings are saved, overwritten and kept after reopening the database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-settings-'));
  const path = join(dir, 'nianji.db');
  try {
    const first = await openPreparedDatabase(path);
    const settings = new SettingsService(first, fixedClock());
    await settings.setDayStartHour(5);
    await settings.setDayStartHour(4);
    await settings.setOneHandMode('FOLLOW_GRIP');
    await settings.setFontStyle('SANS');
    await settings.setFontScale('MAXIMUM');
    first.close();
    const reopened = await openPreparedDatabase(path);
    assert.deepEqual(await new SettingsService(reopened, fixedClock()).getSettings(), { dayStartHour: 4, oneHandMode: 'FOLLOW_GRIP', colorMode: DEFAULT_COLOR_MODE, fontStyle: 'SANS', fontScale: 'MAXIMUM', lunarMarks: true });
    assert.deepEqual(
      await reopened.query("SELECT COUNT(*) AS n FROM app_meta WHERE key IN ('day_start_hour', 'one_hand_mode')"), [{ n: 2 }]);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the day start hour must be a whole hour within range', async () => {
  const { settings } = await open();
  for (const bad of [-1, DAY_START_HOUR_MAX + 1, 2.5]) {
    await assert.rejects(settings.setDayStartHour(bad), violation('INVALID_DAY_START_HOUR'), String(bad));
  }
  assert.equal((await settings.getSettings()).dayStartHour, DEFAULT_DAY_START_HOUR);
});

test('corrupt stored settings are reported instead of falling back to defaults', async () => {
  const { db, settings } = await open();
  await db.run("INSERT INTO app_meta(key, value) VALUES ('day_start_hour', '9')");
  await assert.rejects(settings.getSettings(), /day_start_hour/);
  await db.run("UPDATE app_meta SET value = '3' WHERE key = 'day_start_hour'");
  await db.run("INSERT INTO app_meta(key, value) VALUES ('one_hand_mode', 'SIDEWAYS')");
  await assert.rejects(settings.getSettings(), /one_hand_mode/);

  // 固定左手已取消，服务写不出这个值；直接写表模拟旧数据
  await db.run("UPDATE app_meta SET value = 'FIXED_LEFT' WHERE key = 'one_hand_mode'");
  await assert.rejects(settings.getSettings(), /one_hand_mode/);
});

test('today follows the day start hour', async () => {
  const { settings } = await open({ year: 2026, month: 11, day: 6, hour: 4 });
  assert.equal(await settings.today(), '2026-11-06');
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
});

test('the appearance is saved, overwritten and kept after reopening', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-settings-'));
  const path = join(dir, 'nianji.db');
  try {
    const first = await openPreparedDatabase(path);
    const settings = new SettingsService(first, fixedClock());
    await settings.setColorMode('DARK');
    assert.equal((await settings.getSettings()).colorMode, 'DARK');
    await settings.setColorMode('LIGHT');
    first.close();
    const reopened = await openPreparedDatabase(path);
    const restored = new SettingsService(reopened, fixedClock());
    assert.equal((await restored.getSettings()).colorMode, 'LIGHT');
    await restored.setColorMode('SYSTEM');
    assert.equal((await restored.getSettings()).colorMode, 'SYSTEM');
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown appearance is refused and a corrupt stored one is reported', async () => {
  const { db, settings } = await open();
  await assert.rejects(settings.setColorMode('SEPIA'), violation('INVALID_COLOR_MODE'));
  assert.equal((await settings.getSettings()).colorMode, DEFAULT_COLOR_MODE);
  await db.run("INSERT INTO app_meta(key, value) VALUES ('color_mode', 'SEPIA')", []);
  await assert.rejects(settings.getSettings(), /color_mode is invalid/);
});

test('font preferences persist every supported choice and notify only after a successful style write', async () => {
  assert.deepEqual(FONT_SCALE_MULTIPLIERS, { STANDARD: 1, LARGE: 1.25, MAXIMUM: 1.8 });
  const { db } = await open();
  const changes = [];
  const settings = new SettingsService(db, fixedClock(), style => changes.push(style));
  for (const style of ['KAI', 'SANS', 'STANDARD']) {
    await settings.setFontStyle(style);
    assert.equal((await new SettingsService(db, fixedClock()).getSettings()).fontStyle, style);
  }
  assert.deepEqual(changes, ['KAI', 'SANS', 'STANDARD']);
  for (const scale of ['STANDARD', 'LARGE', 'MAXIMUM', 'SYSTEM']) {
    await settings.setFontScale(scale);
    assert.equal((await new SettingsService(db, fixedClock()).getSettings()).fontScale, scale);
  }
  for (const [method, bad, code] of [['setFontStyle', 'SERIF', 'INVALID_FONT_STYLE'], ['setFontScale', '2', 'INVALID_FONT_SCALE'], ['setFontScale', 'HUGE', 'INVALID_FONT_SCALE']]) {
    await assert.rejects(settings[method](bad), violation(code));
  }
  assert.deepEqual(changes, ['KAI', 'SANS', 'STANDARD']);
  const failed = new SettingsService({ transaction: async () => { throw Error('WRITE_FAILED'); } }, fixedClock(), style => changes.push(style));
  await assert.rejects(failed.setFontStyle('KAI'), /WRITE_FAILED/);
  assert.deepEqual(changes, ['KAI', 'SANS', 'STANDARD']);
});

test('corrupt stored font choices are reported without silently substituting defaults', async () => {
  for (const key of ['font_style', 'font_scale']) {
    const { db, settings } = await open();
    await db.run('INSERT INTO app_meta(key, value) VALUES (?, ?)', [key, 'UNKNOWN']);
    await assert.rejects(settings.getSettings(), new RegExp(`${key} is invalid`));
  }
});

// 旧版五档里去掉的档位：本机存着的与旧备份里的都就近往大读，不报错、不让字变小。
test('retired font scales from older versions and backups read as the nearest larger level', async () => {
  for (const [stored, expected] of [['EXTRA_LARGE', 'LARGE'], ['HUGE', 'MAXIMUM'], ['LARGE', 'LARGE'], ['MAXIMUM', 'MAXIMUM']]) {
    const { db, settings } = await open();
    await db.run("INSERT INTO app_meta(key, value) VALUES ('font_scale', ?)", [stored]);
    assert.equal((await settings.getSettings()).fontScale, expected, stored);
    assert.equal(parseSettings({ font_scale: stored }).fontScale, expected, stored);
  }
  assert.throws(() => parseSettings({ font_scale: 'GIANT' }), /font_scale is invalid/);
});
