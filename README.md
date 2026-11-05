# 念迹

念念有迹，久久成章。HarmonyOS 原生、离线优先的个人日课登记应用：念佛、诵经之后记下实际完成量，长期正确统计累计数、完整通读部数和各品次数。

## 文档

| 文档 | 内容 |
|---|---|
| [产品规划](docs/product.md) | 范围、规则含义、交互语义、待决定事项 |
| [技术设计](docs/technical-design.md) | 架构、规范入口、事实所有者、不变量、重要决策 |
| [质量与验收](docs/quality.md) | 证据层级、回归要求、验收用例 |
| [工作清单](docs/work.md) | 未关闭事项与下一步 |
| [AGENTS](AGENTS.md) | AI 执行规则与文档写法 |

`_archive/` 存放 v0.2～v0.4 的历史原稿，只读。

## 环境

- Node.js 22.18 或更高（直接运行 TypeScript，无需编译）；当前在 Node 24 上验证。
- Python 3（建表约束测试，使用内置 sqlite3）。
- 首次克隆后启用提交钩子：`git config core.hooksPath .githooks`。

## 常用命令

```powershell
# 完整检查：参考实现测试、文档检查、建表约束测试
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1

# 追加 TypeScript 严格类型检查（经 npx 取编译器，较慢）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -TypeCheck

# 只检查文档（纯文档改动）
node --test tests/docs-maintenance.test.mjs
```

提交钩子 `.githooks/pre-commit` 在工作区存在未暂存修改或未跟踪文件时拒绝提交，然后运行完整检查。

## 品牌资源

`品牌/` 存放标志、应用图标与文字组合，由 `品牌/gen_logo.py` 生成；颜色与比例只在该脚本内修改，改完重新运行：

```powershell
python 品牌/gen_logo.py
```

文字使用开源字体霞鹜文楷（SIL OFL 1.1），字体文件不入库。首次生成前把 `LXGWWenKai-Medium.ttf` 与 `LXGWWenKai-Regular.ttf` 从 [LxgwWenKai 发布页](https://github.com/lxgw/LxgwWenKai/releases) 下载到 `品牌/字体/`；许可证 `品牌/字体/OFL.txt` 随库保留。PNG 图标需另行用浏览器或绘图工具从 SVG 导出。

## 目录

```text
docs/            四份正式文档
reference/src/   业务规则参考实现（迁移 ArkTS 后退役）
reference/       schema.sql 参考建表语句
tests/           测试与黄金样例 fixtures/
scripts/         检查脚本
品牌/            标志与图标
_archive/        历史原稿
```
