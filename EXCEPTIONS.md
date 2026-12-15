# 架构与门禁例外租约登记表

> 规则（由 `tests/architecture-ratchet.test.mjs` 自动强校验）：
> 1. 凡存量豁免或临时迁移并存项，必须在此登记到期日（`expires_at`）与退出条件（`removal_condition`）。
> 2. **分级期限**：A 档高危止血类默认 **14 天**；B 档中型迁移/替换类默认 **45 天**。
> 3. 到期后自动化门禁直接红灯阻断；单条租约最多显式重评续期 1 次（`renewals <= max_renewals`），且目标清零后须同步删除本表条目。

```json
[]
```
