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

  it('同一交易单号的通知更新保留一笔，不接受未知来源和待支付提醒', async () => {
    const order = payment('com.taobao.taobao', '淘宝', '订单号:12345678，实付29.90元')
    expect(await handlePaymentEvent(order)).toBe('inserted')
    expect(await handlePaymentEvent({ ...order, eventId: '通知更新' })).toBe('duplicate')
    expect(await handlePaymentEvent({ ...order, packageName: 'example.app', channel: 'taobao' })).toBe('unsupported')
    expect(await handlePaymentEvent({ ...order, text: '订单待支付29.90元' })).toBe('unparsed')
  })
})
