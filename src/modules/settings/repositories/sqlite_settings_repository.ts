import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_AUTO_ACCOUNTING,
  DEFAULT_BUDGET,
  DEFAULT_FEATURES,
  DEFAULT_NOTIFICATIONS,
  SETTINGS_KEYS,
} from '../constants/default_settings'
import type { AppSettingsSnapshot } from '../models/settings'
import type { SettingsRepository } from './settings_repository'

export class SqliteSettingsRepository implements SettingsRepository {
  private readonly session: SharedSqliteSession

  constructor(locateWasm?: () => string) {
    this.session = SharedSqliteSession.getInstance(locateWasm)
    this.session.registerBootstrapper((database) => this.bootstrap(database))
  }

  async initialize(): Promise<void> {
    await this.session.initialize()
  }

  async loadSnapshot(): Promise<AppSettingsSnapshot> {
    const autoAccounting = this.readJson(SETTINGS_KEYS.autoAccounting, DEFAULT_AUTO_ACCOUNTING)
    // 升级只补齐新增来源，不覆盖用户明确关闭的渠道。
    autoAccounting.channels = { ...DEFAULT_AUTO_ACCOUNTING.channels, ...autoAccounting.channels }
    return {
      autoAccounting,
      notifications: this.readJson(SETTINGS_KEYS.notifications, DEFAULT_NOTIFICATIONS),
      features: this.readJson(SETTINGS_KEYS.features, DEFAULT_FEATURES),
      ai: this.readJson(SETTINGS_KEYS.ai, DEFAULT_AI_CONFIG),
      budget: this.readJson(SETTINGS_KEYS.budget, DEFAULT_BUDGET),
    }
  }

  async saveSnapshot(snapshot: AppSettingsSnapshot): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.writeJson(SETTINGS_KEYS.autoAccounting, snapshot.autoAccounting, now)
      this.writeJson(SETTINGS_KEYS.notifications, snapshot.notifications, now)
      this.writeJson(SETTINGS_KEYS.features, snapshot.features, now)
      this.writeJson(SETTINGS_KEYS.ai, snapshot.ai, now)
      this.writeJson(SETTINGS_KEYS.budget, snapshot.budget, now)
    })
    await this.persist()
  }

  async getRaw(key: string): Promise<string | null> {
    return (
      this.getDatabase().scalar<string>(
        `SELECT setting_value AS value FROM user_settings WHERE setting_key = ?`,
        [key],
      ) ?? null
    )
  }

  async setRaw(key: string, value: string): Promise<void> {
    this.getDatabase().run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = excluded.updated_at`,
      [key, value, Date.now()],
    )
    await this.persist()
  }

  private readJson<T>(key: string, fallback: T): T {
    const raw = this.getDatabase().scalar<string>(
      `SELECT setting_value AS value FROM user_settings WHERE setting_key = ?`,
      [key],
    )
    if (!raw) return structuredClone(fallback)
    try {
      return { ...structuredClone(fallback), ...JSON.parse(raw) }
    } catch {
      return structuredClone(fallback)
    }
  }

  private writeJson(key: string, value: unknown, now: number): void {
    this.getDatabase().run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET
         setting_value = excluded.setting_value,
         updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), now],
    )
  }

  private bootstrap(database: SqliteDatabase): boolean {
    database.execute(`
      CREATE TABLE IF NOT EXISTS user_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `)
    return false
  }

  private getDatabase(): SqliteDatabase {
    return this.session.getDatabase()
  }

  private async persist(): Promise<void> {
    await this.session.persist()
  }
}
