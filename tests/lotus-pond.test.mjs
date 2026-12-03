import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archivedPondCount, everReached, goalProgress, lotusGrowthForDays, lotusGrowthForGoal, lotusStageForDays,
  lotusStageForGoal, NO_GOAL_FULL_DAYS, noGoalProgress, POND_ARCHIVED_MAX, POND_HOME_LIMIT, sequenceGoalProgress,
} from '../entry/src/main/ets/domain/LotusPond.ts';
import {
  buildDetailHeroScene, buildPondScene, flowerGrowthScale, leafAspectRatio, leafPairOverlapRatio, lotusBaseOffsetRatio,
  pondScrollSceneWidth,
} from '../entry/src/main/ets/presentation/PondLayout.ts';

test('goalProgress and sequenceGoalProgress compute bounded progress ratios', () => {
  assert.equal(goalProgress(0, 100), 0);
  assert.equal(goalProgress(25, 100), 0.25);
  assert.equal(goalProgress(150, 100), 1);
  assert.equal(sequenceGoalProgress(0, 0, 28, 10), 0);
  assert.ok(Math.abs(sequenceGoalProgress(2, 14, 28, 10) - 0.25) < 1e-9);
  assert.equal(sequenceGoalProgress(12, 0, 28, 10), 1);
  assert.throws(() => goalProgress(-1, 10));
  assert.throws(() => goalProgress(1, 0));
  assert.throws(() => sequenceGoalProgress(0, 28, 28, 10));
});

test('lotusStageForGoal maps 0 progress to bud, shares to 2..5, and reached to stage 6 gold', () => {
  assert.equal(lotusStageForGoal(0, false), 1);
  assert.equal(lotusStageForGoal(0.01, false), 2);
  assert.equal(lotusStageForGoal(0.249, false), 2);
  assert.equal(lotusStageForGoal(0.25, false), 3);
  assert.equal(lotusStageForGoal(0.549, false), 3);
  assert.equal(lotusStageForGoal(0.55, false), 4);
  assert.equal(lotusStageForGoal(0.849, false), 4);
  assert.equal(lotusStageForGoal(0.85, false), 5);
  assert.equal(lotusStageForGoal(0.999, false), 5);
  assert.equal(lotusStageForGoal(1, false), 6);
  // 曾经圆满后即使换了更大的新目标导致当前比例降回低位，依然定格第 6 档染淡金
  assert.equal(lotusStageForGoal(0.05, true), 6);
  assert.equal(lotusStageForGoal(0, true), 6);
});

test('everReached stays true once any current or replaced long goal was achieved', () => {
  assert.equal(everReached(100, 99, []), false);
  assert.equal(everReached(100, 100, []), true);
  assert.equal(everReached(1000, 120, [{ goal: 100, totalOnReplacedDay: 100 }]), true);
  assert.equal(everReached(1000, 120, [{ goal: 200, totalOnReplacedDay: 120 }]), false);
  assert.equal(everReached(null, 120, [{ goal: 100, totalOnReplacedDay: 105 }]), true);
});

test('lotusStageForDays opens faster at first, reaches stage 5 around a year, and never turns gold', () => {
  assert.equal(noGoalProgress(0), 0);
  assert.equal(lotusStageForDays(0), 1);
  assert.equal(lotusStageForDays(1), 2);
  assert.equal(lotusStageForDays(15), 3);
  assert.equal(lotusStageForDays(90), 4);
  assert.equal(lotusStageForDays(300), 5);
  assert.equal(lotusStageForDays(NO_GOAL_FULL_DAYS), 5);
  assert.equal(lotusStageForDays(3650), 5);
  // 先快后慢：前 30 天增量大于后 30 天（300→330）
  assert.ok(noGoalProgress(30) - noGoalProgress(0) > noGoalProgress(330) - noGoalProgress(300));
});

test('archivedPondCount caps far archived lotuses at 3 and home limit is 6', () => {
  assert.equal(POND_HOME_LIMIT, 6);
  assert.equal(POND_ARCHIVED_MAX, 3);
  assert.equal(archivedPondCount(0), 0);
  assert.equal(archivedPondCount(1), 1);
  assert.equal(archivedPondCount(2), 2);
  assert.equal(archivedPondCount(3), 3);
  assert.equal(archivedPondCount(9), 3);
});

