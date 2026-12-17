# AetherFlow（以太记账）

> **项目代号 (Repo Name)**: `AetherFlow`

> **中文官方名称**: **以太记账**

> **核心愿景**: *A private, local-first personal ledger with automotive telemetry and cross-device seamless synchronization.*（私密优先、深度融合车生活与多端无缝协同的现代化资产账本）

> **工程基准**: 企业级工程化规范（TypeScript、分层解耦、状态机表头嗅探、全局响应式状态、服务抽象），全面重构为移动优先（Mobile-First）与本地优先（Local-First）跨端工程体系。

> **开源定位**: 聚焦 GitHub 独立发布，主打 Android (APK / F-Droid) 与 iOS (IPA / TrollStore / AltStore) 免费分发，无广告、零订阅、端到端数据自决。

## 当前里程碑：Phase 2 报表与车主

已完成流水领域模型、SQLite 数据层、首页按日流水、账户筛选、金额隐私遮罩，以及新增、详情、在位修改、完整编辑和软删除闭环。微信/支付宝账单导入、金额整数分、本地备份恢复均已可用。收支报表支持周/月/年/年份对比与分类下钻；车主模式支持多载具、费用统计、补能油耗与维保时间轴。

数据在浏览器端使用 SQLite WASM 执行真实 SQL，并将数据库快照持久化到 IndexedDB。业务通过 `TransactionRepository` 与存储实现解耦，后续接入 Capacitor 原生 SQLite 时可复用领域层与页面。

## 本地运行

```bash
pnpm install
pnpm dev
```

开发地址默认为 `http://127.0.0.1:4173`。

## 验证命令

```bash
pnpm typecheck
pnpm test
pnpm build
```

## 工程结构

- `src/modules/transactions`：流水领域模型、服务、数据仓储、状态、组合式逻辑、页面和按职责拆分的组件
- `src/modules/bill_import`：微信/支付宝文件解析、分类推断、预览、去重和导入流程
- `src/modules/accounts`：账户模型、默认数据和表结构
- `src/modules/categories`：分类模型、默认分类树和表结构
- `src/modules/reports`：周期聚合、走势、分类排行与下钻
- `src/modules/vehicle`：载具档案、补能/维保、油耗统计
- `src/modules/settings`：设置中心
- `src/database/sqlite/shared_sqlite_session.ts`：全应用共享 SQLite 会话
- `src/modules/backup`：完整备份编解码、流水导出与恢复页
- `src/router/modules`：按业务域注册的路由模块
- `src/shared`：跨模块复用的库层组件、组合式函数与金额工具
- `src/database`：与业务无关的 SQLite 执行器和快照持久化
- `src/styles`：设计令牌、基础样式和全局布局

详细依赖规则和新增模块模板见 `docs/architecture.md`。当前进度见 `PROGRESS.md`。

当前暂不包含安全邮箱拉取、原生分享入口、凭证图片持久化、预算和分类树管理界面。
