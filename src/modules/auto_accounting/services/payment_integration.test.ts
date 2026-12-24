import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { handlePaymentEvent } from './auto_accounting_runtime'

const require = createRequire(import.meta.url)
const repository = new SqliteTransactionRepository(() => require.resolve('sql.js/dist/sql-wasm.wasm'))
const postedAt = 1_700_000_000_000

function payment(packageName: string, title: string, text: string, offset = 0): RawPaymentEvent {
  return {
    channel: packageName === 'android.telephony.sms' ? 'sms' : 'unknown',
    eventId: crypto.randomUUID(), postedAt: postedAt + offset, packageName, title, text,
  }
}

describe('模拟系统事件 → 解析 → 实际 SQLite 入账', () => {
  beforeAll(async () => {
    setActivePinia(createPinia())
    await repository.initialize()
  })

  it.each([
    ['android.telephony.sms', '95555', '【招商银行】尾号1234卡消费人民币1,234.56元，余额2345元', '短信自动记账', 123456, 'account:bank'],
    ['android.telephony.sms', '10086', '【中国移动】套餐已扣费18.00元', '短信自动记账', 1800, 'account:platform'],
    ['android.telephony.sms', '95188', '【支付宝】您已支付25.00元', '短信自动记账', 2500, 'account:alipay'],
    ['com.tencent.mm', '微信支付', '向测试商户支付12.34元', '微信通知记账', 1234, 'account:wechat'],
    ['com.eg.android.AlipayGphone', '支付宝', '支付成功，付款金额：¥41.20', '支付宝通知记账', 4120, 'account:alipay'],
    ['com.unionpay', '云闪付', '尾号1234卡消费人民币52.00元', '云闪付通知记账', 5200, 'account:card'],
    ['com.jingdong.app.mall', '京东支付', '实付金额：89.90元', '京东通知记账', 8990, 'account:platform'],
    ['com.taobao.taobao', '淘宝', '订单已支付，支付宝实付 30元', '淘宝通知记账', 3000, 'account:alipay'],
    ['com.sankuai.meituan', '美团外卖', '微信支付成功 15.60元', '美团通知记账', 1560, 'account:wechat'],
    ['com.ss.android.ugc.aweme', '抖音支付', '支付成功，实付80.03元', '抖音通知记账', 8003, 'account:platform'],
  ])('%s 入账，原事件重放不重复', async (pkg, title, text, sourceTag, amount, accountId) => {
    const event = payment(pkg, title, text)
    expect(await handlePaymentEvent(event)).toBe('inserted')
    expect(await handlePaymentEvent(event)).toBe('duplicate')
    const rows = (await repository.listTransactions()).filter((row) => row.amount === amount)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ sourceTag, accountId, flowType: 'EXPENSE' })
    expect(rows[0].remark).not.toContain('余额')
  })

  it.each([
    ['android.telephony.sms', '10600009999', '【示例农信】尾号6677账户存现人民币3,001.00元，余额9999元', 300100, '短信自动记账', 'account:card'],
    ['com.tencent.mm', '微信（分身）', '[2条] 微信收款助手：二维码收款到账￥31.02', 3102, '微信通知记账', 'account:wechat'],
    ['com.eg.android.AlipayGphone', '支付宝', '收到一笔转账，金额：31.03元', 3103, '支付宝通知记账', 'account:alipay'],
    ['com.unionpay', '云闪付', '银联收款成功，实收31.04元', 3104, '云闪付通知记账', 'account:card'],
    ['com.jingdong.app.mall', '京东支付', '退款已到账，退款金额31.05元', 3105, '京东通知记账', 'account:platform'],
    ['com.taobao.taobao', '淘宝', '退款成功，退款金额31.06元，原支付金额55元', 3106, '淘宝通知记账', 'account:platform'],
    ['com.sankuai.meituan', '美团外卖', '退款成功，退款金额31.07元，已退至支付宝', 3107, '美团通知记账', 'account:alipay'],
    ['com.ss.android.ugc.aweme', '抖音支付', '退款到账31.08元', 3108, '抖音通知记账', 'account:platform'],
  ])('%s 收款或已到账退款只入账一次', async (pkg, title, text, amount, sourceTag, accountId) => {
    const event = payment(pkg, title, text)
    expect(await handlePaymentEvent(event)).toBe('inserted')
    expect(await handlePaymentEvent(event)).toBe('duplicate')
    const rows = (await repository.listTransactions()).filter(row => row.amount === amount)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ sourceTag, accountId, flowType: 'INCOME' })
    expect(rows[0].remark).not.toContain('余额')
  })

  it.each([
    ['android.telephony.sms', '10600009999', '【示例农信】您正在转账200元，动态口令123456'],
    ['com.tencent.mm', '微信（分身）', '[2条] 好友：我向你转账200元'],
    ['com.tencent.mm', '微信支付', '转账200元，等待对方收款'],
    ['com.eg.android.AlipayGphone', '支付宝', '今日收款金额200元，共3笔'],
    ['com.unionpay', '云闪付', '消费提醒，尾号1234卡可用余额200元'],
    ['com.jingdong.app.mall', '京东支付', '白条待还款200元'],
    ['com.taobao.taobao', '淘宝', '订单待付款，实付金额200元'],
    ['com.sankuai.meituan', '美团', '下单预计实付200元'],
    ['com.ss.android.ugc.aweme', '抖音支付', '退款申请处理中，退款金额200元'],
  ])('%s 非成交消息不写账本', async (pkg, title, text) => {
    const before = await repository.listTransactions()
    expect(await handlePaymentEvent(payment(pkg, title, text))).toBe('unparsed')
    expect(await repository.listTransactions()).toEqual(before)
  })

  it('微信不同标题统一记账，独立同额交易不合并，同单号更新不重复', async () => {
    const first = payment('com.tencent.mm', '微信', '微信支付：已支付26.37元，交易单号：TESTWX001')
    const second = payment('com.tencent.mm', '微信2 （微信分身）', '微信支付：已支付26.37元，交易单号：TESTWX002')
    expect(await handlePaymentEvent(first)).toBe('inserted')
    expect(await handlePaymentEvent(second)).toBe('inserted')
    expect(await handlePaymentEvent({ ...second, title: '微信', eventId: '同单号更新' })).toBe('duplicate')
    const rows = (await repository.listTransactions()).filter(row => row.amount === 2637)
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).toMatchObject({
        accountId: 'account:wechat', merchant: '微信', flowType: 'EXPENSE',
        remark: '微信通知记账', sourceTag: '微信通知记账',
      })
    }
  })

  it('模拟扫码付款凭证与转账完成通知，保留各自的投递时间', async () => {
    const scan = payment('com.tencent.mm', '微信支付', '交易凭证\n交易类型：扫二维码付款-给测试摊位\n付款金额：￥80.00')
    const transfer = payment('com.tencent.mm', '微信支付', '转账完成，转给测试房东\n对方已收款，转账金额：¥200.00')
    scan.postedAt = new Date(2026, 11, 20, 12, 55).getTime()
    transfer.postedAt = new Date(2026, 11, 20, 16, 45).getTime()
    expect(await handlePaymentEvent(scan)).toBe('inserted')
    expect(await handlePaymentEvent(transfer)).toBe('inserted')
    const rows = (await repository.listTransactions()).filter(row => [8000, 20000].includes(row.amount))
    expect(rows).toHaveLength(2)
    const common = { accountId: 'account:wechat', flowType: 'EXPENSE', sourceTag: '微信通知记账' }
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ ...common, amount: 8000, merchant: '测试摊位', transactedAt: scan.postedAt }),
      expect.objectContaining({ ...common, amount: 20000, merchant: '测试房东', transactedAt: transfer.postedAt }),
    ]))
  })

  it('同一笔平台、钱包、银行短信一对一关联，同额第二笔和反向交易不合并', async () => {
    const sms = payment('android.telephony.sms', '95588', '微信支付支出66.66元，余额500元', 5000)
    const wallet = payment('com.tencent.mm', '微信支付', '已支付66.66元')
    const platform = payment('com.sankuai.meituan', '美团', '微信支付成功66.66元', 2000)
    expect(await handlePaymentEvent(wallet)).toBe('inserted')
    expect(await handlePaymentEvent(sms)).toBe('duplicate')
    expect(await handlePaymentEvent(platform)).toBe('duplicate')
    expect(await handlePaymentEvent(sms)).toBe('duplicate')
    expect(await handlePaymentEvent({ ...wallet, eventId: '另一笔' })).toBe('inserted')
    expect(await handlePaymentEvent({ ...sms, eventId: '另一条短信' })).toBe('duplicate')
    expect(await handlePaymentEvent(payment('com.tencent.mm', '微信支付', '收到转账66.66元'))).toBe('inserted')
    expect(await handlePaymentEvent(payment('com.unionpay', '云闪付', '消费66.66元'))).toBe('inserted')
    const rows = (await repository.listTransactions()).filter((row) => row.amount === 6666)
    expect(rows).toHaveLength(4)
    expect(rows.filter((row) => row.flowType === 'INCOME')).toHaveLength(1)
  })

  it('先到的短信关联支付宝，非招行不归入招行，超出窗口仍能入账', async () => {
    const sms = payment('android.telephony.sms', '95533', '【建设银行】尾号2233卡支付宝扣款45.60元')
    expect(await handlePaymentEvent(sms)).toBe('inserted')
    const wallet = payment('com.eg.android.AlipayGphone', '支付宝', '支付成功45.60元')
    expect(await handlePaymentEvent(wallet)).toBe('duplicate')
    expect(await handlePaymentEvent({ ...wallet, eventId: '稍后支付', postedAt: postedAt + 120000 })).toBe('inserted')
    const bank = (await repository.listTransactions()).find((row) => row.amount === 4560 && row.accountId === 'account:card')
    expect(bank?.remark).toContain('尾号2233')
  })

  it('同一条银行短信重放不重复，正文不同的同额短信仍各自入账', async () => {
    const text = '【中国农业银行】微信支付微信转账于12月24日08:11向您尾号1234账户完成财付通交易人民币10.00，余额100.00'
    const live = payment('android.telephony.sms', '95599', text)
    expect(await handlePaymentEvent(live)).toBe('inserted')
    expect(await handlePaymentEvent({ ...live, postedAt: live.postedAt + 1800 })).toBe('duplicate')
    const later = payment(
      'android.telephony.sms',
      '95599',
      '【中国农业银行】微信支付微信转账于12月24日08:33向您尾号1234账户完成财付通交易人民币10.00，余额110.00',
      240_000,
    )
    expect(await handlePaymentEvent(later)).toBe('inserted')
    const rows = (await repository.listTransactions()).filter((row) => row.amount === 1000 && row.flowType === 'INCOME')
    expect(rows).toHaveLength(2)
  })

  it('折叠通知里的两笔扫码付款分别入账', async () => {
    const folded = payment(
      'com.tencent.mm',
      '微信支付',
      '已支付¥3.00\n已支付¥5.00',
    )
    expect(await handlePaymentEvent(folded)).toBe('inserted')
    const rows = (await repository.listTransactions()).filter((row) => [300, 500].includes(row.amount))
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.amount).sort((a, b) => a - b)).toEqual([300, 500])
    expect(await handlePaymentEvent(folded)).toBe('duplicate')
  })

  it('同一交易单号的通知更新保留一笔，不接受未知来源和待支付提醒', async () => {
    const order = payment('com.taobao.taobao', '淘宝', '订单号:12345678，实付29.90元')
    expect(await handlePaymentEvent(order)).toBe('inserted')
    expect(await handlePaymentEvent({ ...order, eventId: '通知更新' })).toBe('duplicate')
    expect(await handlePaymentEvent({ ...order, packageName: 'example.app', channel: 'taobao' })).toBe('unsupported')
    expect(await handlePaymentEvent({ ...order, text: '订单待支付29.90元' })).toBe('unparsed')
  })
})
