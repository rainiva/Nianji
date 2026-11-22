import test from 'node:test';
import assert from 'node:assert/strict';

test('lotus paths scale every coordinate to two decimal places without changing commands', async () => {
  const { scalePathCommands } = await import('../entry/src/main/ets/presentation/Lotus.ts');
  assert.equal(scalePathCommands('M2 4 C6 8 10 12 14 16 Z', 0.5), 'M1.00 2.00 C3.00 4.00 5.00 6.00 7.00 8.00 Z');
  assert.equal(scalePathCommands('m-1.5,.25 L+2 -0.75 z', 2), 'm-3.00,0.50 L4.00 -1.50 z');
  assert.equal(scalePathCommands('M1e2 -2.5e-1\nC0 0 1 1 2 2Z', 0.1), 'M10.00 -0.03\nC0.00 0.00 0.10 0.10 0.20 0.20Z');
  assert.equal(scalePathCommands('M2 4Z', 0), 'M0.00 0.00Z');
});

test('logo lotus is five petals drawn back to front with the center petal last', async () => {
  const { PETALS, LOTUS_BOX_WIDTH, LOTUS_BOX_HEIGHT, LOTUS_STROKE, LOTUS_SEAM, LOTUS_CENTER, scalePathCommands } =
    await import('../entry/src/main/ets/presentation/Lotus.ts');
  assert.equal(PETALS.length, 5);
  assert.equal(LOTUS_CENTER, PETALS.length - 1);
  for (const path of PETALS) {
    assert.match(path, /^[MCZ\d. -]+$/);
    assert.ok((path.match(/C/g) ?? []).length >= 2);
    assert.ok(scalePathCommands(path, 1).includes('C'));
  }
  assert.equal(LOTUS_STROKE, 22);
  assert.ok(LOTUS_SEAM > 0 && LOTUS_SEAM < LOTUS_STROKE);
  assert.equal(LOTUS_BOX_WIDTH, 456);
  assert.ok(Number.isInteger(LOTUS_BOX_HEIGHT) && LOTUS_BOX_HEIGHT < LOTUS_BOX_WIDTH);
});

// 关于页扉页的莲花与品牌标志同缝：中瓣四周的缝按 gen_logo.py 的 CENTER_SEAM 加宽；今日页仍统一缝宽（2026-11-22 用户提出）。
test('display lotuses widen the center seam like the brand mark, the small header lotus does not', async () => {
  const { readFileSync } = await import('node:fs');
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const { LOTUS_SEAM, LOTUS_CENTER_SEAM } = await import('../entry/src/main/ets/presentation/Lotus.ts');
  const py = read('品牌/gen_logo.py');
  const seam = Number(py.match(/^SEAM = ([\d.]+)/m)[1]);
  const center = Number(py.match(/^CENTER_SEAM = ([\d.]+)/m)[1]);
  assert.ok(Math.abs(LOTUS_CENTER_SEAM - LOTUS_SEAM * center / seam) < 0.1);
  assert.ok(LOTUS_CENTER_SEAM > LOTUS_SEAM);
  const mark = read('entry/src/main/ets/pages/today/LotusMark.ets');
  assert.match(mark, /@Param brandSeam: boolean = false;/);
  assert.match(mark, /this\.brandSeam && index === LOTUS_CENTER \? LOTUS_CENTER_SEAM : LOTUS_SEAM/);
  // 作展示图案的大莲花（关于页、今日与统计的空状态）用品牌缝；今日页头的小状态莲花保持统一缝宽（2026-11-22 用户选定）。
  assert.match(read('entry/src/main/ets/pages/settings/AboutPage.ets'), /LotusMark\(\{[^}]*brandSeam: true/);
  assert.match(read('entry/src/main/ets/pages/stats/StatsPage.ets'), /LotusMark\(\{ state: 'EMPTY', markSize: 72,[^}]*brandSeam: true/);
  const today = read('entry/src/main/ets/pages/today/TodayPage.ets');
  assert.match(today, /LotusMark\(\{ state: 'EMPTY',[^}]*markSize: 64,[^}]*brandSeam: true/);
  assert.match(today, /LotusMark\(\{ state: this\.header\.lotus, label: [^}]*\}\)/);
  assert.doesNotMatch(today.match(/LotusMark\(\{ state: this\.header\.lotus[^}]*\}\)/)[0], /brandSeam/);
});
