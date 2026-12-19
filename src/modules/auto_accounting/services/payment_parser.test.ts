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

  it.each([
    ['微信支付', '收到转账18.50元', 1850, 'INCOME'],
    ['微信红包', '你领取了一个红包1.00元', 100, 'INCOME'],
    ['支付宝', '打车支付成功，实付17.77元', 1777, 'EXPENSE'],
    ['微信支付', '你向测试商户转账 18.50', 1850, 'EXPENSE'],
    ['微信支付', '对方已收款，转账金额：¥50.00', 5000, 'EXPENSE'],
    ['微信收款助手', '微信收款 ３０．５０元', 3050, 'INCOME'],
    ['支付宝', '你有一条新消息\n付款成功，实付￥9.90，已优惠5元', 990, 'EXPENSE'],
    ['云闪付', '尾号1234卡消费人民币1,234.56元，余额2,500.00元', 123456, 'EXPENSE'],
    ['京东支付', '支付成功，订单金额99元，实付89.00元，优惠10元', 8900, 'EXPENSE'],
    ['淘宝', '退款成功，退款金额￥15.90，原支付99元', 1590, 'INCOME'],
    ['美团外卖', '订单已支付，实际支付 21.80 元，配送费3元', 2180, 'EXPENSE'],
    ['抖音支付', '交易成功，付款金额: 12.88元', 1288, 'EXPENSE'],
    ['95555', '扣款人民币18.50，余额300元', 1850, 'EXPENSE'],
    ['95555', '【招商银行】尾号1234卡12月19日13:19快捷支付扣款人民币1,008.00元，余额2,010元。', 100800, 'EXPENSE'],
    ['95588', '您尾号1234账户转账人民币18.50，手续费1.00元。', 1850, 'EXPENSE'],
    ['95533', '您尾号1234的储蓄卡转入人民币1200.00元，余额3000元', 120000, 'INCOME'],
    ['95599', '尾号1234账户消费CNY 68.00，可用余额100.00元', 6800, 'EXPENSE'],
    ['95566', '您尾号1234借记卡于12月19日跨行转出500.00元，手续费0.00元', 50000, 'EXPENSE'],
    ['95580', '交易提醒：尾号1234卡支出人民币55.00元，余额100元', 5500, 'EXPENSE'],
  ])('解析 %s：%s', (title, text, cents, flowType) => {
    expect(parsePaymentText(title, text, Date.now())).toMatchObject({ amountCents: cents, flowType })
  })

  it.each([
    '已支付，余额300.00元', '交易时间13:14，卡尾号1234，支付成功', '您有一笔18.50元的订单待支付',
    '优惠券已到账，满100元减10元', '支付失败，余额100元', '支付验证码123456，金额20元',
    '退款申请处理中 15.00元', '支付成功，实付12元，实付20元', '你有3条新消息',
    '本期信用卡应还款500元', '订单号123456789，待付款12.80元', '可用额度888元',
    '消费USD 23.00', '支付0.00元，余额99元', '支付成功，手续费3元', '支付成功，优惠10元',
  ])('不把非交易或不明确金额入账：%s', (text) => {
    expect(parsePaymentText('微信支付', text, Date.now())).toBeNull()
  })

  it.each(['2元消费券已放入卡包', '2元消费红包已放入卡包', '消费2元享折扣'])('拒绝卡包营销：%s', text => {
    expect(parsePaymentText('卡包', text, Date.now())).toBeNull()
  })

  it('不把原转账退还作为新的收入', () => {
    expect(parsePaymentText('微信支付', '转账10元，已退还', Date.now())).toBeNull()
  })
})
