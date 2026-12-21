import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DevicePayments, RawPaymentEvent, ReviewConsent } from '../../../plugins/auto_accounting'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { reviewStart } from '../../transactions/services/reconciliation'
import { handlePaymentEvent } from './auto_accounting_runtime'
import {
  changeReviewConsent, deviceMessage, deviceResult, manualReviewBusy, reviewConsent, runDeviceReview, scanning,
} from './automatic_review'

const native = vi.hoisted(() => ({
  getReviewConsent: vi.fn(), setReviewConsent: vi.fn(), scanRecentPayments: vi.fn(),
  settings: { enabled: true, channels: { sms: true, wechat: true } },
  platform: 'android',
}))
vi.mock('../../../plugins/auto_accounting', () => ({ AutoAccounting: native }))
vi.mock('../../../shared/platform/native_runtime', () => ({ getPlatformName: () => native.platform }))
vi.mock('../../settings/stores/use_settings_store', () => ({
  useSettingsStore: () => ({ autoAccounting: native.settings, initialize: vi.fn() }),
}))

const require = createRequire(import.meta.url)
const repository = new SqliteTransactionRepository(() => require.resolve('sql.js/dist/sql-wasm.wasm'))
const end = new Date(2026, 11, 21, 18).getTime()
function sms(text: string): RawPaymentEvent {
  return {
    channel: 'sms', packageName: 'android.telephony.sms', eventId: `sms:${crypto.randomUUID()}`,
    title: '95588', text, postedAt: end - 60_000,
  }
}
function notice(text: string): RawPaymentEvent {
  return {
    channel: 'wechat', packageName: 'com.tencent.mm', eventId: `nl:${crypto.randomUUID()}`,
    title: '微信支付', text, postedAt: end,
  }
}
function input(...events: RawPaymentEvent[]): DevicePayments {
  return { events, end, truncated: false, smsUnavailable: false, notificationsUnavailable: false }
}

