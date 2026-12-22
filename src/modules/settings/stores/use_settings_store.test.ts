import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { isNativePlatform } from '../../../shared/platform/native_runtime'
import { SETTINGS_KEYS } from '../constants/default_settings'
import { SqliteSettingsRepository } from '../repositories/sqlite_settings_repository'
import { useSettingsStore } from './use_settings_store'

const wasmPath = createRequire(import.meta.url).resolve('sql.js/dist/sql-wasm.wasm')
const repository = new SqliteSettingsRepository(() => wasmPath)
const remove = vi.fn()
let appStateChange: (state: { isActive: boolean }) => void

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (_event: string, listener: typeof appStateChange) => {
      appStateChange = listener
      return { remove }
    },
  },
}))
vi.mock('../../../shared/platform/native_runtime', () => ({ isNativePlatform: vi.fn(() => false) }))
vi.mock('../../auto_accounting/services/local_notification_scheduler', () => ({ syncLocalNotifications: vi.fn() }))
vi.mock('../../transactions/stores/use_transaction_store', () => ({
  useTransactionStore: () => ({ initialize: vi.fn() }),
}))

describe('自动记账累计启用天数', () => {
  let store: ReturnType<typeof useSettingsStore>

  async function openStore() {
    setActivePinia(createPinia())
    store = useSettingsStore()
    await store.initialize()
    expect(store.error).toBe('')
  }

  beforeAll(async () => {
    await repository.initialize()
  })

  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', new EventTarget())
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59))
    await repository.setRaw(SETTINGS_KEYS.autoAccounting, JSON.stringify({ enabled: true, startedAt: null }))
  })

  afterEach(() => {
    store?.$dispose()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.resetAllMocks()
  })

  it('启用当日计 1 天，跨年零点刷新，重复初始化不叠加定时器', async () => {
    await openStore()
    await store.initialize()
    expect(store.autoAccountingDays).toBe(1)
    vi.advanceTimersByTime(999)
    expect(store.autoAccountingDays).toBe(1)
    vi.advanceTimersByTime(1)
    expect(store.autoAccountingDays).toBe(2)
    expect(vi.getTimerCount()).toBe(1)
    store.$dispose()
    window.dispatchEvent(new Event('focus'))
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([new Date(2026, 2, 8), new Date(2026, 10, 1)])(
    '按当地下一次零点换日，覆盖纽约夏令时切换日 %s',
    async (start) => {
      vi.setSystemTime(start)
      await openStore()
      const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      vi.advanceTimersByTime(next.getTime() - start.getTime() - 1)
      expect(store.autoAccountingDays).toBe(1)
      vi.advanceTimersByTime(1)
      expect(store.autoAccountingDays).toBe(2)
    },
  )

  it('网页休眠多日，恢复时立即补齐并重新排程', async () => {
    await openStore()
    expect(store.autoAccountingDays).toBe(1)
    vi.setSystemTime(new Date(2027, 0, 3, 23, 58))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(store.autoAccountingDays).toBe(4)
    vi.advanceTimersByTime(120_000)
    expect(store.autoAccountingDays).toBe(5)
  })

  it('原生应用恢复时补齐，销毁时移除监听', async () => {
    vi.mocked(isNativePlatform).mockReturnValue(true)
    await openStore()
    expect(store.autoAccountingDays).toBe(1)
    vi.setSystemTime(new Date(2027, 0, 5))
    appStateChange({ isActive: true })
    expect(store.autoAccountingDays).toBe(6)
    store.$dispose()
    await Promise.resolve()
    expect(remove).toHaveBeenCalledOnce()
  })

  it('旧版启用记录按本地日期累计，关闭后跨重启暂停，同日重开不重复', async () => {
    const startedAt = new Date(2026, 11, 29, 23, 59, 59, 999).getTime()
    await repository.setRaw(SETTINGS_KEYS.autoAccounting, JSON.stringify({
      enabled: true, startedAt, channels: { sms: false },
    }))
    await openStore()
    expect(store.autoAccountingDays).toBe(3)
    await store.setAutoAccountingEnabled(false)
    expect(store.autoAccountingDays).toBe(3)
    store.$dispose()
    await openStore()
    await store.setAutoAccountingEnabled(true)
    expect(store.autoAccountingDays).toBe(3)
    vi.advanceTimersByTime(1000)
    await store.setAutoAccountingEnabled(false)
    expect(store.autoAccountingDays).toBe(4)
    store.$dispose()
    vi.setSystemTime(new Date(2027, 0, 9))
    await openStore()
    expect(store.autoAccountingDays).toBe(4)
    await store.setAutoAccountingEnabled(true)
    await store.setAutoAccountingEnabled(true)
    expect(store.autoAccountingDays).toBe(5)
    store.$dispose()
    vi.setSystemTime(new Date(2027, 0, 11))
    await openStore()
    expect(store.autoAccountingDays).toBe(7)
    expect(store.autoAccounting).toMatchObject({ enabled: true, startedAt, channels: { sms: false } })
  })

  it.each([null, new Date(2026, 11, 1).getTime()])('旧版关闭时只计已知启用日，保留开关：%s', async (startedAt) => {
    await repository.setRaw(SETTINGS_KEYS.autoAccounting, JSON.stringify({
      enabled: false, startedAt, channels: { wechat: false },
    }))
    await openStore()
    expect(store.autoAccounting).toMatchObject({ enabled: false, channels: { wechat: false } })
    const days = startedAt == null ? 0 : 1
    expect(store.autoAccountingDays).toBe(days)
    vi.advanceTimersByTime(1000)
    expect(store.autoAccountingDays).toBe(days)
    await store.setAutoAccountingEnabled(true)
    expect(store.autoAccountingDays).toBe(days + 1)
    expect(store.autoAccounting.startedAt).toBe(startedAt ?? Date.now())
  })
})