test('buildPondScene places 1..9 active flowers with stems rooted inside the flower base and scrollable from 4 in full pond', () => {
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const items = Array.from({ length: count }, (_, i) => ({ taskId: `t${i + 1}`, stage: ((i % 6) + 1) }));
    const homeScene = buildPondScene(items, [5, 6], 390, false, 216);
    assert.equal(homeScene.scrollable, false);
    assert.equal(homeScene.sceneWidthVp, 390);
    const fullScene = buildPondScene(items, [5, 6], 390, true, 272);
    assert.equal(fullScene.scrollable, count >= 4);
    if (count >= 4) {
      assert.ok(fullScene.sceneWidthVp / 272 >= 1.9, `count=${count} full pond must keep Song scroll aspect ratio`);
      assert.ok(fullScene.sceneWidthVp > 390, `count=${count} full pond must scroll horizontally`);
    } else {
      assert.equal(fullScene.sceneWidthVp, 390);
    }
    assert.equal(fullScene.midFlowers.length + fullScene.frontFlowers.length, count);
    assert.equal(fullScene.midStems.length, fullScene.midFlowers.length);
    assert.equal(fullScene.frontStems.length, fullScene.frontFlowers.length);
    assert.equal(fullScene.farLotuses.length, 2);
    // 每根花茎顶端严格高于（y 小于）花底基线，确保深扎花托零悬空
    for (let i = 0; i < fullScene.midFlowers.length; i++) {
      assert.ok(fullScene.midStems[i].yt < fullScene.midFlowers[i].baseY);
    }
    for (let i = 0; i < fullScene.frontFlowers.length; i++) {
      assert.ok(fullScene.frontStems[i].yt < fullScene.frontFlowers[i].baseY);
    }
  }
  const many = Array.from({ length: 9 }, (_, i) => ({ taskId: `t${i + 1}`, stage: ((i % 6) + 1) }));
  const home = buildPondScene(many.slice(0, POND_HOME_LIMIT), [6, 5, 4], 390, false, 216);
  assert.equal(home.scrollable, false);
  assert.equal(home.farLotuses.length, 3);
  const full = buildPondScene(many, [6, 5, 4], 390, true, 272);
  assert.equal(full.scrollable, true);
  assert.ok(full.sceneWidthVp > 390);
  assert.equal(full.midFlowers.length + full.frontFlowers.length, 9);
});

