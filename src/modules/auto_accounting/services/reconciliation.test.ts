import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, describe, expect, it } from 'vitest'
import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import { BillImportParser } from '../../bill_import/services/bill_import_parser'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { handlePaymentEvent } from './auto_accounting_runtime'
import { prepareBillReview, prepareSmsReview } from './reconciliation_sources'

const require = createRequire(import.meta.url)
const repository = new SqliteTransactionRepository(() => require.resolve('sql.js/dist/sql-wasm.wasm'))
const end = new Date(2026, 11, 19, 22, 30).getTime()
const start = new Date(2026, 11, 17).getTime()

function sms(text: string, postedAt = end - 60_000): RawPaymentEvent {
  return {
    channel: 'sms', packageName: 'android.telephony.sms', title: '95588', text, postedAt,
    eventId: crypto.randomUUID(),
  }
}

async function bill(channel: string, rows: string[]) {
  const csv = [
    `${channel}账单明细`,
    '交易时间,交易类型,交易对方,商品,收/支,金额,支付方式,交易状态,交易单号',
    ...rows,
  ].join('\n')
  const bytes = new TextEncoder().encode(csv)
  const file = { name: `${channel}.csv`, size: bytes.length, arrayBuffer: async () => bytes.buffer } as File
  return prepareBillReview(await new BillImportParser().parse(file), end)
}

