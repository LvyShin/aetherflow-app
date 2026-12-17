# AetherFlow（以太记账）

> **项目代号 (Repo Name)**: `AetherFlow`
>
> **中文官方名称**: **以太记账**
>
> **核心愿景**: *A private, local-first personal ledger with automotive telemetry and cross-device seamless synchronization.*（私密优先、深度融合车生活与多端无缝协同的现代化资产账本）
>
> **工程基准**: 企业级工程化规范（TypeScript、分层解耦、状态机表头嗅探、全局响应式状态、服务抽象），采用移动优先（Mobile-First）与本地优先（Local-First）跨端工程体系。
>
> **开源定位**: 聚焦 GitHub 独立发布，主打 Android（APK / F-Droid）与 iOS（IPA / TrollStore / AltStore）免费分发，无广告、零订阅、端到端数据自决。

---

## 当前里程碑与路线图

项目当前处于 **Phase 4「原生发布」主体完成** 阶段，下一阶段为 **Phase 5「多端同步」**。

| 阶段 | 主题 | 状态 | 核心交付 |
| --- | --- | --- | --- |
| Phase 1 | 账本核心与账单导入 | 已完成 | 流水增删改查、搜索、批量删除、昨日核对、年月定位、微信/支付宝账单导入与去重、整数分迁移、备份恢复 |
| Phase 2 | 报表、车主与分类树 | 已完成 | 周/月/年/年份对比报表与下钻、多载具档案与补能/油耗/维保时间轴、一级/二级分类管理与拖拽排序 |
| Phase 3 | 设置中心与 AI 助手 | 已完成 | 月度预算、功能开关、通知/自动记账偏好、六厂商 AI 矩阵、连通性探测、悬浮球财务与车生活对话 |
| Phase 4 | Capacitor 原生发布 | 主体完成 | Capacitor 7 + Android 工程、原生 Filesystem/Share 导出、CI 质量门禁、Tag 自动构建 APK/IPA、分发说明 |
| Phase 5 | 多端同步与 E2EE | 规划中 | 自托管同步中继、AES-GCM 端到端加密、增量变更队列与冲突合并、多设备密钥管理 |

---

## 核心功能特性

### 1. 流水与账本管理
- **首页账本**：按日分组与每日收支小计、账户筛选（微信支付 / 支付宝 / 招商银行卡 / 现金）、金额隐私遮罩、月度预算进度展示。
- **高效交互**：顶部日历入口提供「昨日账单核对」与一键补记；历史月份吸顶统计与可滑动年月选择器；独立搜索页支持商户、备注、分类、账户、金额、日期多条件 AND 组合检索；支持多选批量软删除。
- **数据精度与审计**：领域层与数据库统一以整数分（`INTEGER`）存储与聚合，规避浮点精度误差；删除操作采用软删除并保留 `is_deleted`、`updated_at`、`version` 字段。

### 2. 微信 / 支付宝账单导入
- 支持官方导出的 `.xlsx`、`.xls`、`.csv`（单文件最大 1MB），全流程在本地解析，不上传账单文件。
- 自动跳过表头声明与空白行，识别交易时间、商户、商品说明、收支类型、金额、支付方式、状态与单号。
- 内置本地启发式分类推断、退款/失败/中性收支过滤、前 20 笔预览，以及基于 `SHA-256` 指纹 + `external_id` 唯一索引的双重去重，单事务批量入账。

### 3. 收支报表
- 支持**周 / 月 / 年 / 年份对比**（近 5 年柱状对比）与支出/收入双视角切换。
- 提供汇总指标（总额、结余、日均、笔数、环比）、SVG 走势图（峰值标注）、分类环形图、分类排行，并支持点击分类下钻至流水明细与详情编辑。

### 4. 车主模式
- 支持多载具档案管理，提供「全部载具」跨车全局统计与单车视角切换。
- 涵盖按月/按年/全部费用统计、补能日志（支持单价与消费自动换算油量/电量）、单车加满算法估算百公里油耗/电耗，以及进站维保时间轴。

### 5. 分类树与设置中心
- **分类树管理**：支持支出/收入一级与二级分类的增删改、拖拽排序、图标联动，以及删除前的流水占用保护。
- **设置中心**：集成月度预算、功能模块开关、自动记账与提醒偏好、账单导入、备份恢复与 AI 厂商配置。

### 6. AI 财务与车生活助手
- 预置 6 套 OpenAI 兼容厂商模板：**DeepSeek、OpenAI、Gemini、Moonshot、智谱 GLM、本地 Ollama**，支持自定义端点、模型与连通性探测。
- API Key 仅存储在本地设备端；悬浮球入口支持结合本地财务与车主上下文进行问答分析，并支持识别快捷指令直接跳转至车主、维保、费用统计或切换载具。

### 7. 本地备份与恢复
- **完整备份**：导出包含 SQLite 快照的 `aetherflow-backup-*.json`，支持二次确认后一键覆盖恢复。
- **流水导出**：导出包含账户、分类、流水与设置的可读 JSON（金额单位为分）。
- **多端导出适配**：浏览器端触发文件下载，原生 App 内自动通过 Capacitor `Filesystem` + `Share` 调起系统分享。

---

## 技术栈与架构

- **前端框架**：Vue 3.5（Composition API）+ TypeScript 5.9 + Vite 7 + Pinia 3 + Vue Router 4
- **本地存储**：`sql.js`（SQLite WASM）+ IndexedDB 快照持久化 + 全应用共享会话（`SharedSqliteSession`）
- **文件解析**：`xlsx` + `papaparse`
- **跨端封装**：Capacitor 7（`@capacitor/android`、`@capacitor/ios`、`@capacitor/filesystem`、`@capacitor/share`、`@capacitor/status-bar`、`@capacitor/splash-screen`）
- **测试工具**：Vitest 3 + `fake-indexeddb`