test('buildPondScene enforces zero orphan stems, zero flower occlusion, bounded leaf overlap, zero edge clipping and top-right archived lotuses across 1..10 tasks', () => {
  const leafBottomY = (leaf) => leaf.cy + 0.5 * leaf.widthFactor * leafAspectRatio(leaf.leaf);
  const leafTopY = (leaf) => leaf.cy - 0.5 * leaf.widthFactor * leafAspectRatio(leaf.leaf);

  for (const count of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const items = Array.from({ length: count }, (_, i) => ({
      taskId: `t${i + 1}`,
      stage: ((i % 6) + 1),
      subProgress: 0.5,
      totalGrowth: i / Math.max(1, count - 1),
    }));
    const refH = 272;
    const maxRefH = 280;
    const scene = buildPondScene(items, [6, 5, 4], 390, true, refH);

    // 0) 整屏画卷中所有荷叶左右缘均完整落入画布 [0, 1]，杜绝左右叶被裁切
    const allPlacedLeaves = scene.backLeaves.concat(scene.midFrontLeaves, scene.frontLeaves);
    for (const lf of allPlacedLeaves) {
      const halfX = 0.5 * lf.widthFactor * (refH / scene.sceneWidthVp);
      assert.ok(lf.cx - halfX >= 0, `count=${count} leaf ${lf.key} left edge clipped (${(lf.cx - halfX).toFixed(3)})`);
      assert.ok(lf.cx + halfX <= 1, `count=${count} leaf ${lf.key} right edge clipped (${(lf.cx + halfX).toFixed(3)})`);
    }

    // 1) 杜绝无头空茎、无茎贴水叶与错位：每一片荷叶都必须离水露出一截真实叶茎，每根叶茎必须严格绑定对应荷叶中心
    assert.equal(scene.backLeafStems.length, scene.backLeaves.length, `count=${count} every back leaf must have a visible stem`);
    assert.equal(scene.frontLeafStems.length, scene.frontLeaves.length, `count=${count} every front leaf must have a visible stem`);
    assert.equal(scene.midFrontLeaves.length, 0, `count=${count} no stemless water-seated midFrontLeaves allowed`);
    for (const stem of scene.backLeafStems) {
      const owner = scene.backLeaves.find((l) => `stem-${l.key}` === stem.key);
      assert.ok(owner, `count=${count} orphan backLeafStem ${stem.key}`);
      assert.ok(Math.abs(stem.xt - owner.cx) < 1e-6 && Math.abs(stem.yt - (owner.cy + 0.012)) < 1e-6);
      assert.ok(stem.yw > leafBottomY(owner) + 0.015, `count=${count} back leaf ${owner.key} stem must visibly expose below leaf`);
    }
    for (const stem of scene.frontLeafStems) {
      const owner = scene.frontLeaves.find((l) => `stem-${l.key}` === stem.key);
      assert.ok(owner, `count=${count} orphan frontLeafStem ${stem.key}`);
      assert.ok(Math.abs(stem.xt - owner.cx) < 1e-6 && Math.abs(stem.yt - (owner.cy + 0.012)) < 1e-6);
      assert.ok(stem.yw > leafBottomY(owner) + 0.015, `count=${count} front leaf ${owner.key} stem must visibly expose below leaf`);
    }

    // 2) 中排花茎入水点必须严格低于所有后排荷叶底缘，前排花茎绝不落入 midFrontLeaves 水平覆盖范围
    for (const stem of scene.midStems) {
      for (const leaf of scene.backLeaves) {
        assert.ok(
          stem.yw > leafBottomY(leaf),
          `count=${count} midStem ${stem.key} yw=${stem.yw} must sit below backLeaf ${leaf.key} bottom=${leafBottomY(leaf)}`,
        );
      }
    }
    for (const stem of scene.frontStems) {
      for (const leaf of scene.midFrontLeaves) {
        const halfX = 0.5 * leaf.widthFactor * (maxRefH / scene.sceneWidthVp);
        assert.ok(
          Math.abs(stem.xb - leaf.cx) > halfX,
          `count=${count} frontStem ${stem.key} xb=${stem.xb} overlaps midFrontLeaf ${leaf.key} cx=${leaf.cx}`,
        );
      }
    }

    // 3) 荷叶不允许大面积重叠（仅允许轻微轻搭 <= 22%）
    const allLeaves = scene.backLeaves.concat(scene.midFrontLeaves, scene.frontLeaves);
    for (let i = 0; i < allLeaves.length; i++) {
      for (let j = i + 1; j < allLeaves.length; j++) {
        const ratio = leafPairOverlapRatio(allLeaves[i], allLeaves[j], scene.sceneWidthVp, refH);
        assert.ok(
          ratio <= 0.22,
          `count=${count} leaves ${allLeaves[i].key} & ${allLeaves[j].key} overlap ${(ratio * 100).toFixed(1)}% (>22%)`,
        );
      }
    }

    // 4) 前排/中前排荷叶绝不得向上遮挡对应莲花花冠，且任意两朵活跃莲花花冠互不重叠
    for (const flower of scene.frontFlowers) {
      for (const leaf of scene.frontLeaves) {
        const halfX = 0.5 * leaf.widthFactor * (refH / scene.sceneWidthVp);
        if (Math.abs(flower.cx - leaf.cx) < halfX) {
          assert.ok(
            leafTopY(leaf) >= flower.baseY - 0.005,
            `count=${count} frontLeaf ${leaf.key} top=${leafTopY(leaf)} occludes frontFlower ${flower.key} baseY=${flower.baseY}`,
          );
        }
      }
    }
    const allFlowers = scene.midFlowers.concat(scene.frontFlowers);
    for (let i = 0; i < allFlowers.length; i++) {
      for (let j = i + 1; j < allFlowers.length; j++) {
        const a = allFlowers[i];
        const b = allFlowers[j];
        const dx = (a.cx - b.cx) * scene.sceneWidthVp;
        const ay = (a.baseY - a.sizeFactor * 0.36) * refH;
        const by = (b.baseY - b.sizeFactor * 0.36) * refH;
        const dy = ay - by;
        const minDist = (a.sizeFactor + b.sizeFactor) * refH * 0.26;
        assert.ok(
          Math.hypot(dx, dy) >= minDist,
          `count=${count} flowers ${a.key} & ${b.key} overlap (dist=${Math.hypot(dx, dy).toFixed(1)} < ${minDist.toFixed(1)})`,
        );
      }
    }

    // 5) 远景归档小莲居右上角远水区，与下方活跃莲花留出隔开距离
    for (const far of scene.farLotuses) {
      assert.ok(far.cy <= 0.25, `count=${count} far lotus ${far.key} must stay in top-right far water (cy=${far.cy})`);
      assert.ok(far.cx >= 0.55, `count=${count} far lotus ${far.key} must stay on right side (cx=${far.cx})`);
    }

    // 6) 2 项及以上时，前排与后排荷叶全部离水露茎、高低明显错落、大小有梯级，后排相邻不重样
    if (count >= 2) {
      const frontMain = scene.frontLeaves.filter((l) => l.leaf !== 4);
      const frontYs = frontMain.map((l) => l.cy);
      const frontWs = frontMain.map((l) => l.widthFactor);
      assert.ok(
        Math.max(...frontYs) - Math.min(...frontYs) >= 0.06,
        `count=${count} front main leaves must vary in height (cy=${frontYs.join(',')})`,
      );
      assert.ok(
        Math.max(...frontWs) - Math.min(...frontWs) >= 0.09,
        `count=${count} front main leaves look too uniform in size: ${frontWs.join(',')}`,
      );
      const backYs = scene.backLeaves.map((l) => l.cy);
      const backWs = scene.backLeaves.map((l) => l.widthFactor);
      assert.ok(
        Math.max(...backYs) - Math.min(...backYs) >= 0.05,
        `count=${count} back leaves look too flat vertically: ${backYs.join(',')}`,
      );
      assert.ok(
        Math.max(...backWs) - Math.min(...backWs) >= 0.08,
        `count=${count} back leaves look too uniform in size: ${backWs.join(',')}`,
      );
      for (let i = 1; i < scene.backLeaves.length; i++) {
        assert.notEqual(scene.backLeaves[i].leaf, scene.backLeaves[i - 1].leaf, 'adjacent back leaves must vary style');
      }
    }
  }

  // 6) 8 项长卷宽度来自单一真源、荷叶丰盈错落且相邻后排叶绝不同款同向
  const eight = Array.from({ length: 8 }, (_, i) => ({ taskId: `e${i + 1}`, stage: ((i % 5) + 1) }));
  const scroll8 = buildPondScene(eight, [], 390, true);
  assert.equal(scroll8.sceneWidthVp, pondScrollSceneWidth(8, 390));
  const allLeaves8 = scroll8.backLeaves.concat(scroll8.midFrontLeaves, scroll8.frontLeaves);
  assert.ok(allLeaves8.length >= 13, `expected rich leaf layout for 8-task scroll, got ${allLeaves8.length}`);
  const widths = allLeaves8.map((l) => l.widthFactor);
  assert.ok(Math.min(...widths) <= 0.21 && Math.max(...widths) >= 0.38, 'leaves must span small, medium and large tiers');
  for (let i = 1; i < scroll8.backLeaves.length; i++) {
    const prev = scroll8.backLeaves[i - 1];
    const curr = scroll8.backLeaves[i];
    assert.ok(prev.leaf !== curr.leaf || prev.flip !== curr.flip, 'adjacent back leaves must not duplicate shape and orientation');
  }
});