describe('对账预览 → 逐笔确认 → SQLite 补录', () => {
  beforeAll(async () => {
    setActivePinia(createPinia())
    await repository.initialize()
  })

  it('按本地自然日过滤短信，忽略伪来源、验证码、营销与重放，不保存原文', async () => {
    const first = sms('尾号1234消费18.23元，余额7654元', start)
    const batch = await prepareSmsReview({
      end, truncated: true,
      events: [
        first, first, sms('消费1元', start - 1), sms('消费12元', end + 1),
        sms('验证码123456，付款20元'), sms('2元消费券已放入卡包'),
        { ...sms('付款18元'), packageName: 'unknown' },
      ],
    })
    expect(batch).toMatchObject({ start, end, truncated: true, ignored: 6 })
    expect(batch.drafts).toHaveLength(1)
    expect(JSON.stringify(batch)).not.toContain('余额7654')
    const store = useTransactionStore()
    const review = await store.reviewPayments(batch)
    expect(review.rows[0].status).toBe('missing')
    expect(store.transactions).toHaveLength(0)
    await expect(store.commitReview(review, [])).rejects.toThrow('请选择')
    const ids = [batch.drafts[0].externalId]
    expect(await store.commitReview(review, ids)).toMatchObject({ inserted: 1 })
    expect(await handlePaymentEvent(first)).toBe('duplicate')
    expect((await store.reviewPayments(batch)).rows[0].status).toBe('known')
    await expect(store.commitReview(review, ids)).rejects.toThrow('重新核对')
    expect(store.transactions).toHaveLength(1)
    expect(store.transactions[0]).toMatchObject({ sourceTag: '银行短信对账补录', amount: 1823 })
    await store.deleteTransaction(store.transactions[0].id)
    const deleted = await store.reviewPayments(batch)
    expect(deleted.rows[0].status).toBe('deleted')
    await expect(store.commitReview(deleted, ids)).rejects.toThrow('重新核对')
  })

  it('同额手记只提示；用户可确认另一笔，退还、待付款和范围外记录不入账', async () => {
    const batch = await bill('微信', [
      '2026-12-18 13:30:00,商户消费,午餐,套餐,支出,9.90,零钱,支付成功,wx-001',
      '2026-12-18 13:42:00,微信红包,朋友,礼金,支出,9.90,零钱,支付成功,wx-002',
      '2026-12-18 23:01:00,微信红包,朋友,礼金,收入,1.00,零钱,已存入零钱,wx-003',
      '2026-12-19 13:19:00,转账,朋友,转账,支出,10,零钱,已退还,wx-004',
      '2026-12-19 10:20:00,消费,商店,商品,支出,20,零钱,待付款,wx-005',
      '2026-12-16 23:59:59,消费,商店,商品,支出,11,零钱,支付成功,wx-006',
    ])
    expect(batch.ignored).toBe(3)
    const store = useTransactionStore()
    await store.createTransaction({
      ...batch.drafts[2], externalId: null, transactedAt: new Date(2026, 11, 18, 13, 33).getTime(),
      sourceTag: '手动记账',
    })
    const review = await store.reviewPayments(batch)
    expect(review.rows.map(row => row.status)).toEqual(['missing', 'possible', 'possible'])
    expect(review.rows[1].matches[0].merchant).toBe('午餐')
    const ids = batch.drafts.slice(0, 2).map(row => row.externalId)
    expect(await store.commitReview(review, ids)).toMatchObject({ inserted: 2 })
    expect(store.transactions.filter(row => row.amount === 990)).toHaveLength(2)
    expect(store.transactions.filter(row => row.amount === 100 && row.flowType === 'INCOME')).toHaveLength(1)
    expect((await store.reviewPayments(batch)).rows.map(row => row.status)).toEqual(['known', 'known', 'possible'])
  })

  it('对账期间自动入账会拦截旧预览，按单号核对并反向提示卡包孤立记录', async () => {
    const batch = await bill('支付宝', [
      '2026-12-19 20:58:00,交通,打车,微信同名商户,支出,17.77,建设银行储蓄卡,交易成功,ali-123456',
    ])
    const store = useTransactionStore()
    expect(batch.channel).toBe('alipay')
    expect(batch.drafts[0].accountId).toBe('account:card')
    await store.createTransaction({
      ...batch.drafts[0], externalId: null, merchant: '卡包', sourceTag: '支付宝通知记账',
      amount: 200, accountId: 'account:alipay',
    })
    const before = await store.reviewPayments(batch)
    expect(before.ledgerOnly.map(row => row.merchant)).toContain('卡包')
    expect(await handlePaymentEvent({
      eventId: 'ali-live', channel: 'alipay', packageName: 'com.eg.android.AlipayGphone',
      title: '支付宝', text: '支付成功17.77元，交易单号:ali-123456', postedAt: end - 1000,
    })).toBe('inserted')
    await expect(store.commitReview(before, [batch.drafts[0].externalId])).rejects.toThrow('重新核对')
    const after = await store.reviewPayments(batch)
    expect(after.rows[0].status).toBe('known')
    expect(store.transactions.filter(row => row.amount === 1777)).toHaveLength(1)
    expect(store.transactions.some(row => row.merchant === '卡包')).toBe(true)
  })

  it('已在钱包交易下关联的银行短信不再补录，反向交易不误合并', async () => {
    const bank = sms('微信支付支出83.62元')
    expect(await handlePaymentEvent({
      eventId: 'wechat-live', channel: 'wechat', packageName: 'com.tencent.mm',
      title: '微信支付', text: '已支付83.62元', postedAt: bank.postedAt,
    })).toBe('inserted')
    expect(await handlePaymentEvent(bank)).toBe('duplicate')
    const batch = await prepareSmsReview({ end, truncated: false, events: [bank, sms('收入83.62元')] })
    const review = await useTransactionStore().reviewPayments(batch)
    expect(review.rows.map(row => row.status)).toEqual(['known', 'missing'])
  })

  it('跨午夜的同额手记要求逐笔确认，预览后发生编辑则拒绝整批写入', async () => {
    const batch = await prepareSmsReview({
      end, truncated: false, events: [sms('消费73.10元', start), sms('消费73.11元', start)],
    })
    const store = useTransactionStore()
    const original = {
      ...batch.drafts[0], externalId: null, transactedAt: start - 5 * 60_000, sourceTag: '手动记账',
    }
    const id = await store.createTransaction(original)
    const review = await store.reviewPayments(batch)
    expect(review.rows.map(row => row.status)).toEqual(['possible', 'missing'])
    await store.updateTransaction(id, { ...original, merchant: '修正后的商户' })
    await expect(store.commitReview(review, batch.drafts.map(row => row.externalId))).rejects.toThrow('重新核对')
    expect(store.transactions.some(row => row.amount === 7311)).toBe(false)
  })
})
