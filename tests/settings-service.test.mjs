import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsService, DEFAULT_ONE_HAND_MODE, DEFAULT_COLOR_MODE } from '../entry/src/main/ets/application/SettingsService.ts';
import { DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX } from '../entry/src/main/ets/domain/LocalDate.ts';
import { fixedClock, openPreparedDatabase } from './support/fixture.mjs';

const violation = code => error => error.code === code;

async function open(local) {
  const db = await openPreparedDatabase();
  return { db, settings: new SettingsService(db, fixedClock(local)) };
}

test('settings use their defaults until the user sets them', async () => {
  const { settings } = await open();
  assert.deepEqual(await settings.getSettings(), { dayStartHour: DEFAULT_DAY_START_HOUR, oneHandMode: DEFAULT_ONE_HAND_MODE, colorMode: DEFAULT_COLOR_MODE });
  assert.equal(DEFAULT_COLOR_MODE, 'SYSTEM');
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
    first.close();
    const reopened = await openPreparedDatabase(path);
    assert.deepEqual(await new SettingsService(reopened, fixedClock()).getSettings(), { dayStartHour: 4, oneHandMode: 'FOLLOW_GRIP', colorMode: DEFAULT_COLOR_MODE });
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