### 分层依赖方向

```text
views / components        # 页面编排与单一职责 UI 组件
        ↓
composables / stores      # 页面状态逻辑与 Pinia 状态边界
        ↓
services / repositories   # 纯领域计算、校验、聚合与持久化适配器
        ↓
models / constants        # 领域实体、类型与稳定常量
```

- 业务层通过 `Repository` 接口与底层存储解耦，SQLite 执行器不感知具体业务。
- Web 端与 Capacitor 原生 WebView 共用同一套 `sql.js + IndexedDB` 数据会话，避免双库分叉；后续如需切换 `@capacitor-community/sqlite`，可在不改动领域层和页面的前提下替换驱动实现。

---

## 工程结构

```text
aetherflow-app/
├── .github/workflows/          # CI 质量门禁 (ci.yml) 与原生发布流水线 (release-native.yml)
├── android/                    # Capacitor Android 原生工程
├── docs/                       # 架构规范 (architecture.md) 与账单导入说明 (bill_import.md)
├── src/
│   ├── database/               # 与业务无关的 SQLite WASM 执行器、IndexedDB 快照与共享会话
│   ├── modules/
│   │   ├── accounts/           # 账户模型、默认数据与表结构
│   │   ├── ai/                 # 多厂商预设、OpenAI 兼容客户端、Prompt 构建、快捷动作与悬浮球对话
│   │   ├── backup/             # 完整快照备份编解码、流水导出与恢复页
│   │   ├── bill_import/        # 微信/支付宝文件解析、表头嗅探、分类推断、预览与去重导入
│   │   ├── categories/         # 分类树模型、仓储、校验、拖拽排序与管理页
│   │   ├── reports/            # 周期聚合、走势、分类环图/排行、年份对比与下钻
│   │   ├── settings/           # 设置中心、预算、功能开关、通知/自动记账偏好与 AI 配置
│   │   ├── transactions/       # 流水领域模型、SQLite 仓储、搜索、昨日核对与编辑/详情组件
│   │   └── vehicle/            # 载具档案、补能日志、油耗/电耗引擎与维保时间轴
│   ├── router/                 # 路由组合入口与按业务域拆分的路由模块
│   ├── shared/                 # 跨模块通用组件、组合式函数、金额工具与原生平台适配层
│   └── styles/                 # 设计令牌、基础样式与移动优先应用壳层布局
├── DISTRIBUTION.md             # Android/iOS 签名与免商店分发指南
├── PROGRESS.md                 # 详细开发进度、验证结果与风险清单
└── capacitor.config.ts         # Capacitor 跨端配置（appId: app.aetherflow.wallet）
```

---

## 快速开始

### 环境要求

- Node.js `>= 22`
- pnpm `11.4.0`（仓库已通过 `packageManager` 声明）

### 本地开发

```bash
pnpm install
pnpm dev
```

开发服务默认监听 `http://127.0.0.1:4173`。

### 质量验证

```bash
pnpm typecheck   # TypeScript 与 Vue SFC 类型检查
pnpm test        # 运行 Vitest 单元测试
pnpm build       # 类型检查并构建生产产物至 dist/
```

### 原生工程准备与调试

```bash
pnpm native:prepare   # 等同 pnpm build && cap sync
pnpm build:android    # 构建 Web 并同步至 Android 工程
pnpm build:ios        # 构建 Web 并同步至 iOS 工程（需 macOS + CocoaPods）
pnpm cap:android      # 使用 Android Studio 打开原生工程
pnpm cap:ios          # 使用 Xcode 打开原生工程
```

---

## CI/CD 与免商店分发

- **持续集成（`.github/workflows/ci.yml`）**：在 `master` / `main` 推送及 Pull Request 时自动执行 `pnpm typecheck`、`pnpm test`、`pnpm build`。
- **原生发布（`.github/workflows/release-native.yml`）**：推送 `v*` 标签（如 `git tag v1.0.0 && git push origin v1.0.0`）后自动构建并上传至 GitHub Releases：
  - Android：`*-debug.apk`、`*-release-unsigned.apk`，配置 Keystore Secrets 后自动产出已签名 `AetherFlow-vX.Y.Z.apk`。
  - iOS：在 macOS Runner 上自动生成未签名侧载产物 `*-unsigned.ipa`（适配 TrollStore / AltStore）。

完整的签名 Secrets 配置、F-Droid、TrollStore 与 AltStore 安装指南请参阅 [`DISTRIBUTION.md`](./DISTRIBUTION.md)。

---

## 当前边界与已知限制

以下能力已在规划或预留扩展点，当前版本尚未实现：

- **多端同步**：自托管同步中继与端到端加密（Phase 5）。
- **原生系统集成**：短信/支付通知实时监听自动记账（当前仅持久化偏好配置）、原生“从微信/QQ 分享导入”入口、安全邮箱自动拉取账单。
- **局部功能补齐**：流水凭证图片本地附件持久化、新建转账流程 UI、收支报表自定义日期区间、浏览器 E2E 自动化测试。

---

## 相关文档

- [`docs/architecture.md`](./docs/architecture.md)：前端分层依赖规范与新增模块清单
- [`docs/bill_import.md`](./docs/bill_import.md)：微信/支付宝账单解析、清洗与去重规范
- [`DISTRIBUTION.md`](./DISTRIBUTION.md)：Android / iOS 原生构建、签名与免商店分发说明
- [`PROGRESS.md`](./PROGRESS.md)：完整开发里程碑、测试基线与已知问题追踪
