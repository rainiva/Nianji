# 原生问题反馈 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置里的“问题反馈”从内嵌飞书表单改为念迹自己的表单（文字、选填联系方式、至多 3 张截图、版本号），经用户自建的阿里云函数计算存入 OSS，再以带附件的邮件发到开发者的 QQ 邮箱，微信里的“QQ 邮箱提醒”负责通知。

**Architecture:** App 端三块，各管一件事：`presentation/Feedback.ts` 定义限制、草稿校验、请求体和结果文案（纯函数，Node 上测）；`infrastructure/ShotCompressor.ets` 把相册图片压成 JPEG；`infrastructure/FeedbackSender.ets` 是全应用唯一发网络请求的地方，提交地址也只写在这里。页面 `pages/settings/FeedbackPage.ets` 只做薄适配。服务端 `server/feedback/` 里，`handler.mjs` 是可注入依赖的纯处理逻辑（Node 上测），`aliyun.mjs` 接 OSS 与 SMTP。顺序是先存 OSS 再发邮件：邮件失败时返回 503，让用户重试，已存的那份不删。

**Tech Stack:** ArkTS / HarmonyOS API 26（`@kit.NetworkKit` http、`@kit.ImageKit`、`@kit.MediaLibraryKit` PhotoViewPicker、`@kit.CoreFileKit`），TypeScript（presentation，Node 直接测），Node.js 20 ESM（服务端），`node --test`，设备 UiTest；阿里云函数计算 3.0（HTTP 触发器）、OSS、邮件推送（SMTP）。

