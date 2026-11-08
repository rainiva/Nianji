# 今日页日课行增减的过渡 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今日页新增、归档、删除日课时，行不再直接出现或消失：新行淡入并从下方轻移到位，被移走的行淡出，下面各行平滑补位。系统开启“减少动效”时直接变化。

**Architecture:**
- 是否播放由纯函数决定：`rowSetChanged(oldIds, newIds)`（`presentation/TodayView.ts` 或同层新文件，有测试）在两次的日课 id 集合有增有减时为真；只是顺序变（拖动排序已有自己的落位动画）、只是内容变（记录后收紧已由 D1 的 `animateTo` 负责）、首次加载（`oldIds` 为空）都为假。
- `TodayPage.reload()` 里：`rowSetChanged` 为真且未开启减少动效时，用 `animateTo`（时长常量与 `ROW_SETTLE_MS` 放在一起，约 250 毫秒，`EaseOut`）包住 `this.rows = rows`；D1 的收紧动画分支保持原样，两者同时满足时取一次 `animateTo`。
- 行的出入场效果放在 `pages/Motion.ets`，与现有 `appearEffect()` 同处：如 `rowEnterExitEffect()` 返回 `TransitionEffect.OPACITY` 组合约 8vp 的纵向位移，减少动效时时长为 0。今日页 `ListItem` 挂这一效果。

**Tech Stack:** ArkUI `animateTo`、`TransitionEffect`、`List`、`node:test`。

---

**用户已确认（2026-11-08）：** 新增和删除日课行要有过渡（工作清单“其余精修候选”中“日课行增减、归档、排序没有过渡”一项；排序已由 D14 的拖动落位解决）。具体时长与位移只能在手机上凭手感判断，按约 250 毫秒、8vp 起步，装到手机上给用户试后再调。

**排期：** 排在 D15 之后（D15 同改 `TodayPage.ets` 的列表与行）。

**执行约定：** 同 D1。动效只能真机看，装机须用户授权；不加按 `.ets` 文本匹配实现细节的测试。

---

### Task 1: 判断函数

- [ ] **先失败**：`rowSetChanged([], ['a'])` 为假（首次加载）；`(['a','b'], ['a','b','c'])` 为真（新增）；`(['a','b','c'], ['a','c'])` 为真（归档或删除）；`(['a','b'], ['b','a'])` 为假（只换顺序）；`(['a'], ['a'])` 为假。运行 → FAIL；实现 → PASS，提交。

### Task 2: 今日页接入

- [ ] `Motion.ets` 新增 `rowEnterExitEffect()`；今日页日课行的 `ListItem` 挂 `.transition(rowEnterExitEffect())`。
- [ ] `reload()` 按上面的规则决定是否 `animateTo`；减少动效时直接赋值。
- [ ] 核对与已有动效互不干扰：记录后行收紧（D1）、拖动落位（D14）、左滑收回、从编辑页返回时导航转场（新行的淡入若被转场盖住，改为在页面重新显示后再赋值，以真机为准）。
- [ ] `scripts/check.ps1`（看清两次 BUILD SUCCESSFUL），提交 `git commit -m "今日页日课行增减加过渡：新行淡入轻移，移走的行淡出、下方补位"`。

### Task 3: 文档

- [ ] `docs/product.md` 动效一条（“保存成功时记数圈依次填实……”）补上“新增、归档、删除日课时行淡入或淡出、下方补位（约0.25秒）”。`docs/work.md` 删除“日课行增减、归档、排序没有过渡”一条。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 4: 真机

- [ ] （先请用户授权安装）用户亲手试：新建一项日课后回到今日、左滑归档一项、在编辑页删除一项后返回；时长与位移按用户感觉调整；开启系统“减少动效”时直接变化。

## 自查

- 是否播放只由纯函数判断，有测试；动效参数只定义在 `Motion.ets` 与 `Theme.ets` 一处。
- 不影响数据与读屏。
