import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import {
  accountingError,
  handlePaymentEvent,
  processPendingPayments,
  startNativeIntegrations,
  stopNativeIntegrations,
} from './auto_accounting_runtime'

const mocks = vi.hoisted(() => ({
  settings: { enabled: true, channels: { wechat: true, sms: true } },
  getPendingEvents: vi.fn(),
  getReviewConsent: vi.fn(),
  scanRecentPayments: vi.fn(),
  finishEvent: vi.fn(),
  importTransactions: vi.fn(),
  addListener: vi.fn(),
  onResume: vi.fn(),
}))

vi.mock('../../../shared/platform/native_runtime', () => ({ getPlatformName: () => 'android' }))
vi.mock('../../../plugins/auto_accounting', () => ({ AutoAccounting: mocks }))
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.onResume } }))
vi.mock('../../settings/stores/use_settings_store', () => ({
  useSettingsStore: () => ({ initialize: vi.fn(), autoAccounting: mocks.settings }),
}))
vi.mock('../../transactions/stores/use_transaction_store', () => ({
  useTransactionStore: () => ({ initialize: vi.fn(), importTransactions: mocks.importTransactions }),
}))

const event: RawPaymentEvent = {
  eventId: 'test-1', channel: 'wechat', packageName: 'com.tencent.mm',
  postedAt: 1_700_000_000_000, title: '微信支付', text: '向测试商户支付12.34元',
}

describe('自动记账事件确认', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.settings.enabled = true
    mocks.settings.channels.wechat = true
    mocks.getPendingEvents.mockResolvedValue({ events: [] })
    mocks.getReviewConsent.mockResolvedValue({ enabled: false, sms: false })
    mocks.importTransactions.mockResolvedValue({ inserted: 1, duplicates: 0 })
    mocks.addListener.mockResolvedValue({ remove: vi.fn() })
    mocks.onResume.mockResolvedValue({ remove: vi.fn() })
  })

  afterEach(stopNativeIntegrations)

  it('区分总开关、渠道开关、未知来源与缺少金额', async () => {
    expect(await handlePaymentEvent({ ...event, text: '支付成功' })).toBe('unparsed')
    expect(await handlePaymentEvent({ ...event, channel: 'unknown', packageName: 'test' })).toBe('unsupported')
    mocks.settings.channels.wechat = false
    expect(await handlePaymentEvent(event)).toBe('channelDisabled')
    mocks.settings.enabled = false
    expect(await handlePaymentEvent(event)).toBe('disabled')
    expect(mocks.importTransactions).not.toHaveBeenCalled()
  })

  it('启动时读取积压事件，入账完成后才确认，并在恢复时重读', async () => {
    mocks.getPendingEvents.mockResolvedValueOnce({ events: [event] })
    await startNativeIntegrations()
    expect(mocks.addListener).toHaveBeenCalledWith('paymentAvailable', expect.any(Function))
    expect(mocks.importTransactions).toHaveBeenCalledBefore(mocks.finishEvent)
    expect(mocks.finishEvent).toHaveBeenCalledWith({ eventId: event.eventId, outcome: 'inserted' })
    const resume = mocks.onResume.mock.calls[0][1]
    resume({ isActive: false })
    expect(mocks.getPendingEvents).toHaveBeenCalledTimes(1)
    expect(mocks.getReviewConsent).toHaveBeenCalledTimes(1)
    resume({ isActive: true })
    expect(mocks.getPendingEvents).toHaveBeenCalledTimes(2)
    expect(mocks.getReviewConsent).toHaveBeenCalledTimes(2)
    expect(mocks.scanRecentPayments).not.toHaveBeenCalled()
  })

  it('单笔失败不丢弃后续短信，重试使用同一指纹并报告重复', async () => {
    const sms = { ...event, channel: 'sms', packageName: 'android.telephony.sms', eventId: 'sms-1', title: '测试银行', text: '消费20元' }
    mocks.getPendingEvents.mockResolvedValueOnce({ events: [event, sms] })
      .mockResolvedValueOnce({ events: [event] })
    mocks.importTransactions.mockRejectedValueOnce(new Error('本地保存失败'))
      .mockResolvedValueOnce({ inserted: 1, duplicates: 0 })
      .mockResolvedValueOnce({ inserted: 0, duplicates: 1 })
    await processPendingPayments()
    expect(accountingError.value).toContain('重试')
    await processPendingPayments()
    expect(mocks.finishEvent.mock.calls.map(([result]) => result)).toEqual([
      { eventId: 'test-1', outcome: 'failed' },
      { eventId: 'sms-1', outcome: 'inserted' },
      { eventId: 'test-1', outcome: 'duplicate' },
    ])
    const drafts = mocks.importTransactions.mock.calls.map(([items]) => items[0])
    expect(drafts[0].externalId).toBeTruthy()
    expect(drafts[0].externalId).toBe(drafts[2].externalId)
    expect(drafts[1].sourceTag).toBe('短信自动记账')
  })

  it('消费时的多次唤醒合并为一次补读，不并发导入', async () => {
    mocks.getPendingEvents.mockResolvedValueOnce({ events: [event] })
      .mockResolvedValueOnce({ events: [{ ...event, eventId: 'test-2' }] })
    const current = processPendingPayments()
    void processPendingPayments()
    void processPendingPayments()
    expect(mocks.getPendingEvents).toHaveBeenCalledTimes(1)
    await current
    expect(mocks.getPendingEvents).toHaveBeenCalledTimes(2)
    expect(mocks.finishEvent).toHaveBeenCalledTimes(2)
  })
})
