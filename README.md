# AetherFlow · 以太记账

本地优先的个人账本。日常收支、月度预算、人情随礼、个人借贷和多辆车的用车成本可以在同一个应用里查看。无需注册即可手动记账、导入账单和查看报表。

[下载发行版](https://github.com/LvyShin/aetherflow-app/releases) · [安装与签名](./DISTRIBUTION.md) · [本地开发](#快速开始) · [反馈问题](https://github.com/LvyShin/aetherflow-app/issues) · [MIT 许可证](./LICENSE)

## 下载安装

- **Android 6.0 及以上**：在发行页的 **Assets** 中选择 `AetherFlow-vX.Y.Z.apk`。`-debug.apk` 仅供测试，`-release-unsigned.apk` 需自行签名。若没有正式签名包，请勿用调试包覆盖已有账本。
- **iOS**：`-unsigned.ipa` 是未签名产物，需自行签名后安装。普通设备不能直接点击安装。
- **浏览器**：按下方步骤启动开发服务。浏览器和手机的账本相互独立，目前不自动同步。

升级前先在「设置 → 备份与恢复」导出完整备份。Android 覆盖升级需使用同一签名；如提示签名冲突，**不要直接卸载**，卸载可能删除本地账本。

## 功能预览

以下为当前版本移动端 Web 实际界面，均使用独立会话中的虚构账单和车辆档案。未填写车牌、VIN 或密钥。点击图片可查看原图。

### 车主模式

<p align="center">
  <a href="./docs/screenshots/vehicle_summary.png"><img src="./docs/screenshots/vehicle_summary.png" width="24%" alt="全部载具：费用总额和各车占比"></a>
  <a href="./docs/screenshots/vehicle_picker.png"><img src="./docs/screenshots/vehicle_picker.png" width="24%" alt="展开载具列表后切换或编辑车辆"></a>
  <a href="./docs/screenshots/vehicle_cost.png"><img src="./docs/screenshots/vehicle_cost.png" width="24%" alt="单车费用：合计花费、百公里能耗和年度对比"></a>
  <a href="./docs/screenshots/vehicle_maintenance.png"><img src="./docs/screenshots/vehicle_maintenance.png" width="24%" alt="维保记录：服务日期、里程、项目和下次建议里程"></a>
</p>

1. 在「车主」点 **＋** 添加车辆。点顶部车型展开[载具列表](./docs/screenshots/vehicle_picker.png)，点其他车切换；点当前车辆或对应的铅笔图标编辑档案。
2. 顶部点「记一笔」默认记录补能。点左上角「补能 ⇄」可切换到停车费、车辆保险等费用，无需先建车辆档案。普通费用与已绑定的交通账单共用一笔流水。点「记维保」单独记录保养或维修。
3. 补能支持加油和充电。输入金额和单价可计算用量，输入用量和单价可计算金额。维保可多选项目，填写费用、门店、里程、下次建议里程和备注。点已有记录进入编辑页，可保存修改或在底部删除。
4. 批量导入时，按当前车辆和记录类型下载 CSV 或 XLSX 空模板，保留列名和顺序。使用 UTF-8 CSV 或 XLSX 首张表，文件不超过 2 MB、数据不超过 5000 行。先预览，有错误按行号修正后重选文件，确认后跳过重复项并追加记录。
5. 「费用统计」可按月、按年或全部查看分类饼图，包含已绑定的交通支出、补能和收费维保。费用记录在年度对比和费用分类占比下方。账单里的交通支出不会自动进入车主模式，需在记账时打开「同步到车主模式」，或在费用记录中多选关联已有交通账单。燃油费、充电费绑定后会打开加油或充电记录，补全里程、用量和单价；若已有同一分钟、同一金额的补能记录，会提示是否合并。从车主费用中移除关联记录或燃油费时，原始账单仍保留。只有一辆车时，已绑定但未指定车辆的支出也计入该车；有多辆车时只计入「全部载具」，可点流水指定车辆。已关联同一账单的补能或维保只计一次。独立录入、导入的补能和维保不生成日常账单，请勿再记相同费用。新增的维保记录可以删除。

### 日常记账与收支报表

<p align="center">
  <a href="./docs/screenshots/ledger.png"><img src="./docs/screenshots/ledger.png" width="31%" alt="账本首页：当日支出、月度预算和分组流水"></a>
  <a href="./docs/screenshots/reports_compare.png"><img src="./docs/screenshots/reports_compare.png" width="31%" alt="最近五年的支出柱状对比，顶部可进入人情随礼和个人借贷"></a>
  <a href="./docs/screenshots/reports_year.png"><img src="./docs/screenshots/reports_year.png" width="31%" alt="年度详情：每月支出柱状图和分类占比"></a>
</p>

<p align="center">
  <a href="./docs/screenshots/reports_gift.png"><img src="./docs/screenshots/reports_gift.png" width="31%" alt="人情随礼：送礼合计、已还礼与未还礼分段柱状图"></a>
  <a href="./docs/screenshots/reports_loan.png"><img src="./docs/screenshots/reports_loan.png" width="31%" alt="个人借贷：借出本金、已收回和待收回进度"></a>
</p>

- **流水**：按日分组，支持账户筛选、金额遮罩、昨日核对、补记、多条件搜索和批量删除。金额以整数分存储。账户包括微信支付、支付宝、招商银行卡、现金、其他银行卡和平台支付。
- **报表**：按周、月、年切换收入或支出，点柱体查看对应金额，点分类排行查看流水。进入「对比」后点年份查看年度详情，返回时保留原对比范围和收支筛选。
- **报表 → 人情随礼**：分别查看送礼（人情社交支出）、收礼（收红包 → 节日礼金收入）。点击「未还礼 / 已还礼」标签标记对方或自己是否还礼，不生成新流水。柱状图按原单金额区分已还礼和未还礼，默认按年对比，选择年份后按月汇总。
- **报表 → 个人借贷**：借出分已收回、待收回，借入分已归还、待归还（不含信用卡套现）。柱状图按本金发生年份汇总，选择年份后按月显示；分次及跨年还款均冲减原本金。已入账的还款请选择「关联已有流水」；解除关联会恢复未结余额，不删除原流水。
- **账单导入**：在「设置 → 导入数据」选择微信或支付宝导出的 CSV、XLS、XLSX 文件（单文件不超过 1 MB）。本地解析、预览、去重后入账。详见[账单导入规则](./docs/bill_import.md)。

### 自动记账、对账与设置

<p align="center">
  <a href="./docs/screenshots/settings.png"><img src="./docs/screenshots/settings.png" width="31%" alt="深色设置页：分类、预算、备份和导入"></a>
  <a href="./docs/screenshots/auto_accounting.png"><img src="./docs/screenshots/auto_accounting.png" width="31%" alt="自动记账偏好、近三天对账补录和来源开关，实时监听仅限 Android"></a>
</p>

- **自动记账仅限 Android**：在「设置 → 自动记账设置」管理来源。短信默认开启，授权接收后识别服务号码发来的收支回执。微信、支付宝、云闪付、京东、淘宝、美团和抖音依赖系统通知使用权。开启当天计 1 天，按本地零点换日，停用期间不累计。
- **排查漏记**：长按设置页版本号开启调试模式后，可用「监听自检」验证本机通知回调，在「分来源记录」核对实际处理结果。自检默认关闭，不影响正常记账。微信收支统一归入「微信」。系统没有送达交易详情或金额被隐藏时，仍可能漏记。
- **近三天对账**：Android 在「自动记账设置」单独授权开启自动扫描后，启动、恢复前台或进入该页时，核对前天零点至今已开启来源的交易短信、待处理支付通知和当前通知栏。可信且无冲突的漏记直接补录，同额疑似重复等候选留待复核。不读取其他应用的私有账本，仍可选择微信或支付宝官方文件逐笔确认。详见[对账规则](./docs/bill_import.md#近三天对账补录)。
- **偏好与诊断**：可管理分类、月度预算和提醒。点右上角主题图标切换跟随系统、浅色或深色。长按设置页底部版本号 1.2 秒开启本次会话的调试面板，可手动关闭。Android 还可查看监听状态、短信授权和待处理事件数。

## 数据和隐私

- 账本和导入文件在本地处理。完整备份含记账、个人随礼、个人借贷、车主模式和本机设置，恢复会覆盖当前全部模块数据；可读 JSON 导出用于查阅。请妥善保管备份，不要把它上传到公开仓库或问题反馈中。
- **AI 助手可选**。使用时，问题及相关账本、车辆摘要会发给所配置的模型服务。可选 DeepSeek、OpenAI、Gemini、Moonshot、智谱 GLM 或本地 Ollama。请先确认服务商的数据政策；记账、补能和维保写入需确认。
- 通知和短信授权按需开启。系统没有送达交易信息时，应用不能读取支付页面来补全账单。跨渠道记录也可能重复，请以官方账单为准。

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
├── ios/                        # Capacitor iOS 原生工程
├── docs/                       # 架构、账单规则与脱敏截图 (screenshots/)
├── src/
│   ├── database/               # 与业务无关的 SQLite WASM 执行器、IndexedDB 快照与共享会话
│   ├── modules/
│   │   ├── accounts/           # 账户模型、默认数据与表结构
│   │   ├── ai/                 # 多厂商预设、OpenAI 兼容客户端、Prompt 构建、快捷动作与悬浮球对话
│   │   ├── auto_accounting/    # 支付事件处理、去重和本地通知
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

- Node.js 22.13+ 或 24 LTS
- pnpm `11.4.0`（仓库已通过 `packageManager` 声明）

### 本地开发

```bash
git clone https://github.com/LvyShin/aetherflow-app.git
cd aetherflow-app
pnpm install --frozen-lockfile
pnpm dev
```

开发服务默认监听 `http://127.0.0.1:4173`。打开 `/vehicle` 即可进入车主模式，新账本不会预置演示车辆。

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

## 贡献与发布

1. 通过 [Issues](https://github.com/LvyShin/aetherflow-app/issues) 描述系统版本、应用版本、复现步骤和预期行为。请用虚构样本替换真实短信、账单、车牌及交易单号。
2. 从 `master` 创建功能分支，按模块提交变更，补充测试并运行上述质量检查。界面改动请附脱敏截图。
3. 提交 Pull Request，说明改动范围、验证方法及是否影响已有账本。[持续集成](./.github/workflows/ci.yml) 会检查类型、测试及生产构建。

维护者推送与项目版本一致的 `vX.Y.Z` 标签可触发[原生发布流程](./.github/workflows/release-native.yml)。安装包和校验文件放在 GitHub Releases，不纳入源码历史。签名配置和分发限制见[发布指南](./DISTRIBUTION.md)。

## 许可证

本项目采用 [MIT 许可证](./LICENSE)。分发副本或实质性部分时请保留版权和许可声明。

---

## 相关文档

- [`docs/architecture.md`](./docs/architecture.md)：前端分层依赖规范与新增模块清单
- [`docs/bill_import.md`](./docs/bill_import.md)：微信/支付宝账单解析、清洗与去重规范
- [`DISTRIBUTION.md`](./DISTRIBUTION.md)：Android / iOS 原生构建、签名与免商店分发说明
- [`PROGRESS.md`](./PROGRESS.md)：完整开发里程碑、测试基线与已知问题追踪