describe('本机自动补录：显式授权、复核和 SQLite 幂等', () => {
  beforeAll(async () => {
    setActivePinia(createPinia())
    await repository.initialize()
    await useTransactionStore().initialize()
  })
  beforeEach(async () => {
    vi.resetAllMocks()
    vi.spyOn(Date, 'now').mockReturnValue(end)
    native.platform = 'android'
    native.settings.enabled = true
    native.settings.channels = { sms: true, wechat: true }
    native.setReviewConsent.mockImplementation(async (scope: ReviewConsent) => {
      native.getReviewConsent.mockResolvedValue(scope)
      return scope
    })
    native.getReviewConsent.mockResolvedValue({ enabled: false, sms: false })
    await runDeviceReview()
  })
  afterEach(() => {
    manualReviewBusy.value = false
    vi.restoreAllMocks()
  })

  it('未同意、取消、非安卓、手动核对中均不读历史，也不自动申请权限', async () => {
    expect(native.setReviewConsent).not.toHaveBeenCalled()
    native.setReviewConsent.mockRejectedValueOnce(new Error('已取消自动对账'))
    await changeReviewConsent(true)
    expect(deviceMessage.value).toContain('取消')
    expect(reviewConsent.value.enabled).toBe(false)
    native.getReviewConsent.mockResolvedValue({ enabled: true, sms: true })
    native.platform = 'web'
    await runDeviceReview()
    native.platform = 'android'
    manualReviewBusy.value = true
    await runDeviceReview()
    expect(native.scanRecentPayments).not.toHaveBeenCalled()
  })

  it('通知单独授权不因短信来源后来打开而扩大；总开关与来源开关在读取前过滤', async () => {
    native.settings.channels.sms = false
    native.scanRecentPayments.mockResolvedValue(input(sms('尾号1234消费10.01元')))
    await changeReviewConsent(true)
    expect(native.setReviewConsent).toHaveBeenCalledWith({ enabled: true, sms: false })
    native.settings.channels.sms = true
    await runDeviceReview()
    expect(native.scanRecentPayments).toHaveBeenLastCalledWith({ channels: ['wechat'] })
    expect(deviceResult.value?.inserted).toBe(0)
    native.settings.enabled = false
    await runDeviceReview()
    native.settings.enabled = true
    native.settings.channels.wechat = false
    await runDeviceReview()
    expect(native.scanRecentPayments).toHaveBeenCalledTimes(2)
  })

  it('已授权多次触发合并为一轮；双来源仅写一次，删除后重扫及队列重放不恢复', async () => {
    const bank = sms('【工商银行】尾号1234卡消费人民币10.02元，余额9001元')
    const wallet = notice('支付成功10.03元，交易单号:ORDER1003')
    native.getReviewConsent.mockResolvedValue({ enabled: true, sms: true })
    native.scanRecentPayments.mockResolvedValue(input(bank, wallet))
    await Promise.all([runDeviceReview(), runDeviceReview(), runDeviceReview(), handlePaymentEvent(wallet)])
    expect(native.scanRecentPayments).toHaveBeenCalledTimes(1)
    expect(deviceResult.value).toMatchObject({ inserted: 2, known: 0, pending: [] })
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 0, known: 2 })
    const ledger = useTransactionStore()
    const saved = ledger.transactions.filter(row => [1002, 1003].includes(row.amount))
    expect(saved).toHaveLength(2)
    expect(JSON.stringify(saved)).not.toContain('余额9001')
    await ledger.deleteTransactions(saved.map(row => row.id))
    native.scanRecentPayments.mockResolvedValue(input(bank, { ...wallet, eventId: '更新的单号通知' }))
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 0, deleted: 2 })
    expect(await handlePaymentEvent(bank)).toBe('duplicate')
    expect(ledger.transactions.some(row => [1002, 1003].includes(row.amount))).toBe(false)
  })

  it('同渠道同额有不同单号时独立补录，重复扫描不重记，跨渠道无单号仍需复核', async () => {
    const first = notice('支付成功26.37元，交易单号:WX260001')
    const second = notice('支付成功26.37元，交易单号:WX260002')
    const third = notice('支付成功26.37元，交易单号:WX260003')
    native.scanRecentPayments.mockResolvedValue(input(first, second))
    await changeReviewConsent(true)
    expect(deviceResult.value).toMatchObject({ inserted: 2, pending: [] })
    native.scanRecentPayments.mockResolvedValue(input(first, second, third))
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 1, known: 2 })
    native.scanRecentPayments.mockResolvedValue(input(first, second, third, sms('尾号1234消费26.37元')))
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 0, known: 3 })
    expect(deviceResult.value?.pending).toHaveLength(1)
  })

  it('同额、跨来源、已删除的相似手记和重复候选均保留复核，不被实时队列再次写入', async () => {
    const ledger = useTransactionStore()
    const manual = {
      accountId: ledger.accounts[0].id, categoryId: ledger.categories.find(row => row.flowType === 'EXPENSE')!.id,
      flowType: 'EXPENSE' as const, transactedAt: end - 3600_000, sourceTag: '手动记账', merchant: '早餐', remark: '',
    }
    const id = await ledger.createTransaction({ ...manual, amount: 1011 })
    await ledger.deleteTransaction(id)
    await ledger.createTransaction({ ...manual, amount: 1012 })
    const repeated = sms('尾号1234消费10.13元')
    const wallet = notice('已支付10.14元')
    native.scanRecentPayments.mockResolvedValue(input(
      sms('尾号1234消费10.11元'), sms('尾号1234消费10.12元'), repeated, repeated,
      sms('尾号1234消费10.14元'), wallet,
    ))
    await changeReviewConsent(true)
    expect(deviceResult.value).toMatchObject({ inserted: 0, duplicates: 1 })
    expect(deviceResult.value?.pending).toHaveLength(5)
    expect(await handlePaymentEvent(wallet)).toBe('unparsed')
    expect(await handlePaymentEvent(repeated)).toBe('unparsed')
    native.scanRecentPayments.mockResolvedValue(input(sms('尾号1234消费10.14元')))
    await runDeviceReview()
    expect(deviceResult.value?.inserted).toBe(0)
  })

  it('边界内仅接受可信成交，过滤伪包名、范围外、验证码、营销和不明确金额', async () => {
    const bank = sms('尾号1234消费10.21元')
    native.scanRecentPayments.mockResolvedValue(input(
      { ...bank, postedAt: reviewStart(end) }, { ...bank, postedAt: reviewStart(end) - 1 },
      { ...bank, postedAt: end + 1 }, { ...bank, packageName: 'fake' }, { ...bank, channel: 'wechat' },
      sms('验证码123456，支付10.22元'), sms('尾号1234消费10.23元，已支付10.24元'),
      sms('消费券已放入卡包，10.25元'), notice('付款金额：10.26元'),
      { ...sms('尾号1234消费10.27元'), title: '106123456789' },
      notice('已付款10.28元，实付10.29元'), notice('退款成功10.30元'),
    ))
    await changeReviewConsent(true)
    expect(deviceResult.value).toMatchObject({ inserted: 1, unparsed: 3 })
    expect(deviceResult.value?.pending).toHaveLength(4)
    expect(JSON.stringify(deviceResult.value)).not.toContain('验证码')
  })

  it('权限撤销时不再处理对应来源；失败后能重试并保留截断提示', async () => {
    native.scanRecentPayments.mockRejectedValueOnce(new Error('系统不可用'))
      .mockResolvedValueOnce({ ...input(sms('尾号1234消费10.31元'), notice('已支付10.32元')), smsUnavailable: true })
      .mockResolvedValueOnce({ ...input(notice('已支付10.33元')), notificationsUnavailable: true, truncated: true })
    await changeReviewConsent(true)
    expect(deviceMessage.value).toContain('未完成')
    expect(scanning.value).toBe(false)
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 1, smsUnavailable: true })
    await runDeviceReview()
    expect(deviceResult.value).toMatchObject({ inserted: 0, notificationsUnavailable: true, truncated: true })
    expect(native.setReviewConsent).toHaveBeenCalledTimes(1)
  })

  it('通知栏不可读时仍核对已捕获通知，条件式付款文案和预扣费不自动补录', async () => {
    native.scanRecentPayments.mockResolvedValue({
      ...input(notice('收款到账10.51元'), notice('如已支付10.52元，请忽略'), sms('尾号1234卡将消费10.53元')),
      notificationTrayUnavailable: true,
    })
    await changeReviewConsent(true)
    expect(deviceResult.value).toMatchObject({ inserted: 1, notificationTrayUnavailable: true })
    expect(deviceResult.value?.pending.map(row => row.draft.amount)).toEqual([1052, 1053])
    expect(useTransactionStore().transactions.find(row => row.amount === 1051)?.flowType).toBe('INCOME')
  })

  it.each(['关闭扫描', '关闭来源', '关闭自动记账', '跨日'])('扫描中%s会阻止过期结果写账', async action => {
    native.getReviewConsent.mockResolvedValue({ enabled: true, sms: true })
    native.scanRecentPayments.mockImplementation(async () => {
      if (action === '关闭扫描') await changeReviewConsent(false)
      if (action === '关闭来源') native.settings.channels.sms = false
      if (action === '关闭自动记账') native.settings.enabled = false
      if (action === '跨日') vi.mocked(Date.now).mockReturnValue(end + 86_400_000)
      return input(sms('尾号1234消费10.41元'))
    })
    await runDeviceReview()
    expect(deviceResult.value).toBeUndefined()
    expect(useTransactionStore().transactions.some(row => row.amount === 1041)).toBe(false)
  })
})