test('buildDetailHeroScene separates flower stem from leaf stems, varies leaf layouts by taskId and aligns stage 4 offset', () => {
  const seenVariants = new Set();
  for (const seed of ['task-a', 'task-b', 'task-c', 'task-d', 'task-e', 'task-f', 'task-g', 'task-h']) {
    const first = buildDetailHeroScene(5, seed);
    const second = buildDetailHeroScene(5, seed);
    assert.equal(first.variant, second.variant, 'same taskId must keep a stable leaf layout');
    seenVariants.add(first.variant);
    assert.ok(first.flowerStem.yt < first.flower.baseY, 'detail flower stem must penetrate inside flower base');
    assert.ok(first.backLeaves.length >= 2 && first.frontLeaves.length >= 1);
    // 详情单莲须高挑不截顶，且荷叶与花冠、荷叶与荷叶零大面积重叠、立叶茎严格绑定荷叶中心
    const flowerTop = first.flower.baseY - first.flower.sizeFactor * lotusBaseOffsetRatio(first.flower.stage);
    assert.ok(flowerTop > 0.02 && first.flower.baseY <= 0.64, `detail flower height out of tall safe band: top=${flowerTop}, baseY=${first.flower.baseY}`);
    const detailLeaves = first.backLeaves.concat(first.frontLeaves);
    for (let i = 0; i < detailLeaves.length; i++) {
      for (let j = i + 1; j < detailLeaves.length; j++) {
        const ov = leafPairOverlapRatio(detailLeaves[i], detailLeaves[j], 350, 200);
        assert.ok(ov <= 0.12, `detail variant ${first.variant} leaves ${detailLeaves[i].key} & ${detailLeaves[j].key} overlap ${(ov * 100).toFixed(1)}%`);
      }
      const lTop = detailLeaves[i].cy - 0.5 * detailLeaves[i].widthFactor * leafAspectRatio(detailLeaves[i].leaf);
      const lHalfX = 0.5 * detailLeaves[i].widthFactor * (200 / 350);
      if (Math.abs(detailLeaves[i].cx - first.flower.cx) < lHalfX) {
        assert.ok(lTop >= first.flower.baseY + 0.04, `detail leaf ${detailLeaves[i].key} must not occlude flower`);
      }
    }
    for (const stem of first.leafStems.concat(first.frontLeafStems)) {
      assert.ok(Math.abs(stem.xb - first.flowerStem.xb) > 0.12);
      const owner = detailLeaves.find((l) => `stem-${l.key}` === stem.key);
      assert.ok(owner, `orphan detail leaf stem ${stem.key}`);
      assert.ok(Math.abs(stem.xt - owner.cx) < 1e-6 && Math.abs(stem.yt - (owner.cy + 0.012)) < 1e-6);
    }
  }
  assert.equal(seenVariants.size, 4, 'detail hero must span all four leaf layout variants');
  for (const stage of [1, 2, 3, 4, 5, 6]) {
    const hero = buildDetailHeroScene(stage, '');
    assert.equal(hero.flower.stage, stage);
    assert.ok(hero.flowerStem.yt < hero.flower.baseY);
  }
  assert.ok(lotusBaseOffsetRatio(4) < lotusBaseOffsetRatio(5));
  for (const leaf of [1, 2, 3, 4]) {
    const ratio = leafAspectRatio(leaf);
    assert.ok(ratio > 0.45 && ratio < 0.65);
  }
});

