import { describe, expect, it } from 'vitest'
import { parsePaymentText, toAutoAccountingDraft } from './payment_parser'

describe('payment_parser', () => {
  it('parses alipay expense notification', () => {
    const parsed = parsePaymentText(
      '支付宝',
      '你向星巴克支付了￥32.00元',
      1_700_000_000_000,
    )
    expect(parsed).not.toBeNull()
    expect(parsed?.amountCents).toBe(3200)
    expect(parsed?.flowType).toBe('EXPENSE')
    expect(parsed?.merchant).toContain('星巴克')
  })

  it('parses bank sms income', () => {
    const parsed = parsePaymentText(
      '95588',
      '尾号1234账户收入1000.00元，余额5000.00元。',
      1_700_000_000_000,
    )
    expect(parsed?.amountCents).toBe(100000)
    expect(parsed?.flowType).toBe('INCOME')
  })

  it('builds draft with externalId', async () => {
    const parsed = parsePaymentText('微信支付', '已支付￥18.50给美团外卖', Date.now())
    expect(parsed).not.toBeNull()
    const draft = await toAutoAccountingDraft('wechat', parsed!, 'evt-1')
    expect(draft.accountId).toBe('account:wechat')
    expect(draft.sourceTag).toBe('微信通知记账')
    expect(draft.externalId).toBeTruthy()
    expect(draft.amount).toBe(1850)
  })

  it('returns null when amount missing', () => {
    expect(parsePaymentText('微信', '你有一条新消息', Date.now())).toBeNull()
  })
})
