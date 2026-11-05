# 念迹｜工程设计交付包 v0.4

## 文件

- `日课记录应用_数据库与统计引擎工程详细设计_v0.4.md`：完整工程设计，任务模型、九表关系、计算口径、历史更正、事务边界、备份和验收。
- `schema_v1.sql`：SQLite 参考 DDL，**须在目标 HarmonyOS ArkData SDK 再次验收**。
- `sequential_engine_v04.ts`：无外部依赖的 TypeScript 统计引擎参考，迁移 ArkTS 时需做编译适配和集成测试。
- `统计引擎_验收向量_v0.4.json`：跨日、跨轮、基线、旧记录更正、子任务与自由品目黄金样例。
- `test_engine_v04.cjs`：纯计算单元回归脚本。
- `test_schema_v04.py`：SQLite DDL/约束离线冒烟测试，**不是鸿蒙运行时依赖**。

## 本地参考验证（不代表真机验收）

安装 TypeScript 编译器的环境下，进入文件夹执行：

```bash
tsc --target ES2020 --module commonjs --strict --skipLibCheck sequential_engine_v04.ts --outDir js
node test_engine_v04.cjs
python test_schema_v04.py
```

已验证：35项纯引擎断言；SQLite 9表建表和关键唯一、外键、CHECK与乐观更新约束。

## 实现前必须做的真机核验

1. DevEco/目标 API 中 ArkData 事务接口名称和行为，禁止照搬未确认的 API。
2. `PRAGMA foreign_keys`、复合外键和 `CHECK` 的实际执行。
3. 事务崩溃/断电恢复和导入时中断。
4. 系统文件选择器的导出及权限生命周期。
5. 以 v0.3 的四流程原型做用户体验验证。
