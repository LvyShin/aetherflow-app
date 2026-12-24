import { describe, expect, it } from 'vitest'
import { prepareDeviceReview } from './device_review'

const end = Date.parse('2026-12-23T22:00:00+08:00')

function sms(text: string, postedAt = end - 60_000) {
  return {
    channel: 'sms' as const,
    packageName: 'android.telephony.sms',
    eventId: `sms:${text.length}:${postedAt}`,
    title: '95599',
    text,
    postedAt,
  }
}

describe('device_review 银行短信可信回执', () => {
  it('农业银行微信转账和扫码扣款短信可自动补录', async () => {
    const events = [
      sms('【中国农业银行】您尾号1234账户12月21日20:45向微信转账完成微信支付交易人民币-1200.00，余额390.44，详见掌银。'),
      sms('【中国农业银行】您尾号1234账户12月23日21:11向微信支付扫二维码付款完成财付通交易人民币-30.00，余额279.91，详见掌银。'),
      sms('【中国农业银行】微信支付微信转账于12月21日00:33向您尾号1234账户完成财付通交易人民币10.00，余额147.44，详见掌银。'),
    ]
    const review = await prepareDeviceReview({
      events, end, truncated: false, smsUnavailable: false, notificationsUnavailable: false,
    }, ['sms'])
    expect(review.unparsed).toEqual([])
    expect(review.candidates.map(row => [row.draft.flowType, row.draft.amount, row.trusted])).toEqual([
      ['EXPENSE', 120000, true],
      ['EXPENSE', 3000, true],
      ['INCOME', 1000, true],
    ])
  })

  it('已完成的微信转账通知可自动补录', async () => {
    const postedAt = end - 60_000
    const review = await prepareDeviceReview({
      events: [
        {
          channel: 'wechat', packageName: 'com.tencent.mm', eventId: 'nl:transfer-out',
          title: '微信支付', text: '转账完成，转给收款人甲\n对方已收款，转账金额：¥1200.00', postedAt,
        },
        {
          channel: 'wechat', packageName: 'com.tencent.mm', eventId: 'nl:transfer-in',
          title: '微信', text: '你已收款，转账金额：¥20.00，已存入零钱', postedAt,
        },
        {
          channel: 'wechat', packageName: 'com.tencent.mm', eventId: 'nl:transfer-pending',
          title: '微信支付', text: '你已向好友转账200元，等待对方收款', postedAt,
        },
      ],
      end, truncated: false, smsUnavailable: false, notificationsUnavailable: false,
    }, ['wechat'])
    expect(review.candidates.map(row => [row.draft.flowType, row.draft.amount, row.trusted])).toEqual([
      ['EXPENSE', 120000, true],
      ['INCOME', 2000, true],
    ])
    expect(review.unparsed).toEqual(['nl:transfer-pending'])
  })

  it('折叠通知中的两笔扫码付款拆成两条补录候选', async () => {
    const postedAt = end - 60_000
    const review = await prepareDeviceReview({
      events: [{
        channel: 'wechat', packageName: 'com.tencent.mm', eventId: 'nl:folded-scan',
        title: '微信支付', text: '已支付¥3.00\n已支付¥5.00', postedAt,
      }],
      end, truncated: false, smsUnavailable: false, notificationsUnavailable: false,
    }, ['wechat'])
    expect(review.unparsed).toEqual([])
    expect(review.candidates.map(row => row.draft.amount).sort((a, b) => a - b)).toEqual([300, 500])
  })

  it('未完成或金额冲突的银行短信仍不可信', async () => {
    const review = await prepareDeviceReview({
      events: [
        sms('【中国农业银行】您尾号1234账户转账中，转账金额人民币200.00元，余额300.00元。'),
        sms('【中国农业银行】您尾号1234账户12月21日20:45向微信转账完成微信支付交易人民币-1200.00，另扣手续费人民币-2.00，余额390.44。'),
      ],
      end, truncated: false, smsUnavailable: false, notificationsUnavailable: false,
    }, ['sms'])
    expect(review.candidates.every(row => !row.trusted)).toBe(true)
  })
})
