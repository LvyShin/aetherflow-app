import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { SETTINGS_KEYS } from '../constants/default_settings'
import { SqliteSettingsRepository } from './sqlite_settings_repository'

describe('SqliteSettingsRepository', () => {
  beforeEach(() => {
    SharedSqliteSession.resetForTests()
  })

  it('升级补齐淘宝和抖音，保留旧版开关', async () => {
    const wasmPath = createRequire(import.meta.url).resolve('sql.js/dist/sql-wasm.wasm')
    const settings = new SqliteSettingsRepository(() => wasmPath)
    await settings.initialize()
    await settings.setRaw(SETTINGS_KEYS.autoAccounting, JSON.stringify({
      enabled: false, channels: { sms: true, wechat: false, jd: false, unionpay: false },
    }))
    const { autoAccounting } = await settings.loadSnapshot()
    expect(autoAccounting.enabled).toBe(false)
    expect(autoAccounting.channels).toMatchObject({
      sms: true, wechat: false, jd: false, unionpay: false, taobao: true, douyin: true,
    })
  })

  it('persists settings snapshot across reload', async () => {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const transactionRepository = new SqliteTransactionRepository(() => wasmPath)
    const settingsRepository = new SqliteSettingsRepository(() => wasmPath)
    await transactionRepository.initialize()
    await settingsRepository.initialize()

    const snapshot = await settingsRepository.loadSnapshot()
    snapshot.features.aiFabEnabled = false
    snapshot.ai.provider = 'ollama'
    snapshot.ai.endpoint = 'http://127.0.0.1:11434/v1'
    snapshot.ai.model = 'llama3.2'
    snapshot.budget.monthlyBudgetCents = 650000
    await settingsRepository.saveSnapshot(snapshot)

    const reloaded = await settingsRepository.loadSnapshot()
    expect(reloaded.features.aiFabEnabled).toBe(false)
    expect(reloaded.ai.provider).toBe('ollama')
    expect(reloaded.budget.monthlyBudgetCents).toBe(650000)
  })
})