**规则来源：** [产品规划 · 设置 · 关于](../../product.md#设置)（2026-11-21 用户选定）与 [ADR-031](../../technical-design.md#重要决策)。本计划只是过程记录，规则以这两处为准。

**用户已确认（2026-11-21）：** 改“只联网打开飞书表单”的硬约束；截图附件这一版就做；每张图压缩到长边约 2000 像素、JPEG 质量约 85，压缩后单张上限 2 MB，一次提交总共 6 MB，服务端按同样的上限拒收。最多 3 张、每张不超过 2 MB，总量自然不超过 6 MB，所以不另设总量常量和检查。

**两项平台限制已查（2026-11-21，官方文档）：**
- 函数计算 HTTP 触发器同步调用的请求体上限 32 MB，Headers 8 KB（[HTTP 触发器概述](https://www.alibabacloud.com/help/zh/functioncompute/http-triggers-overview)）。6 MB 图片经 base64 约 8 MB，够用。
- 邮件推送只有 **SMTP** 方式能带附件，控制台和 API 都不行；单封邮件（含编码后的附件）上限 15 MB，官方建议附件按 8 MB 准备（[产品和业务限制](https://help.aliyun.com/document_detail/29419.html)）。6 MB 在建议范围内，所以截图直接作附件，不用改成链接。

**计划里替用户先定、用户已于 2026-11-21 确认的几处：**
1. 反馈内容最多 2000 字，联系方式最多 100 字。
2. 服务端限频：同一来源 IP 每天 5 条，全站每天 100 条。来源 IP 只存加盐哈希，不存原值。
3. 邮件发送失败时返回 503，页面提示“服务器暂时出错，请稍后再试”；用户重试会在 OSS 多存一份，开发者可能收到重复邮件，这个可以接受。
4. 服务端新增两个第三方依赖（AGENTS“新增第三方依赖先经用户确认”）：`ali-oss`（阿里云官方 OSS SDK）和 `nodemailer`（通用的 SMTP 库，邮件推送只能走 SMTP 才能带附件）。不加它们就得自己实现 OSS 签名和 SMTP 协议，风险更大。
5. 反馈页的外观先出设计稿（Task 2），用户选定后再写页面。

**开工前用户要准备（Task 0）：** 发信域名和反馈接口地址；QQ 邮箱，并在微信里打开“QQ 邮箱提醒”；邮件推送的发信地址与 SMTP 密码；函数计算服务、OSS 桶，以及让函数能写这个桶的角色。所有密钥只放在函数的环境变量里，不进仓库，也不进安装包。

**不做：** 离开页面后保留草稿；提交排队、离线后自动重发；附带设备型号或系统版本（产品规定只带版本号）；开发者在 App 里回复反馈。

**提交注意：** 提交钩子在工作区有未暂存修改或未跟踪文件时拒绝提交（README“常用命令”）。开工时工作区若还有别的未提交改动，先请用户处理，不要为了提交而暂存别人的改动。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/Feedback.ts` | 重写：限制常量、草稿类型、`draftProblem`、`feedbackBody`、`sendOutcome`、`feedbackMessage`、`hasUnsent`、`fitWithin`。去掉飞书地址与 `isFeedbackHost` |
| `entry/src/main/ets/infrastructure/ShotCompressor.ets` | 新建：读相册 URI，按长边缩放，编码成 JPEG，返回字节数与 base64 |
| `entry/src/main/ets/infrastructure/FeedbackSender.ets` | 新建：唯一引用网络接口的文件；`FEEDBACK_ENDPOINT` 与 `sendFeedback(body)` |
| `entry/src/main/ets/pages/settings/FeedbackPage.ets` | 重写：原生表单、选图、发送、离开前确认；不再用 `Web` |
| `entry/src/main/ets/pages/settings/SettingsPage.ets` | 问题反馈一行的说明小字改为“联网发送给开发者” |
| `entry/src/main/ets/pages/settings/AboutPage.ets` | 隐私说明改为新去向 |
| `server/feedback/limits.mjs` | 服务端的限制常量（与 App 端由测试核对一致） |
| `server/feedback/handler.mjs` | 解析、校验、限频、存储、发信的编排；依赖全部注入 |
| `server/feedback/aliyun.mjs` | 真实依赖：OSS 存取、限频计数、SMTP 发信、函数入口 `handler` |
| `server/feedback/package.json` | 服务端依赖与 ESM 声明 |
| `tests/presentation-feedback.test.mjs` | 重写：App 端纯函数 |
| `tests/feedback-server.test.mjs` | 新建：服务端处理逻辑 |
| `tests/feedback-limits.test.mjs` | 新建：App 与服务端的限制一致 |
| `tests/feedback-boundary.test.mjs` | 改写：联网边界 |
| `entry/src/ohosTest/ets/test/SettingsUi.test.ets` | 改写反馈用例 |
| `scripts/impact-map.mjs` | 登记新源文件与改名的用例 |
| `docs/design/feedback.html`、`docs/design/index.html` | 反馈页设计稿 |
| `docs/technical-design.md`、`docs/work.md`、`README.md` | 模块地图、ADR-031 补充、工作清单、部署命令 |

---

### Task 0: 用户准备云端资源（用户做，开发方核对）

**Files:** 无代码改动。

- [x] **Step 1：请用户提供并确认以下各项**（密钥不要发在对话里，只说“已配好”）。2026-11-21 用户给出：接口 `https://feedback.toolminds.cc/v1/feedback`（自定义域名待 Task 7 绑定），华东1（杭州），OSS 桶 `nianji-feedback`，发信地址 `feedback@mail.toolminds.cc`；收件为已绑定微信“QQ 邮箱提醒”的 QQ 邮箱：
  - 反馈接口地址，形如 `https://feedback.<备案域名>/v1/feedback`。要绑定函数计算的自定义域名并开 HTTPS。
  - 收件 QQ 邮箱；微信里已打开“QQ 邮箱提醒”。
  - 邮件推送：发信域名已通过验证，发信地址形如 `feedback@<备案域名>`，已设 SMTP 密码。
  - OSS 桶（私有读写，和函数同地域），以及函数的服务角色有该桶 `oss:PutObject`、`oss:GetObject` 权限。
  - 2026-11-21 更正：接口域名改为 `https://feedback.ibooks.cc/v1/feedback`——用户说明只有 `ibooks.cc` 已 ICP 备案，`toolminds.cc` 未备案；地域、OSS 桶与发信地址不变。
- [x] **Step 2：核对函数计算 3.0 HTTP 触发器的事件格式**。读官方文档“HTTP 触发器调用函数”（[链接](https://help.aliyun.com/zh/functioncompute/fc/user-guide/http-trigger-invoking-function-1)），确认这四项：`event` 是 JSON 字符串（或 Buffer）；包含 `body`、`isBase64Encoded`、`headers`、`requestContext.http.method` 与 `requestContext.http.sourceIp`；返回 `{ statusCode, headers, body }`；Node.js 20 运行时可以用 `.mjs` 作入口。Task 4 的 `parseEvent` 按这里的结论写；与本计划的假设不同时，按文档改并在提交说明里写明。（2026-11-21 核对：`event` 为 Buffer，内容是 JSON 结构；上述字段均在；响应结构一致；`context.credentials` 含 `accessKeyId`、`accessKeySecret`、`securityToken`。见[请求处理程序](https://help.aliyun.com/zh/functioncompute/request-handlers)。）
- [x] **Step 3：用户确认上面“替用户先定的几处”**，含两个第三方依赖（2026-11-21）。

### Task 1: App 端反馈规则（presentation）

**Files:**
- Modify: `entry/src/main/ets/presentation/Feedback.ts`（整份替换）
- Test: `tests/presentation-feedback.test.mjs`（整份替换）

- [x] **Step 1：写失败的测试**，整份替换 `tests/presentation-feedback.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDBACK_LIMITS, draftProblem, feedbackBody, sendOutcome, feedbackMessage, hasUnsent, fitWithin
} from '../entry/src/main/ets/presentation/Feedback.ts';

const shot = (bytes) => ({ bytes, base64: 'QUJD' });
const draft = (changes = {}) => ({ text: '保存后没有震动', contact: '', shots: [], ...changes });

test('a draft needs non-blank text and stays within every limit', () => {
  assert.equal(draftProblem(draft()), null);
  assert.equal(draftProblem(draft({ text: ' \n ' })), 'TEXT_EMPTY');
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars) })), null);
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars + 1) })), 'TEXT_TOO_LONG');
  assert.equal(draftProblem(draft({ contact: 'a'.repeat(FEEDBACK_LIMITS.maxContactChars + 1) })), 'CONTACT_TOO_LONG');
  assert.equal(draftProblem(draft({ shots: [shot(1), shot(1), shot(1), shot(1)] })), 'TOO_MANY_SHOTS');
  assert.equal(draftProblem(draft({ shots: [shot(FEEDBACK_LIMITS.maxShotBytes + 1)] })), 'SHOT_TOO_LARGE');
  const max = FEEDBACK_LIMITS.maxShotBytes;
  assert.equal(draftProblem(draft({ shots: [shot(max), shot(max), shot(max)] })), null);
});

test('the request body carries only the text, contact, shots and version', () => {
  const body = JSON.parse(feedbackBody(draft({ text: '  文字  ', contact: ' 微信 abc ', shots: [shot(3)] }), '1.2.0'));
  assert.deepEqual(body, { version: '1.2.0', text: '文字', contact: '微信 abc', shots: ['QUJD'] });
});

test('HTTP results map to what the page can tell the user', () => {
  assert.equal(sendOutcome(200), 'OK');
  assert.equal(sendOutcome(201), 'OK');
  assert.equal(sendOutcome(null), 'OFFLINE');
  assert.equal(sendOutcome(429), 'RATE_LIMITED');
  for (const status of [400, 413, 415]) assert.equal(sendOutcome(status), 'REJECTED');
  for (const status of [500, 502, 503, 404]) assert.equal(sendOutcome(status), 'SERVER');
});

test('every failure message says the filled content is kept', () => {
  assert.equal(feedbackMessage('OK'), '已收到，谢谢');
  for (const outcome of ['OFFLINE', 'RATE_LIMITED', 'REJECTED', 'SERVER']) {
    assert.match(feedbackMessage(outcome), /，已填的内容还在$/, outcome);
  }
  assert.equal(feedbackMessage('TEXT_EMPTY'), '先写下反馈内容');
  assert.equal(feedbackMessage('SHOT_TOO_LARGE'), '这张图太大或无法读取，请换一张');
});

test('leaving asks first only when something was filled', () => {
  assert.equal(hasUnsent(draft({ text: ' ' })), false);
  assert.equal(hasUnsent(draft()), true);
  assert.equal(hasUnsent(draft({ text: '', contact: 'x' })), true);
  assert.equal(hasUnsent(draft({ text: '', shots: [shot(1)] })), true);
});

test('scaling keeps the aspect ratio and never enlarges', () => {
  assert.deepEqual(fitWithin(1260, 2800, 2000), { width: 900, height: 2000 });
  assert.deepEqual(fitWithin(2800, 1260, 2000), { width: 2000, height: 900 });
  assert.deepEqual(fitWithin(800, 600, 2000), { width: 800, height: 600 });
});
```

- [x] **Step 2：运行确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/presentation-feedback.test.mjs`
Expected: FAIL，`FEEDBACK_LIMITS` 等导出不存在。

- [x] **Step 3：写实现**，整份替换 `entry/src/main/ets/presentation/Feedback.ts`：

```ts
/**
 * 问题反馈的规则（产品“设置 · 关于”，ADR-031）：限制、草稿校验、请求体与给用户看的结果。
 * 只带用户填写的内容、所选截图与版本号，不带设备标识。服务端 server/feedback/limits.mjs
 * 与这里的数值由 tests/feedback-limits.test.mjs 核对一致。
 */
import { grouped } from './Format';

export interface FeedbackLimits {
  maxTextChars: number;
  maxContactChars: number;
  maxShots: number;
  shotLongEdge: number;
  shotQuality: number;
  maxShotBytes: number;
}

export const FEEDBACK_LIMITS: FeedbackLimits = {
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: 3,
  shotLongEdge: 2000,
  shotQuality: 85,
  maxShotBytes: 2 * 1024 * 1024,
};

/** 一张已压缩的截图：bytes 是 JPEG 字节数（限额按它算），base64 是要发送的内容。 */
export interface FeedbackShot {
  bytes: number;
  base64: string;
}

export interface FeedbackDraft {
  text: string;
  contact: string;
  shots: FeedbackShot[];
}

export type DraftProblem =
  'TEXT_EMPTY' | 'TEXT_TOO_LONG' | 'CONTACT_TOO_LONG' | 'TOO_MANY_SHOTS' | 'SHOT_TOO_LARGE';
export type SendOutcome = 'OK' | 'OFFLINE' | 'RATE_LIMITED' | 'REJECTED' | 'SERVER';

export function draftProblem(draft: FeedbackDraft): DraftProblem | null {
  const text = draft.text.trim();
  if (text.length === 0) return 'TEXT_EMPTY';
  if (text.length > FEEDBACK_LIMITS.maxTextChars) return 'TEXT_TOO_LONG';
  if (draft.contact.trim().length > FEEDBACK_LIMITS.maxContactChars) return 'CONTACT_TOO_LONG';
  if (draft.shots.length > FEEDBACK_LIMITS.maxShots) return 'TOO_MANY_SHOTS';
  return draft.shots.some((shot: FeedbackShot): boolean => shot.bytes > FEEDBACK_LIMITS.maxShotBytes)
    ? 'SHOT_TOO_LARGE' : null;
}

interface FeedbackPayload {
  version: string;
  text: string;
  contact: string;
  shots: string[];
}

/** 调用前须已通过 draftProblem。 */
export function feedbackBody(draft: FeedbackDraft, version: string): string {
  const payload: FeedbackPayload = {
    version,
    text: draft.text.trim(),
    contact: draft.contact.trim(),
    shots: draft.shots.map((shot: FeedbackShot): string => shot.base64),
  };
  return JSON.stringify(payload);
}

/** status 为 null 表示请求没有到达服务器（没网、超时、证书错误）。 */
export function sendOutcome(status: number | null): SendOutcome {
  if (status === null) return 'OFFLINE';
  if (status === 200 || status === 201) return 'OK';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 400 || status === 413 || status === 415) return 'REJECTED';
  return 'SERVER';
}

const KEPT: string = '，已填的内容还在';

export function feedbackMessage(reason: DraftProblem | SendOutcome): string {
  switch (reason) {
    case 'TEXT_EMPTY': return '先写下反馈内容';
    case 'TEXT_TOO_LONG': return `反馈内容最多 ${grouped(FEEDBACK_LIMITS.maxTextChars)} 字`;
    case 'CONTACT_TOO_LONG': return `联系方式最多 ${FEEDBACK_LIMITS.maxContactChars} 字`;
    case 'TOO_MANY_SHOTS': return `最多附 ${FEEDBACK_LIMITS.maxShots} 张截图`;
    case 'SHOT_TOO_LARGE': return '这张图太大或无法读取，请换一张';
    case 'OK': return '已收到，谢谢';
    case 'OFFLINE': return `没有发出去，请检查网络后再试${KEPT}`;
    case 'RATE_LIMITED': return `今天发送的次数太多了，请明天再试${KEPT}`;
    case 'REJECTED': return `服务器没有接收这条反馈，请检查截图后再试${KEPT}`;
    default: return `服务器暂时出错，请稍后再试${KEPT}`;
  }
}

export function hasUnsent(draft: FeedbackDraft): boolean {
  return draft.text.trim().length > 0 || draft.contact.trim().length > 0 || draft.shots.length > 0;
}

export interface PixelSize {
  width: number;
  height: number;
}

/** 按长边缩到 longEdge 以内，保持比例，不放大。 */
export function fitWithin(width: number, height: number, longEdge: number): PixelSize {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
```

> `grouped` 是 `presentation/Format.ts` 现有的千分位函数（`Errors.ts` 已在用）；改前先读一下它的签名。

- [x] **Step 4：运行确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/presentation-feedback.test.mjs`
Expected: PASS，6 个测试。此时 `FeedbackPage.ets` 仍引用已删掉的 `feedbackUrl`，编译会失败；Task 5 重写页面后恢复。Task 1 到 5 连续做完再提交。

### Task 2: 反馈页设计稿（用户选定后才写页面）

**Files:**
- Create: `docs/design/feedback.html`
- Modify: `docs/design/index.html`（加入口）

- [x] **Step 1：读规范**：`docs/design/README.md`（颜色、字号、组件、按下反馈、字段提示），以及现有设计稿的写法（如 `docs/design/settings.html`、`about.html`，共用 `design.css` 与 `theme.js`）。改外观前先看 `git log -- docs/design/` 里相关的调整记录。
- [x] **Step 2：画四个状态，浅色、深色各一份**：空表单；填了文字和 2 张截图；发送失败（失败条，内容保留）；离开时的确认行“放弃这条反馈？”（`ConfirmActions`）。元素：页头返回加“问题反馈”；页头下引导语“用着不顺手、遇到问题，或有什么建议，都可以写在这里。开发者每条都会看。”；多行“反馈内容”（占位“写下问题或建议；出错的话，说说在哪一页、做了什么”）；联系方式单行（占位“想收到回复可留邮箱或微信号”）；截图一行（缩略图带移除按钮，加一个“＋ 添加”格，满 3 张后隐藏，旁注“截图会原样发送，可能含你的修习记录”）；底部注明“发送时仅附上版本号 x.y.z”；通栏实心主按钮“发送”（发送中显示“正在发送…”）。
- [x] **Step 3：请用户看稿选定**（UI 讨论方式：给出看法、设计稿和选项）。选定后，把新组件或新用法写进 `docs/design/README.md`，再继续 Task 5。

### Task 3: 服务端限制常量与一致性测试

**Files:**
- Create: `server/feedback/limits.mjs`、`server/feedback/package.json`
- Test: `tests/feedback-limits.test.mjs`

- [x] **Step 1：写失败的测试** `tests/feedback-limits.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { FEEDBACK_LIMITS } from '../entry/src/main/ets/presentation/Feedback.ts';
import { LIMITS } from '../server/feedback/limits.mjs';

test('server limits match the limits the app enforces', () => {
  for (const key of ['maxTextChars', 'maxContactChars', 'maxShots', 'maxShotBytes']) {
    assert.equal(LIMITS[key], FEEDBACK_LIMITS[key], key);
  }
});

test('the request body cap leaves room for base64 shots plus text', () => {
  assert.ok(LIMITS.maxBodyBytes >= Math.ceil(LIMITS.maxShots * LIMITS.maxShotBytes * 4 / 3) + 64 * 1024);
  assert.ok(LIMITS.maxBodyBytes < 32 * 1024 * 1024); // 函数计算同步请求上限
});
```

- [x] **Step 2：运行确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-limits.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `server/feedback/limits.mjs`。

- [x] **Step 3：写实现** `server/feedback/limits.mjs`：

```js
/** 服务端拒收的边界。前四项须与 App 的 presentation/Feedback.ts 一致（tests/feedback-limits.test.mjs）。 */
export const LIMITS = Object.freeze({
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: 3,
  maxShotBytes: 2 * 1024 * 1024,
  maxBodyBytes: 9 * 1024 * 1024,
  maxVersionChars: 32,
  perIpPerDay: 5,
  allPerDay: 100,
});
```

`server/feedback/package.json`：

```json
{
  "name": "nianji-feedback",
  "private": true,
  "type": "module",
  "main": "aliyun.mjs",
  "engines": { "node": ">=20" },
  "dependencies": {
    "ali-oss": "6.23.0",
    "nodemailer": "6.9.16"
  }
}
```

> 两个版本号在安装前到 npm 上核对：选当前稳定版，发布满两周以上，锁定确切版本。这一步须用户已在 Task 0 Step 3 确认这两个依赖。

- [x] **Step 4：运行确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-limits.test.mjs`
Expected: PASS，2 个测试。

### Task 4: 服务端处理逻辑

**Files:**
- Create: `server/feedback/handler.mjs`
- Test: `tests/feedback-server.test.mjs`

- [x] **Step 1：写失败的测试** `tests/feedback-server.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFeedback, parseEvent } from '../server/feedback/handler.mjs';
import { LIMITS } from '../server/feedback/limits.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const jpeg64 = JPEG.toString('base64');

function fakes({ allow = true, mailFails = false } = {}) {
  const calls = { stored: [], mailed: [], counted: [] };
  return {
    calls,
    deps: {
      now: () => new Date('2026-11-21T08:00:00Z'),
      newId: () => 'id-1',
      ipHash: (ip) => `hash-of-${ip.length}`,
      limiter: { take: async (key) => { calls.counted.push(key); return allow; } },
      store: { save: async (record) => { calls.stored.push(record); } },
      mailer: { send: async (mail) => { if (mailFails) throw new Error('smtp down'); calls.mailed.push(mail); } },
    },
  };
}

const request = (payload, extra = {}) => ({
  method: 'POST', sourceIp: '1.2.3.4', body: Buffer.from(JSON.stringify(payload)), ...extra,
});
const valid = { version: '1.2.0', text: '保存后没有震动', contact: '微信 abc', shots: [jpeg64] };

test('a valid feedback is stored first, then mailed with its shots attached', async () => {
  const { deps, calls } = fakes();
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 201);
  assert.equal(calls.stored.length, 1);
  assert.equal(calls.stored[0].id, 'id-1');
  assert.equal(calls.stored[0].date, '2026-11-21');
  assert.equal(calls.stored[0].ipHash, 'hash-of-7');
  assert.deepEqual(calls.stored[0].shots.map(b => b.equals(JPEG)), [true]);
  assert.equal(calls.mailed.length, 1);
  assert.match(calls.mailed[0].subject, /^念迹反馈 · 1\.2\.0 · 保存后没有震动/);
  assert.match(calls.mailed[0].text, /微信 abc/);
  assert.deepEqual(calls.mailed[0].attachments.map(a => a.filename), ['shot-1.jpg']);
  assert.equal(JSON.stringify(calls.stored[0]).includes('1.2.3.4'), false);
});

test('mail failure answers 503 but keeps the stored copy', async () => {
  const { deps, calls } = fakes({ mailFails: true });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 503);
  assert.equal(calls.stored.length, 1);
});

test('rate limits are checked per IP and for everyone, before storing', async () => {
  const { deps, calls } = fakes({ allow: false });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 429);
  assert.equal(calls.stored.length, 0);
  assert.deepEqual(calls.counted, ['2026-11-21/ip/hash-of-7']);
});

