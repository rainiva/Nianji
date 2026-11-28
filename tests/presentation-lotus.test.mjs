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

// 全站莲花统一规则（2026-11-28 用户选定）：
// 实心两态（部分记录/全部达标，含今日页、关于页与桌面卡片）统一用品牌宽中缝（LOTUS_CENTER_SEAM）；
// 空心线描态（未记录与空状态）仅用底色内遮罩（不外扩白缝，五瓣线条顺滑搭接），大尺寸线宽封顶 LOTUS_EMPTY_MAX_STROKE_VP，小尺寸保持原比例不发虚。
test('solid lotuses unify on the widened center seam and empty lotuses use seamless inner mask with capped stroke', async () => {
  const { readFileSync } = await import('node:fs');
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const {
    LOTUS_BOX_WIDTH, LOTUS_STROKE, LOTUS_SEAM, LOTUS_CENTER_SEAM, LOTUS_CENTER,
    LOTUS_EMPTY_MAX_STROKE_VP, lotusSeamPx, lotusEmptyStrokePx,
  } = await import('../entry/src/main/ets/presentation/Lotus.ts');

  const py = read('品牌/gen_logo.py');
  const seam = Number(py.match(/^SEAM = ([\d.]+)/m)[1]);
  const center = Number(py.match(/^CENTER_SEAM = ([\d.]+)/m)[1]);
  assert.ok(Math.abs(LOTUS_CENTER_SEAM - LOTUS_SEAM * center / seam) < 0.1);
  assert.ok(LOTUS_CENTER_SEAM > LOTUS_SEAM);
  assert.equal(LOTUS_EMPTY_MAX_STROKE_VP, 1.8);

  // 实心状态：中瓣用加宽缝，其余四瓣用常规缝
  const scale18 = (18 * 3) / LOTUS_BOX_WIDTH;
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(lotusSeamPx(false, i, scale18) - LOTUS_SEAM * scale18) < 1e-9);
  }
  assert.ok(Math.abs(lotusSeamPx(false, LOTUS_CENTER, scale18) - LOTUS_CENTER_SEAM * scale18) < 1e-9);

  // 空心状态：五瓣均不外扩白缝（0px），避免中瓣处切出断口
  for (let i = 0; i <= LOTUS_CENTER; i++) {
    assert.equal(lotusSeamPx(true, i, scale18), 0);
  }

  // 空心线宽：小图（18vp/30vp）按比例走不被截断，大图（64vp/72vp）封顶在 1.8vp 避免底部汇交结块
  const dpi = 3;
  const maxPx = LOTUS_EMPTY_MAX_STROKE_VP * dpi;
  const scale30 = (30 * dpi) / LOTUS_BOX_WIDTH;
  const scale64 = (64 * dpi) / LOTUS_BOX_WIDTH;
  const scale72 = (72 * dpi) / LOTUS_BOX_WIDTH;
  assert.ok(Math.abs(lotusEmptyStrokePx(scale18, maxPx) - LOTUS_STROKE * scale18) < 1e-9);
  assert.ok(Math.abs(lotusEmptyStrokePx(scale30, maxPx) - LOTUS_STROKE * scale30) < 1e-9);
  assert.equal(lotusEmptyStrokePx(scale64, maxPx), maxPx);
  assert.equal(lotusEmptyStrokePx(scale72, maxPx), maxPx);

  // 应用内与桌面卡片共用同一规则，彻底移除 brandSeam 分裂开关
  const mark = read('entry/src/main/ets/pages/today/LotusMark.ets');
  const widget = read('entry/src/main/ets/widget/WidgetLotus.ets');
  for (const src of [mark, widget]) {
    assert.doesNotMatch(src, /brandSeam/);
    assert.match(src, /lotusSeamPx\(/);
    assert.match(src, /lotusEmptyStrokePx\(/);
    assert.match(src, /LOTUS_EMPTY_MAX_STROKE_VP/);
  }
  for (const file of [
    'entry/src/main/ets/pages/settings/AboutPage.ets',
    'entry/src/main/ets/pages/stats/StatsPage.ets',
    'entry/src/main/ets/pages/today/TodayPage.ets',
    'entry/src/main/ets/pages/settings/FontPage.ets',
  ]) {
    assert.doesNotMatch(read(file), /brandSeam/);
  }
});
