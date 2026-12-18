# AetherFlow 免商店分发说明

本文说明如何安装、签名与分发以太记账的 Android / iOS 包，对应 Phase 4。

## 1. 本地构建

```bash
pnpm install
pnpm native:prepare   # web build + cap sync
pnpm cap:android      # 打开 Android Studio
pnpm cap:ios          # 打开 Xcode（需 macOS）
```

首次接入原生工程：

```bash
pnpm build
npx cap add android   # 仓库已包含 android/ 时可跳过
npx cap add ios       # 需要本机 CocoaPods；也可在 CI macOS Runner 自动生成
npx cap sync
```

## 2. Android

### 2.1 产物

| 文件 | 说明 |
| --- | --- |
| `AetherFlow-vX.Y.Z-debug.apk` | 调试包，可直接安装 |
| `AetherFlow-vX.Y.Z-release-unsigned.apk` | 未签名正式包 |
| `AetherFlow-vX.Y.Z.apk` | 已签名正式包（需配置 GitHub Secrets） |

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
pnpm apk:release -- -v v1.0.0 -k ~/.aetherflow-keys/aetherflow-release.jks -a aetherflow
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

打 Tag 后触发：

```bash
git tag v1.3.0
git push origin v1.3.0
```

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
- **短信/支付自动记账监听**：Android 已接入 NotificationListener + SMS Receiver；需用户授予通知使用权 / 短信权限。解析与入账在端侧完成，经 `externalId` 去重。iOS 暂不支持系统通知监听。
- **本地系统推送**：`@capacitor/local-notifications` 按设置调度每日提醒与日/周/月/年报通知。

## 5. 版本与发布清单

1. 更新 `package.json` version。
2. `pnpm typecheck && pnpm test && pnpm build`
3. `npx cap sync`
4. 打 Tag `vX.Y.Z` 并推送，等待 Release 产物。
5. 在 Release 说明中附上本文件链接与已知限制。
