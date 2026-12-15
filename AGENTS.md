# 念迹开发规则

离线优先个人日课登记应用（HarmonyOS `entry/`，原生 Android 规划中 `android/`，离线外链反馈 `server/feedback/`）。跨端慢变量与不做清单见 [ARCHITECTURE.md](ARCHITECTURE.md)，例外租约见 [EXCEPTIONS.md](EXCEPTIONS.md)（`[]`），视觉规范见 [docs/design/README.md](docs/design/README.md)，命令与环境见 [README.md](README.md)。

## Rule ↔ Enforcer（凡机器可裁决的约束均由确定性门禁强制，不在散文中重复）

| 规则类别 | 机器强制执行器（Enforcer） |
|---|---|
| 分层方向与纯层零平台/零 `Date.now()` 泄露 | `tests/layering.test.mjs`、`tests/platform-neutrality-guard.test.mjs` |
| SQL 表唯一写者、禁 `REPLACE INTO`、RDB/FS 写网关、禁影子偏好、全局 `let`、`BuildProfile.DEBUG` 与裸错误强转 | `tests/canonical-authority-guard.test.mjs` |
| 零联网权限、外链、安卓离线分层与共享素材边界 | `tests/feedback-boundary.test.mjs`、`tests/feedback-server.test.mjs`、`tests/feedback-web.test.mjs`、`tests/android-offline-and-assets-guard.test.mjs` |
| 文件 LOC/状态/Builder/绑定/公开方法/导入双向棘轮、删除门禁、租约与文档精简度 | `scripts/architecture-ratchets.mjs`、`tests/architecture-ratchet.test.mjs` |
| 死文件、零扇入值导出、孤儿资源与注释卫生（无租约 TODO/HACK、压错、废话/死代码注释） | `tests/dead-code-and-orphan-resources.test.mjs`、`tests/comment-hygiene-guard.test.mjs` |
| 视觉令牌单向生成、无 `Divider`、滚动条隐藏、大字号、动效、按住删除与莲池/图标契约 | `scripts/design-tokens.mjs`、`scripts/sync-android-assets.mjs`、`tests/design-tokens.test.mjs`、`tests/design-colors.test.mjs`、`tests/scrollbars.test.mjs`、`tests/large-font-rules.test.mjs`、`tests/motion.test.mjs`、`tests/hold-delete.test.mjs`、`tests/font-coverage.test.mjs` |
| 测试质量（禁只写不读数组、禁兄弟方法覆写、禁聚焦/跳过/`Math.random`）、4 协议 BFS、磁盘 DST 故障仿真、变异与 Eval | `tests/test-quality-guard.test.mjs`、`tests/protocol-bfs-model-check.test.mjs`、`tests/sim-storage-faults.test.mjs`、`scripts/mutation-test.mjs`、`tests/evals/run-evals.mjs` |
| 提交前 Stage 0（密钥/签名/大文件/BOM/CRLF/ASCII `.ps1`/Schema 升版/LOC 冻结）、变更分流与文档链接 | `scripts/pre-commit-fast-gate.mjs`、`scripts/affected.mjs`、`tests/affected.test.mjs`、`tests/docs-maintenance.test.mjs`、`.githooks/*` |

## 机器无法完全判定的核心纪律

1. **数据零丢失与授权红线**：修习记录绝不丢失或静默改写；存储/迁移/备份改动必配测试；`_archive/` 冻结只读。提交、推送、签名、安装、部署只在用户明确授权后执行，授权范围内不重复确认；`scripts/hooks/agent-guard.mjs` 拦下的操作按提示改正或请用户批准，不绕过。
2. **最小充分回归与诚实汇报**：电脑端只跑 `scripts/affected.mjs` 选出的检查；设备用例与截图逐条精确选定（粒度 `套件#用例`）并先报备，存储底座外全量设备测试须审批，“验证受阻”不算通过。通俗中文先结论后细节，电脑端与模拟器/真机结果分开写。
3. **单一入口、按需实现与写前核验**：不设上帝模块、不建无需求支撑的推测性框架或云同步空壳；校验归边界、只在有处理职责处捕错。改前现场读目标文件与 `git status`、保护已有修改；动高危状态机或并发路径前先列二阶故障表并做前置 BFS/交错机检；新增源文件须在 `scripts/impact-map.mjs` 登记。
4. **小粒度写审分离与极薄活文档**：每完成小闭环跑通验证后留工作区先审 `git diff`（核查二阶故障、对称分支与测试抓坏能力），拆分须迁出真所有权绝不搬壳；仅在变更慢变量契约、视觉真源、隐私政策或命令钩子时同步更新对应活文档，日志与临时脚本不入库。