test('bad requests are rejected without storing or counting', async () => {
  const cases = [
    [request(valid, { method: 'GET' }), 405],
    [{ method: 'POST', sourceIp: '1.2.3.4', body: Buffer.from('not json') }, 400],
    [request({ ...valid, text: '  ' }), 400],
    [request({ ...valid, text: '字'.repeat(LIMITS.maxTextChars + 1) }), 400],
    [request({ ...valid, contact: 'a'.repeat(LIMITS.maxContactChars + 1) }), 400],
    [request({ ...valid, version: 'v'.repeat(LIMITS.maxVersionChars + 1) }), 400],
    [request({ ...valid, shots: [jpeg64, jpeg64, jpeg64, jpeg64] }), 400],
    [request({ ...valid, shots: [Buffer.from('GIF89a').toString('base64')] }), 415],
    [request({ ...valid, shots: [Buffer.alloc(LIMITS.maxShotBytes + 1, 0xff).toString('base64')] }), 413],
    [request({ ...valid, extra: 'x' }), 400],
    [{ method: 'POST', sourceIp: '1.2.3.4', body: Buffer.alloc(LIMITS.maxBodyBytes + 1) }, 413],
  ];
  for (const [req, status] of cases) {
    const { deps, calls } = fakes();
    assert.equal((await handleFeedback(req, deps)).statusCode, status);
    assert.equal(calls.stored.length + calls.counted.length, 0);
  }
});

