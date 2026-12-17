/**
 * Phase 4 原生 SQLite 适配说明（当前实现策略）
 *
 * 1. Capacitor WebView 内继续使用 sql.js（WASM）+ IndexedDB 快照，
 *    保证浏览器与 App 共用同一套 SharedSqliteSession，避免双写分叉。
 * 2. 原生侧通过 @capacitor/filesystem + @capacitor/share 完成备份导出/分享，
 *    以及后续账单文件导入（Phase 4 分享导入扩展点）。
 * 3. 若后续需要替换为 @capacitor-community/sqlite：
 *    - 实现 SqliteDatabase 的原生驱动分支
 *    - 一次性迁移 IndexedDB 快照到原生库文件
 *    - 保持 Repository 接口不变
 *
 * 本文件仅作为架构契约说明，不参与运行时逻辑。
 */
export const NATIVE_SQLITE_STRATEGY = 'wasm-in-webview' as const