test('in-stage smooth growth monotonically raises stems, expands crowns and grows detail leaves without new assets', () => {
  const early = lotusGrowthForGoal(0.05, false);
  const late = lotusGrowthForGoal(0.22, false);
  assert.equal(early.stage, 2);
  assert.equal(late.stage, 2);
  assert.ok(late.subProgress > early.subProgress);
  assert.ok(flowerGrowthScale(2, late.subProgress) > flowerGrowthScale(2, early.subProgress));

  const pondEarly = buildPondScene([{ taskId: 'a', stage: 2, subProgress: early.subProgress, totalGrowth: early.totalGrowth }], [], 390, false);
  const pondLate = buildPondScene([{ taskId: 'a', stage: 2, subProgress: late.subProgress, totalGrowth: late.totalGrowth }], [], 390, false);
  assert.ok(pondLate.midFlowers[0].sizeFactor > pondEarly.midFlowers[0].sizeFactor);
  assert.ok(pondLate.midFlowers[0].baseY < pondEarly.midFlowers[0].baseY, 'higher progress must lift flower stem');

  // 详情页 0% → 100% 全程花茎拔高且主配叶渐茂
  const detBud = buildDetailHeroScene(1, 'task-a', 0, 0);
  const detMid = buildDetailHeroScene(3, 'task-a', 0.5, 0.4);
  const detGold = buildDetailHeroScene(6, 'task-a', 1, 1);
  assert.ok(detMid.flower.baseY < detBud.flower.baseY);
  assert.ok(detGold.flower.baseY < detMid.flower.baseY);
  assert.ok(detGold.frontLeaves[0].widthFactor > detMid.frontLeaves[0].widthFactor);
  assert.ok(detMid.frontLeaves[0].widthFactor > detBud.frontLeaves[0].widthFactor);

  // 无长期目标按天增长同样有档内微生长，且永不转 6 档
  const day2 = lotusGrowthForDays(2);
  const day5 = lotusGrowthForDays(5);
  assert.equal(day2.stage, 2);
  assert.equal(day5.stage, 2);
  assert.ok(day5.subProgress > day2.subProgress);
  assert.equal(lotusGrowthForDays(1000).stage, 5);
});