test('parseEvent reads method, source IP and a base64 or plain body', () => {
  const event = Buffer.from(JSON.stringify({
    body: Buffer.from('{"a":1}').toString('base64'), isBase64Encoded: true,
    requestContext: { http: { method: 'POST', sourceIp: '5.6.7.8' } },
  }));
  const parsed = parseEvent(event);
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.sourceIp, '5.6.7.8');
  assert.equal(parsed.body.toString(), '{"a":1}');
  const plain = parseEvent(JSON.stringify({ body: 'hi', isBase64Encoded: false, requestContext: { http: { method: 'POST', sourceIp: 'x' } } }));
  assert.equal(plain.body.toString(), 'hi');
});
```

- [x] **Step 2：运行确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-server.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `server/feedback/handler.mjs`。

- [x] **Step 3：写实现** `server/feedback/handler.mjs`（`parseEvent` 按 Task 0 Step 2 核对的事件格式写；下面是按文档假设的写法）：

```js
import { LIMITS } from './limits.mjs';

const FIELDS = ['version', 'text', 'contact', 'shots'];
const reply = (statusCode, message) => ({
  statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ message }),
});

/** 函数计算 HTTP 触发器事件 → { method, sourceIp, body: Buffer }。 */
export function parseEvent(event) {
  const data = JSON.parse(Buffer.isBuffer(event) ? event.toString('utf8') : event);
  const raw = data.body ?? '';
  return {
    method: data.requestContext?.http?.method ?? '',
    sourceIp: data.requestContext?.http?.sourceIp ?? '',
    body: Buffer.from(raw, data.isBase64Encoded ? 'base64' : 'utf8'),
  };
}

const isJpeg = (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isText = (value, max, allowEmpty) =>
  typeof value === 'string' && value.trim().length <= max && (allowEmpty || value.trim().length > 0);

/** 返回 { status } 表示拒收，否则返回清洗后的反馈。 */
function validate(body) {
  if (body.length > LIMITS.maxBodyBytes) return { status: 413 };
  let payload;
  try { payload = JSON.parse(body.toString('utf8')); } catch { return { status: 400 }; }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400 };
  const keys = Object.keys(payload);
  if (keys.length !== FIELDS.length || !FIELDS.every(key => keys.includes(key))) return { status: 400 };
  const { version, text, contact, shots } = payload;
  if (!isText(version, LIMITS.maxVersionChars, false) || !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true)) return { status: 400 };
  if (!Array.isArray(shots) || shots.length > LIMITS.maxShots || !shots.every(s => typeof s === 'string')) {
    return { status: 400 };
  }
  const images = shots.map(s => Buffer.from(s, 'base64'));
  if (images.some(image => image.length > LIMITS.maxShotBytes)) return { status: 413 };
  if (!images.every(isJpeg)) return { status: 415 };
  return { version: version.trim(), text: text.trim(), contact: contact.trim(), shots: images };
}

function mailOf(record) {
  const firstLine = record.text.split('\n')[0].slice(0, 30);
  return {
    subject: `念迹反馈 · ${record.version} · ${firstLine}`,
    text: [record.text, '', `联系方式：${record.contact || '（未填）'}`, `版本：${record.version}`,
      `编号：${record.date}/${record.id}`].join('\n'),
    attachments: record.shots.map((content, index) => ({
      filename: `shot-${index + 1}.jpg`, content, contentType: 'image/jpeg',
    })),
  };
}

