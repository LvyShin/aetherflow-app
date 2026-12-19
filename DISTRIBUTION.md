# AetherFlow 免商店分发说明

从 [GitHub Releases](https://github.com/LvyShin/aetherflow-app/releases) 的 **Assets** 区下载应用，不要把自动生成的 `Source code` 压缩包当作安装包。升级前请在「设置 → 备份与恢复」导出完整备份并妥善保管。

## 1. 本地构建

```bash
pnpm install --frozen-lockfile
pnpm native:prepare   # web build + cap sync
pnpm cap:android      # 打开 Android Studio
pnpm cap:ios          # 打开 Xcode（需 macOS）
```

仓库已包含 Android 与 iOS 工程。只开发一个平台时，运行 `pnpm build:android` 或 `pnpm build:ios`。Android 需 JDK 21、Android SDK 35；iOS 需 macOS、完整 Xcode 和 CocoaPods。

## 2. Android

### 2.1 产物

| 文件 | 说明 |
| --- | --- |
| `AetherFlow-vX.Y.Z.apk` | 正式签名包，普通用户请选择此文件 |
| `AetherFlow-vX.Y.Z-debug.apk` | 测试用，不能覆盖不同签名的正式包 |
| `AetherFlow-vX.Y.Z-release-unsigned.apk` | 未签名构建产物，不能直接安装 |
| `SHA256SUMS.txt` / `*.apk.sha256` | 工作流产物校验清单 / 本地签名包校验文件 |

下载对应的校验文件，在同一目录下运行 `shasum -a 256 -c AetherFlow-vX.Y.Z.apk.sha256`（将版本替换为实际版本）。若使用汇总清单，可运行 `shasum -a 256 AetherFlow-vX.Y.Z.apk` 核对对应行。校验失败请勿安装。遇到签名冲突时先核对来源，切勿为升级直接卸载应用。

### 2.2 本地正式包签名

1. 在仓库外部目录生成发布证书（务必备份，丢失后无法覆盖升级）：

```bash
mkdir -p ~/.aetherflow-keys
keytool -genkeypair -v \
  -keystore ~/.aetherflow-keys/aetherflow-release.jks \
  -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 \
  -alias aetherflow
```

2. 一键构建、对齐、签名并生成 SHA-256：

```bash
pnpm run apk:release -k ~/.aetherflow-keys/aetherflow-release.jks -a aetherflow
```

3. 也可在本地创建 `android/keystore.properties`（已被 `.gitignore` 忽略），让 `./gradlew assembleRelease` 自动签名：

```properties
storeFile=/Users/<你的用户名>/.aetherflow-keys/aetherflow-release.jks
storePassword=<你的证书库密码>
keyAlias=aetherflow
keyPassword=<你的密钥密码>
```

### 2.3 GitHub Actions 签名 Secrets（可选）

- `ANDROID_KEYSTORE_BASE64`：jks/keystore 的 base64
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

仅在受信任的 Release 工作流中配置上述 Secrets，不要提交密钥库、密码或本机配置文件。未配置证书时，流水线仅产出 Android 调试包、未签名 APK 与未签名 IPA。正式包可在本机签名后补充到同一发行版，详见[发布清单](#5-版本与发布清单)。

### 2.4 F-Droid 社区源（建议流程）

1. 保证仓库开源、可复现构建（本仓库 `pnpm build && cap sync android && ./gradlew assembleRelease`）。
2. 准备 `metadata` 描述与截图，提交至 F-Droid Data 或自建仓库。
3. 用户通过 F-Droid 客户端添加源后自动检测更新。

当前发布主通道为 **GitHub Releases** 直链；F-Droid 收录需单独提交流程。

## 3. iOS

### 3.1 TrollStore（推荐侧载体验）

1. 从 GitHub Releases 下载 `*-unsigned.ipa` 或自行用 Xcode Archive 导出 IPA。
2. 设备需支持 TrollStore（常见范围：iOS 14.0 ~ 16.6.1 特定环境）。
3. 用 TrollStore 安装后可获得持久签名能力。

> 注意：未签名 IPA 不能在普通未越狱设备直接安装；TrollStore 安装条件以官方文档为准。

### 3.2 AltStore / SideStore

1. 电脑安装 AltServer / SideStore。
2. 使用免费 Apple ID 签名安装（通常 7 天需刷新）。
3. 适合未越狱用户体验验证。

### 3.3 正式签名 IPA（团队证书）

在 Xcode 配置 Team、Bundle ID（默认 `app.aetherflow.wallet`），Archive 后导出 Ad Hoc / Enterprise / App Store 包。
CI 的 iOS Job 默认 `CODE_SIGNING_ALLOWED=NO`，仅生成可用于侧载加工的未签名产物。

## 4. 原生能力边界（当前版本）

- **数据层**：Capacitor WebView 内继续使用 sql.js + IndexedDB 快照；与浏览器同源逻辑，避免双库。
- **备份导出**：原生端走 Filesystem + Share；浏览器仍为下载文件。
- **自动记账**：Android 在「设置 → 自动记账设置」开启总开关和所需来源。升级保留旧开关，注意检查云闪付、京东、美团。实时短信监听只使用 `RECEIVE_SMS`，不会触发历史扫描；微信、支付宝、云闪付、京东、淘宝、美团、抖音依赖系统通知使用权及可见的交易详情。没有系统通知或短信时无法读取支付页面。iOS 暂不支持监听。
- **近三天对账补录**：在同一设置页选择微信、支付宝官方账单文件，或在 Android 手动核对银行短信。历史短信需逐次确认并单独请求 `READ_SMS`，仅查询本地前天零点至今的候选服务号短信，最多返回最新 500 条符合筛选的事件。不后台扫描、不上传、不修改已读状态；系统或分发渠道可能限制短信权限，拒绝后仍可使用文件。发布前需复核短信权限合规要求。详见[对账规则](docs/bill_import.md#近三天对账补录)。
- **入账与核对**：本地解析人民币收支，无法确定金额、未完成交易和验证码不会入账。通知自检不生成流水；应用未运行时，已捕获事件在下次打开时处理。相同事件或交易单号去重；跨渠道在 90 秒内按同额、同方向及单号、商户或渠道线索关联，保留先到的账户。不同来源缺少共同线索时仍可能重复，需核对账本。非招行短信默认归入其他银行卡，未知付款方式归入平台支付。
- **本地系统推送**：`@capacitor/local-notifications` 按设置调度每日提醒与日/周/月/年报通知。

## 5. 版本与发布清单

1. 同步 `package.json` 的 `version`、Android `versionName` 和 iOS `MARKETING_VERSION`，递增 `versionCode` 与 `CURRENT_PROJECT_VERSION`。
2. 执行 `pnpm typecheck && pnpm test && pnpm build:android`，再执行 `(cd android && ./gradlew :app:testReleaseUnitTest :app:assembleRelease)`。确认签名证书与上一版本一致，提交变更，确保工作区干净。
3. 仅为已审核且尚未发布的版本创建标签。下面的命令会触发公开发布流程，切勿强制移动已发布标签：

```bash
tag="v$(node -p 'require("./package.json").version')"
git tag -a "$tag" -m "以太记账 $tag"
git push --atomic origin master "refs/tags/$tag"
```

4. 在 [Release Native](https://github.com/LvyShin/aetherflow-app/actions/workflows/release-native.yml) 检查两个平台的构建结果。两者都成功后，发布任务统一生成 `SHA256SUMS.txt` 并创建 Release。若失败，先核对失败步骤和版本，不要覆盖已有附件。
5. 如果签名证书只保存在本机，先按 2.2 节生成正式包，确认对应版本的 Release 没有同名附件，再运行：

```bash
tag="v$(node -p 'require("./package.json").version')"
apk="AetherFlow-${tag}.apk"
gh release view "$tag" --json assets --jq '.assets[].name'
(cd dist-native && shasum -a 256 -c "$apk.sha256") &&
  gh release upload "$tag" "dist-native/$apk" "dist-native/$apk.sha256"
```

6. 从发行页重新下载验证签名和校验值，确认说明包含安装方式、变更和已知限制。只上传对应版本安装包和校验文件，不要上传整个 `dist-native/`。