/**
 * 处理一次提交。deps: now、newId、ipHash、limiter.take(key) → 是否放行、store.save(record)、mailer.send(mail)。
 * 先限频，再存 OSS，最后发信；发信失败返回 503，已存的不删。
 */
export async function handleFeedback(request, deps) {
  if (request.method !== 'POST') return reply(405, 'POST only');
  const checked = validate(request.body);
  if (checked.status) return reply(checked.status, 'rejected');
  const now = deps.now();
  const date = now.toISOString().slice(0, 10);
  const ipHash = deps.ipHash(request.sourceIp);
  if (!(await deps.limiter.take(`${date}/ip/${ipHash}`)) || !(await deps.limiter.take(`${date}/all`))) {
    return reply(429, 'too many');
  }
  const record = { id: deps.newId(), date, receivedAt: now.toISOString(), ipHash, ...checked };
  await deps.store.save(record);
  try {
    await deps.mailer.send(mailOf(record));
  } catch (error) {
    console.error(`feedback ${date}/${record.id} stored but mail failed:`, error);
    return reply(503, 'stored, mail failed');
  }
  return reply(201, 'ok');
}
```

> 限频测试里 `allow: false` 时，第一个 key 就被拒，所以 `counted` 只有 IP 那一项；`||` 的短路保证不会再去占全站名额。

- [x] **Step 4：运行确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-server.test.mjs tests/feedback-limits.test.mjs`
Expected: PASS，7 个测试。

### Task 5: App 端截图压缩、发送与页面

**Files:**
- Create: `entry/src/main/ets/infrastructure/ShotCompressor.ets`、`entry/src/main/ets/infrastructure/FeedbackSender.ets`
- Modify: `entry/src/main/ets/pages/settings/FeedbackPage.ets`（整份替换）、`SettingsPage.ets:303`、`AboutPage.ets:56`
- Test: `tests/feedback-boundary.test.mjs`（整份替换）

- [x] **Step 1：先改边界测试（会失败）**，整份替换 `tests/feedback-boundary.test.mjs`：

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../entry/src/main/', import.meta.url);
const sender = 'infrastructure/FeedbackSender.ets';
const NETWORK = /@kit\.NetworkKit|@ohos\.net\.|@kit\.RemoteCommunicationKit|@hms\.collaboration\.rcp|@kit\.ArkWeb|@ohos\.web\.webview|\bWeb\s*\(/;

function permissionViolations(names) {
  // Fail closed: any new permission needs review, including new network permission names.
  const allowed = new Set(['ohos.permission.INTERNET', 'ohos.permission.VIBRATE', 'ohos.permission.DETECT_GESTURE']);
  return names.filter(name => !allowed.has(name));
}

/** 只有发送器能碰网络接口；任何文件都不能内嵌网页；网址字面量只出现在发送器里。 */
export function networkViolations(files) {
  return files.flatMap(([name, source]) => {
    const problems = [];
    if (name !== sender && NETWORK.test(source)) problems.push(`${name}: network API`);
    if (/@kit\.ArkWeb|@ohos\.web\.webview|\bWeb\s*\(/.test(source)) problems.push(`${name}: Web component`);
    if (name !== sender && /\bhttps?:\/\//i.test(source)) problems.push(`${name}: URL literal`);
    return problems;
  });
}

function sources(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return sources(path, base);
    return /\.(ets|ts)$/.test(item.name)
      ? [[relative(base, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')]] : [];
  });
}

test('INTERNET is present and no other network permission is allowed', () => {
  const module = JSON.parse(readFileSync(new URL('module.json5', root), 'utf8')).module;
  const names = module.requestPermissions.map(permission => permission.name);
  assert.equal(names.filter(name => name === 'ohos.permission.INTERNET').length, 1);
  assert.deepEqual(permissionViolations(names), []);
});

test('only FeedbackSender touches the network, and it posts to one HTTPS address', () => {
  const files = sources(fileURLToPath(new URL('ets/', root)));
  const own = files.find(([name]) => name === sender);
  assert.ok(own, 'FeedbackSender exists');
  assert.deepEqual(networkViolations(files), []);
  const urls = own[1].match(/https?:\/\/[^'"`\s]+/g) ?? [];
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/[a-z0-9.-]+\/v1\/feedback$/);
  assert.equal(/RequestMethod\.GET|\.get\(/.test(own[1]), false);
});

test('network guard rejects permissions, network use, web views and URLs elsewhere', () => {
  assert.deepEqual(permissionViolations(['ohos.permission.GET_NETWORK_INFO']), ['ohos.permission.GET_NETWORK_INFO']);
  for (const source of ["import { http } from '@kit.NetworkKit';", "import http from '@ohos.net.http';",
    "import { rcp } from '@kit.RemoteCommunicationKit';"]) {
    assert.deepEqual(networkViolations([['pages/Other.ets', source]]), ['pages/Other.ets: network API']);
    assert.deepEqual(networkViolations([[sender, source]]), []);
  }
  assert.deepEqual(networkViolations([[sender, 'Web ({ src: url })']]), [`${sender}: Web component`]);
  assert.deepEqual(networkViolations([['presentation/X.ts', "const u = 'https://a.cn';"]]), ['presentation/X.ts: URL literal']);
});
```

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-boundary.test.mjs`
Expected: FAIL（`FeedbackSender` 不存在；`FeedbackPage.ets` 还在用 `Web`）。

- [x] **Step 2：写截图压缩** `entry/src/main/ets/infrastructure/ShotCompressor.ets`：

```ts
import { image } from '@kit.ImageKit';
import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { FEEDBACK_LIMITS, FeedbackShot, fitWithin, PixelSize } from '../presentation/Feedback';

/** 把相册里选中的图片缩到长边上限以内，编码为 JPEG。读不出或解码失败时抛错，由页面提示换一张。 */
export async function compressShot(uri: string): Promise<FeedbackShot> {
  const file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
  const source = image.createImageSource(file.fd);
  try {
    const info = await source.getImageInfo();
    const size: PixelSize = fitWithin(info.size.width, info.size.height, FEEDBACK_LIMITS.shotLongEdge);
    const pixels = await source.createPixelMap({ desiredSize: { width: size.width, height: size.height } });
    const packer = image.createImagePacker();
    try {
      const data: ArrayBuffer = await packer.packToData(pixels, { format: 'image/jpeg', quality: FEEDBACK_LIMITS.shotQuality });
      return { bytes: data.byteLength, base64: new util.Base64Helper().encodeToStringSync(new Uint8Array(data)) };
    } finally {
      await packer.release();
      await pixels.release();
    }
  } finally {
    await source.release();
    fileIo.closeSync(file);
  }
}
```

> 写之前在 API 26 文档里核对 `ImagePacker.packToData`、`createPixelMap` 的 `desiredSize` 和 `Base64Helper.encodeToStringSync` 的签名；与上面不同时按文档改。

- [x] **Step 3：写发送器** `entry/src/main/ets/infrastructure/FeedbackSender.ets`（地址用 Task 0 用户给的那一个替换 `feedback.example.cn`）：

```ts
import { http } from '@kit.NetworkKit';

/** 念迹唯一的联网地址（ADR-031）。只发 POST，不跟随其他网址。 */
const FEEDBACK_ENDPOINT: string = 'https://feedback.example.cn/v1/feedback';
const CONNECT_TIMEOUT_MS: number = 15000;
const READ_TIMEOUT_MS: number = 60000;

/** 返回服务器的 HTTP 状态码；请求没有到达服务器（没网、超时、证书错误）时返回 null，由页面提示检查网络。 */
export async function sendFeedback(body: string): Promise<number | null> {
  const request = http.createHttp();
  try {
    const response = await request.request(FEEDBACK_ENDPOINT, {
      method: http.RequestMethod.POST,
      header: { 'Content-Type': 'application/json; charset=utf-8' },
      extraData: body,
      expectDataType: http.HttpDataType.STRING,
      connectTimeout: CONNECT_TIMEOUT_MS,
      readTimeout: READ_TIMEOUT_MS,
    });
    return response.responseCode;
  } catch (error) {
    console.warn(`feedback not delivered: ${(error as Error).message}`);
    return null;
  } finally {
    request.destroy();
  }
}
```

- [x] **Step 4：重写页面** `entry/src/main/ets/pages/settings/FeedbackPage.ets`。结构如下，具体间距、字号与组件以 Task 2 选定的设计稿为准，只用 `Theme.ets` 常量与 `FormParts` 现有组件：

```ts
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { bundleManager } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  draftProblem, feedbackBody, feedbackMessage, FEEDBACK_LIMITS, FeedbackDraft, FeedbackShot, hasUnsent, sendOutcome
} from '../../presentation/Feedback';
import { compressShot } from '../../infrastructure/ShotCompressor';
import { sendFeedback } from '../../infrastructure/FeedbackSender';
import { ConfirmActions, FieldNote, LoadFailure } from '../form/FormParts';
import { appearEffect } from '../Motion';
import { Icon, ICON_BACK } from '../Icon';
import { FS_BODY, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, RADIUS_FIELD, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT } from '../Theme';

interface ShownShot {
  uri: string;      // 只用于显示缩略图
  shot: FeedbackShot;
}

@ComponentV2
export struct FeedbackPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local text: string = '';
  @Local contact: string = '';
  @Local shots: ShownShot[] = [];
  @Local version: string = '';
  @Local sending: boolean = false;
  @Local note: string | null = null;      // 校验与选图提示，FieldNote
  @Local failure: string | null = null;   // 发送失败，LoadFailure（带重试）
  @Local done: string | null = null;      // “已收到，谢谢”
  @Local confirmingLeave: boolean = false;

  aboutToAppear(): void {
    this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
  }

  private draft(): FeedbackDraft {
    return { text: this.text, contact: this.contact, shots: this.shots.map((s: ShownShot): FeedbackShot => s.shot) };
  }

  private async pickShots(): Promise<void> {
    const room = FEEDBACK_LIMITS.maxShots - this.shots.length;
    if (room <= 0) return;
    const options = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = room;
    const result = await new photoAccessHelper.PhotoViewPicker().select(options);
    for (const uri of result.photoUris) {
      try {
        const shot = await compressShot(uri);
        if (shot.bytes > FEEDBACK_LIMITS.maxShotBytes) { this.note = feedbackMessage('SHOT_TOO_LARGE'); continue; }
        this.shots = this.shots.concat([{ uri, shot }]);
      } catch (error) {
        this.note = feedbackMessage('SHOT_TOO_LARGE');
      }
    }
  }

  private async send(): Promise<void> {
    if (this.sending) return;
    const problem = draftProblem(this.draft());
    if (problem !== null) { this.note = feedbackMessage(problem); return; }
    this.note = null;
    this.failure = null;
    this.sending = true;
    const outcome = sendOutcome(await sendFeedback(feedbackBody(this.draft(), this.version)));
    this.sending = false;
    if (outcome === 'OK') {
      this.text = '';
      this.contact = '';
      this.shots = [];
      this.done = feedbackMessage('OK');
    } else {
      this.failure = feedbackMessage(outcome);
    }
  }

  private back(): void {
    if (!this.sending && hasUnsent(this.draft())) { this.confirmingLeave = true; return; }
    this.stack.pop('back');
  }

  build() {
    NavDestination() {
      Column() {
        // 页头：与原页相同的返回按钮（id feedback-back）与标题（id feedback-title）
        // 结果：done 非空时显示 Text(this.done).id('feedback-done')，带 appearEffect()
        // 失败：LoadFailure({ message: this.failure, retryId: 'feedback-retry', onRetry: () => this.send() })
        // 正文：TextArea({ text: this.text, placeholder: '写下问题或建议；出错的话，说说在哪一页、做了什么' }).id('feedback-text')
        //        .onChange((v: string) => { this.text = v; this.done = null; })
        // 联系方式：TextInput({ text: this.contact, placeholder: '想收到回复可留邮箱或微信号' }).id('feedback-contact')
        // 截图行：ForEach(this.shots) → Image(item.uri) 缩略图 + 移除按钮（id feedback-shot-remove-<序号>，
        //        读屏“移除第 N 张截图”）；shots.length < maxShots 时显示“＋ 添加”（id feedback-add-shot，读屏“添加截图”）→ pickShots()
        //        旁注 '截图会原样发送，可能含你的修习记录'
        // FieldNote({ text: this.note, tone: 'ERROR' })（tone 取值以 FormParts 的 NoteTone 为准）
        // 版本说明：Text(`发送时仅附上版本号 ${this.version}`).id('feedback-version')
        // 离开确认：confirmingLeave 时 Text('放弃这条反馈？') + ConfirmActions({ confirmLabel: '放弃',
        //        confirmId: 'feedback-leave-confirm', cancelId: 'feedback-leave-cancel', danger: true,
        //        onConfirm: () => this.stack.pop('back'), onCancel: () => { this.confirmingLeave = false; } })
        // 发送：通栏实心主按钮 id feedback-send，文字 sending ? '正在发送…' : '发送'，sending 时不响应重复点击
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onBackPressed((): boolean => { this.back(); return true; })
  }
}
```

> `build()` 里的注释列出必须有的元素、id 和行为。执行者按设计稿把它们写成真正的组件，不要把注释留在代码里；大字号（约 1.75 倍起）下的排列遵守产品“状态与无障碍”。

- [x] **Step 5：改两处文案**
  - `SettingsPage.ets:303`：`note: '联网打开飞书表单'` → `note: '联网发送给开发者'`。
  - `AboutPage.ets:56`：隐私句改为 `'“问题反馈”会联网，把你填写的内容、所选截图和版本号发到念迹的服务器，再以邮件转给开发者，不附带任何设备标识。'`（与产品规划的隐私说明一致）。

- [x] **Step 6：运行电脑端检查**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/feedback-boundary.test.mjs tests/presentation-feedback.test.mjs tests/layering.test.mjs`
Expected: PASS。

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected`
Expected: 选中的电脑端测试与编译全部通过。编译报 ArkTS 类型错误时按报错改，不要放宽类型。

### Task 6: 设备用例与对照表

**Files:**
- Modify: `entry/src/ohosTest/ets/test/SettingsUi.test.ets:386-396`、`scripts/impact-map.mjs`

- [x] **Step 1：改写设备用例**，替换 `feedbackOpensAndReturnsToSettings`。用例不联网、不发送：

```ts
    it('feedbackFormChecksTextAndAsksBeforeLeaving', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-feedback')).click();
      expect(await (await byId(driver, 'feedback-title')).getText()).assertEqual('问题反馈');
      expect((await (await byId(driver, 'feedback-version')).getText()).startsWith('发送时仅附上版本号 ')).assertTrue();
      // 空文字点发送：只提示，不发请求。
      await (await byId(driver, 'feedback-send')).click();
      await driver.waitForComponent(ON.text('先写下反馈内容'), 2000);
      // 填了内容再返回：先确认；取消后内容仍在。
      await (await byId(driver, 'feedback-text')).inputText('测试');
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await (await byId(driver, 'feedback-leave-cancel')).click();
      expect(await (await byId(driver, 'feedback-text')).getText()).assertEqual('测试');
      // 确认放弃后回到设置。
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await (await byId(driver, 'feedback-leave-confirm')).click();
      await gone(driver, ON.id('feedback-title'));
      await settingsField(driver, 'settings-feedback');
    });
```

> `byId`、`gone`、`settingsField`、`openSettings` 是该文件现有的辅助函数；`waitForComponent` 的写法以文件里现有用例为准。

- [x] **Step 2：更新对照表** `scripts/impact-map.mjs`：
  - 第 134 行用例 id 改为 `SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving`，`screens` 不变。
  - `SCREENS.feedback` 不变（页面文件同名）。
  - 在第 148 行附近的“源文件 → 用例”映射里加上 `entry/src/main/ets/infrastructure/ShotCompressor.ets` 和 `entry/src/main/ets/infrastructure/FeedbackSender.ets`，都映射到 `['SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving']`。
  - 新测试 `tests/feedback-server.test.mjs` 映射到 `['server/feedback/**']`，`tests/feedback-limits.test.mjs` 映射到 `['server/feedback/limits.mjs', 'entry/src/main/ets/presentation/Feedback.ts']`，写法参照第 196 行。

- [x] **Step 3：运行判定与电脑端测试**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/affected.test.mjs tests/impact-classify.test.mjs`
Expected: PASS（对照表登记完整）。

Run: `node scripts/affected.mjs`
Expected: 列出 `SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving` 与 `ShotsUi` 的 `feedback`、`settings`、`about` 截图。设备用例与截图在 Task 8 跑。

- [x] **Step 4：提交 Task 1–6**（工作区须只有本计划的改动）

```bash
git add entry/src/main/ets/presentation/Feedback.ts entry/src/main/ets/infrastructure/ShotCompressor.ets entry/src/main/ets/infrastructure/FeedbackSender.ets entry/src/main/ets/pages/settings/FeedbackPage.ets entry/src/main/ets/pages/settings/SettingsPage.ets entry/src/main/ets/pages/settings/AboutPage.ets entry/src/ohosTest/ets/test/SettingsUi.test.ets scripts/impact-map.mjs server/feedback tests/presentation-feedback.test.mjs tests/feedback-boundary.test.mjs tests/feedback-server.test.mjs tests/feedback-limits.test.mjs docs/design
git commit -m "问题反馈改为原生表单：截图压缩后连同文字与版本号发往自建服务器；联网边界收窄到一个发送器"
```

### Task 7: 服务端真实依赖与部署

**Files:**
- Create: `server/feedback/aliyun.mjs`
- Modify: `README.md`（新增“反馈服务”一节，并在“目录”里加 `server/`）

- [x] **Step 1：写真实依赖** `server/feedback/aliyun.mjs`：

```js
import { createHash, randomUUID } from 'node:crypto';
import OSS from 'ali-oss';
import nodemailer from 'nodemailer';
import { handleFeedback, parseEvent } from './handler.mjs';
import { LIMITS } from './limits.mjs';

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`missing env ${name}`);
  return value;
};

let deps = null;
function realDeps(context) {
  if (deps) return deps;
  const credentials = context.credentials; // 函数服务角色的临时凭证
  const oss = new OSS({
    region: env('OSS_REGION'), bucket: env('OSS_BUCKET'), secure: true,
    accessKeyId: credentials.accessKeyId, accessKeySecret: credentials.accessKeySecret, stsToken: credentials.securityToken,
  });
  const smtp = nodemailer.createTransport({
    host: env('SMTP_HOST'), port: 465, secure: true, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  deps = {
    now: () => new Date(),
    newId: () => randomUUID(),
    ipHash: (ip) => createHash('sha256').update(`${env('IP_SALT')}:${ip}`).digest('hex').slice(0, 16),
    limiter: {
      // 计数存在 OSS，按天一个对象。并发时可能多放行一两条，可以接受。
      async take(key) {
        const name = `ratelimit/${key}`;
        const max = key.includes('/ip/') ? LIMITS.perIpPerDay : LIMITS.allPerDay;
        let count = 0;
        try { count = Number((await oss.get(name)).content.toString()) || 0; } catch (error) {
          if (error.code !== 'NoSuchKey') throw error;
        }
        if (count >= max) return false;
        await oss.put(name, Buffer.from(String(count + 1)));
        return true;
      },
    },
    store: {
      async save(record) {
        const base = `feedback/${record.date}/${record.id}`;
        await Promise.all(record.shots.map((shot, i) => oss.put(`${base}/shot-${i + 1}.jpg`, shot)));
        const { shots, ...rest } = record;
        await oss.put(`${base}/feedback.json`, Buffer.from(JSON.stringify({ ...rest, shotCount: shots.length })));
      },
    },
    mailer: {
      send: (mail) => smtp.sendMail({ from: env('MAIL_FROM'), to: env('MAIL_TO'), ...mail }),
    },
  };
  return deps;
}

/** 函数计算入口：函数配置里的处理程序写 aliyun.handler。 */
export async function handler(event, context) {
  return handleFeedback(parseEvent(event), realDeps(context));
}
```

> 凭证字段名（`context.credentials.accessKeyId` 等）与 OSS SDK 用法按 Task 0 Step 2 读过的官方文档核对。

- [x] **Step 2：README 写部署方法**（只写命令与环境，不写数值和密钥）：在 `server/feedback` 运行 `npm ci --omit=dev` 后打包上传（或用 Serverless Devs 部署）；运行时 Node.js 20；处理程序 `aliyun.handler`；HTTP 触发器只允许 POST、不鉴权；绑定自定义域名并开 HTTPS；环境变量 `OSS_REGION`、`OSS_BUCKET`、`SMTP_HOST`、`SMTP_USER`、`SMTP_PASS`、`MAIL_FROM`、`MAIL_TO`、`IP_SALT`（随机长串）；服务角色只授予该桶的 `oss:GetObject`、`oss:PutObject`。（2026-11-21 已写 README；本地 `npm install --omit=dev` 生成了 `package-lock.json`，`npm ci` 可用。）
- [x] **Step 3：部署（须用户授权）**，然后从电脑做一次冒烟。先用错误请求确认会拒收：

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" --data-binary "{}" https://<反馈地址>
```

Expected: `400`，OSS 里没有新对象。再用一条标明“测试”、带一张小 JPEG 的有效请求，期望 `201`；OSS 有 `feedback/<日期>/<编号>/feedback.json` 和 `shot-1.jpg`；QQ 邮箱收到带附件的邮件；微信有提醒。结果告诉用户，测试数据由用户事后删除。

2026-11-21 部署结果：自定义域名 `feedback.ibooks.cc` 已绑证书并强制 HTTPS；角色 `nianji-feedback-fc` 只绑自定义策略 `nianji-feedback-oss`（`oss:GetObject`、`oss:PutObject`，限该桶）；函数配置里已绑定该角色。冒烟：错误请求经域名返回 `400`；两次有效请求（一次无截图、一次带 1×1 JPEG）均 `201`，OSS 里 `feedback/2026-11-21/<编号>/` 下有 `feedback.json` 与 `shot-1.jpg`（631 字节，与提交一致）。邮件是否到达、微信有无提醒待用户确认，测试对象由用户决定是否删除。踩坑：`Compress-Archive` 打的包条目带反斜杠，运行时 `Cannot find package 'ali-oss'`，改用 `tar -a -c -f` 打包，README 已同步。

用户当天回复两封邮件都已收到（微信提醒未单独报告）；确认后已把 `feedback/2026-11-21/` 下两个测试编号永久删除。

2026-11-21 加固（用户决定）：请求体必须是合法 UTF-8，且只接受 `application/json`。先按字节严格解码（`TextDecoder` 带 `fatal`）加测试，本地通过后部署；上线冒烟发现非法 UTF-8 仍 `201`——原因是函数计算在进入函数前已把请求体按文本解码，非法字节在那里变成替换符 `�`，函数内永远看到合法 UTF-8。改为同时拒收正文含 `U+FFFD` 的提交（先写测试确认 `201` 被放行，再实现回 `400`）。同一批加入 `Content-Type` 校验：非 `application/json` 回 `415`，挡跨站网页用 `text/plain` 简单请求绕过预检。线上冒烟：非法 UTF-8 `400`、`text/plain` `415`，均未产生记录与邮件；此前误收的乱码测试记录（`1120add7`，邮件已发出不可收回）经用户确认永久删除。已知限制：GBK 字节恰好构成合法 UTF-8 序列的（如 `D6 A4`）无法识别。同日按用户要求把函数“弹性配置 → 函数配额”的弹性实例上限设为 2（原为未配置）；费用预警由用户在费用中心自行设置。

2026-11-21 重新部署（凭证轮换修复）：`aliyun.mjs` 的 `realDeps` 改为按 `context.credentials.securityToken` 缓存，凭证轮换后重建 OSS 客户端（原实现实例内永久复用首个客户端，实例活得比凭证久时全部失败）。补测试 `feedback-server.test.mjs`“rotated function credentials rebuild the OSS client”，先失败（`realDeps` 未导出），实现后通过；把缓存条件临时改回 `if (deps)` 能复现失败，恢复后通过。执行挑选脚本选出的 `tests/affected.test.mjs`、`tests/feedback-server.test.mjs`，61 项全过。用 `tar -a -c -f` 重新打包，20:19:46 部署；冒烟 `400`、GET `405`、有效请求 `201`。乱码插曲：用 curl 在 Windows 命令行直接带中文，发出去的是 GBK 字节（本机抓包复现，非 UTF-8），OSS 与邮件均显示乱码；服务端自拼的中文正常，改用 UTF-8 文件 `--data-binary` 后 `201`。App 端真机发送的记录正常保留，说明 App 的 UTF-8 请求不受影响。自己发起的测试对象已删除，README 补了这条冒烟写法。

2026-11-22 邮件正文排版（用户选定）：正文放最前；正文后空两行，加一条短分割线（再长会在手机上折成两行），下面再列联系方式、版本号与编号；继续用纯文本，不改网页格式。先加测试核对空行、分割线与字段顺序并确认失败，再改 `mailOf`，`tests/feedback-server.test.mjs` 7 项全过；重新打包后部署，用标注“测试”的反馈冒烟（`201`，邮件到达，空行与分割线正确）。部署后发现手机邮箱把相邻两个全角破折号连成一段，十个只显示五段；经用户选定改用十个 ASCII 连字符，测试同步，09:14 重新打包、09:27:12 部署，test2 冒烟 `201`、邮件到达。用户要求复验上传，09:41:23 再次上传同一包并自动部署；健康检查 `text/plain` 回 `415`，未产生记录。两条测试记录（`cbfcd0f5-…` 与 test2 一条）待删。

- [x] **Step 4：提交**

```bash
git add server/feedback/aliyun.mjs server/feedback/package-lock.json README.md
git commit -m "反馈服务接 OSS 与邮件推送 SMTP，补部署说明"
```

### Task 8: 设备验证与文档收尾

**Files:**
- Modify: `docs/technical-design.md`、`docs/work.md`、`docs/design/README.md`（若 Task 2 还没写）

- [x] **Step 1：设备用例与截图（须用户授权安装）**：只跑判定脚本选出的用例，即 `SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving` 与 `ShotsUi` 的 `feedback`、`settings`、`about`，默认与最大字号各一张，人工核对。失败只重跑失败的用例。命令见 README“常用命令”。
- [x] **Step 2：真机核对（须用户授权）**，用测试库 `nianji-uitest-manual.db`（2026-11-21 用户在真机上核对完毕）：
  1. 断网点发送，提示“没有发出去，请检查网络后再试，已填的内容还在”，文字和截图都在。
  2. 联网后带 2 张截图发送，显示“已收到，谢谢”，表单清空。
  3. 微信收到 QQ 邮箱提醒，邮件里正文、联系方式、版本号与两张截图齐全，截图上的小字看得清。
  4. 最大字号下各元素可点、不被截断。
- [x] **Step 3：更新技术设计**：
  - ADR-031 状态改为“已实现”；ADR-027 状态改为“已被 ADR-031 替代”，去掉“实现前仍生效”。
  - 模块地图加一行：`问题反馈 | presentation/Feedback.ts（限制、校验、文案）；infrastructure/ShotCompressor.ets、FeedbackSender.ets；服务端 server/feedback/ | 已实现`。
- [x] **Step 4：更新 AGENTS.md 与工作清单**：AGENTS.md 硬约束里删去括号中的“原生表单上线前仍是 ADR-027……”；`docs/work.md` 删除第 14 项，没核对完的真机项写到“未验证的界面路径”。
- [x] **Step 5：提交**

```bash
git add AGENTS.md docs/technical-design.md docs/work.md docs/design/README.md
git commit -m "原生问题反馈上线：文档与约束改为现行做法"
```

---

## 自查记录

- 产品规划逐条对照：必填文字（Task 1 `TEXT_EMPTY`，Task 6 用例）；选填联系方式（Task 1、4）；截图最多 3 张、可移除、旁注（Task 2、5）；版本号说明（Task 5、6）；成功清空（Task 5）；失败保留并可重试（Task 1 文案、Task 5 `LoadFailure`）；离开前确认（Task 1 `hasUnsent`，Task 5、6）；先存后发邮件（Task 4）；隐私说明（Task 5 Step 5）。
- 限制只定义一处：App 在 `presentation/Feedback.ts`，服务端在 `server/feedback/limits.mjs`，两边由 `tests/feedback-limits.test.mjs` 核对。
- 联网边界：网络接口、`Web` 与网址字面量由 `tests/feedback-boundary.test.mjs` 守护。
