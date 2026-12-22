import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import { BillImportParser } from '../../bill_import/services/bill_import_parser'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { comparePayments, isReviewExpired, type LedgerEvidence } from '../../transactions/services/reconciliation'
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

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(end)
  })
  afterEach(() => vi.restoreAllMocks())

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
    expect(batch).toMatchObject({
      start, end, truncated: true, ignored: 6, unparsed: 2, filtered: 1, outside: 2, duplicates: 1,
      earliestAt: start, latestAt: end - 60_000,
    })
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
    expect(store.transactions[0]).toMatchObject({ sourceTag: '短信对账补录', amount: 1823 })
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
    expect(batch).toMatchObject({ ignored: 3, filtered: 2, outside: 1, unparsed: 0, duplicates: 0 })
    const store = useTransactionStore()
    await store.createTransaction({
      ...batch.drafts[2], externalId: null, transactedAt: new Date(2026, 11, 18, 13, 33).getTime(),
      sourceTag: '手动记账',
    })
    const review = await store.reviewPayments(batch)
    expect(review.rows.map(row => row.status)).toEqual(['missing', 'possible', 'possible'])
    expect(review.rows[1].matches[0].merchant).toBe('午餐')
    expect(review.rows[2].matches).toEqual(review.rows[1].matches)
    expect(review.ledgerOnly).toContainEqual(review.rows[1].matches[0])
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

  it('跨年按本地零点取闭区间，次日零点即使账本没变化也不再允许补录', async () => {
    const cutoff = new Date(2027, 0, 1, 23, 59, 59, 999).getTime()
    const first = new Date(2026, 11, 30).getTime()
    const batch = await prepareSmsReview({
      end: cutoff, truncated: false,
      events: [first - 1, first, cutoff, cutoff + 1].map(time => sms('消费93.01元', time)),
    })
    expect(batch.start).toBe(first)
    expect(batch.drafts.map(draft => draft.transactedAt)).toEqual([cutoff, first])
    expect(batch.outside).toBe(2)
    expect(isReviewExpired(batch, cutoff)).toBe(false)
    const store = useTransactionStore()
    const review = await store.reviewPayments(batch)
    vi.mocked(Date.now).mockReturnValue(cutoff + 1)
    await expect(store.commitReview(review, batch.drafts.map(draft => draft.externalId))).rejects.toThrow('预览已过期')
    expect(store.transactions.some(row => row.amount === 9301)).toBe(false)
  })

  it('跨夏令时仍按自然日取前天零点，跨日同额只提示相差不超过 30 分钟的流水', async () => {
    const cutoff = new Date(2026, 2, 9, 12).getTime()
    const first = new Date(2026, 2, 7).getTime()
    const batch = await prepareSmsReview({ end: cutoff, truncated: false, events: [sms('消费93.02元', first)] })
    expect(batch.start).toBe(first)
    const boundary = {
      ...batch.drafts[0], id: 'near', version: 1, externalId: null, deleted: 0, fingerprint: null,
      reference: null, channel: null, sourceTag: '手动记账', transactedAt: first - 30 * 60_000,
    }
    const far = { ...boundary, id: 'far', transactedAt: boundary.transactedAt - 1 }
    const review = comparePayments(batch, [far, boundary])
    expect(review.rows[0].matches).toEqual([boundary])
    expect(review.ledgerOnly).toEqual([])
  })

  it('同一渠道同额不同单号均保留；文件重复、格式异常、批内同单号与反向交易分别处理', async () => {
    const first = '2026-12-17 00:00:00,消费,超市,商品,支出,48.12,零钱,支付成功,wx-8881'
    const batch = await bill('微信', [
      first, first, first.replace('00:00:00', '00:00:01'), first.replace('wx-8881', 'wx-8882'),
      first.replace('支出', '收入'), first.replace('48.12', '格式错误'),
    ])
    expect(batch).toMatchObject({ ignored: 3, duplicates: 2, unparsed: 1, earliestAt: start, latestAt: start + 1000 })
    expect(batch.drafts.map(draft => draft.sourceRow)).toEqual([3, 6, 7])
    expect(JSON.stringify(batch)).not.toContain('wx-8881')
    const store = useTransactionStore()
    const review = await store.reviewPayments(batch)
    expect(review.rows.map(row => row.status)).toEqual(['missing', 'missing', 'missing'])
    const ids = batch.drafts.map(draft => draft.externalId)
    expect(await store.commitReview(review, ids.slice(1))).toMatchObject({ inserted: 2, duplicates: 0 })
    const next = await store.reviewPayments(batch)
    expect(next.rows.map(row => row.status)).toEqual(['missing', 'known', 'known'])
    expect(next.rows[0].matches).toEqual([])
    expect(await store.commitReview(next, ids.slice(0, 1))).toMatchObject({ inserted: 1 })
    expect((await store.reviewPayments(batch)).rows.every(row => row.status === 'known')).toBe(true)
  })

  it('编辑移出时间窗的普通导入流水仍按指纹核对，删除后不可恢复', async () => {
    const batch = await bill('微信', ['2026-12-19 10:00:00,消费,早餐,商品,支出,24.69,零钱,支付成功,wx-2469'])
    const store = useTransactionStore()
    const before = await store.reviewPayments(batch)
    const draft = batch.drafts[0]
    const id = await store.createTransaction({ ...draft, paymentReceipt: undefined, sourceTag: '微信账单导入' })
    await store.updateTransaction(id, { ...draft, transactedAt: start - 86_400_000 })
    expect((await store.reviewPayments(batch)).rows[0].status).toBe('known')
    await store.deleteTransaction(id)
    expect((await store.reviewPayments(batch)).rows[0].status).toBe('deleted')
    await expect(store.commitReview(before, [draft.externalId])).rejects.toThrow('重新核对')
    expect(store.transactions.some(row => row.externalId === draft.externalId)).toBe(false)
  })

  it('已移出时间窗且指纹不同的回执仍按同渠道单号复核', async () => {
    const batch = await bill('支付宝', ['2026-12-19 20:00:00,消费,晚餐,商品,支出,54.68,余额,交易成功,ali-5468'])
    const store = useTransactionStore()
    const draft = { ...batch.drafts[0], externalId: 'other-fingerprint', transactedAt: start - 86_400_000 }
    await store.importTransactions([draft], 'earlier')
    const known = await store.reviewPayments(batch)
    expect(known.rows[0].status).toBe('known')
    await store.deleteTransaction(known.rows[0].matches[0].id)
    expect((await store.reviewPayments(batch)).rows[0].status).toBe('deleted')
  })

  it('回执关联顺序不影响同渠道单号冲突；跨渠道相同单号只提示，手记零点不漏查', async () => {
    const batch = await bill('微信', ['2026-12-19 22:30:00,消费,夜宵,商品,支出,13.16,零钱,支付成功,wx-1316'])
    const draft = batch.drafts[0]
    const item: LedgerEvidence = {
      ...draft, id: 'linked', version: 1, externalId: 'other', deleted: 0, fingerprint: 'other',
      channel: 'wechat', reference: 'different',
    }
    const linked = { ...item, channel: 'sms', fingerprint: 'sms-1', reference: draft.paymentReceipt!.reference }
    const other = { ...linked, id: 'other', fingerprint: 'sms-2', externalId: 'sms-2' }
    const manual = {
      ...item, id: 'manual', externalId: null, channel: null, reference: null, fingerprint: null,
      sourceTag: '手动记账', transactedAt: new Date(2026, 11, 19).getTime(),
    }
    for (const order of [[item, linked], [linked, item]]) {
      const { rows, ledgerOnly } = comparePayments(batch, [...order, other, manual])
      expect(rows[0].status).toBe('possible')
      expect(rows[0].matches.map(match => match.id)).toEqual(['other', 'manual'])
      expect(ledgerOnly.map(match => match.id)).toEqual(['linked', 'manual'])
    }
  })

  it('同额短信只按时间提示，确切凭证不再分给其他草稿，银行卡账户不等同于短信来源', async () => {
    const batch = await prepareSmsReview({
      end, truncated: false,
      events: [sms('消费35.79元', end), sms('消费35.79元', end - 1000), sms('消费35.79元', end - 3_600_000)],
    })
    const item: LedgerEvidence = {
      ...batch.drafts[1], id: 'known', version: 1, deleted: 0, fingerprint: null, channel: 'sms', reference: null,
    }
    const unrelated = {
      ...item, id: 'other', channel: null, externalId: 'other', sourceTag: '支付宝账单导入',
      accountId: 'account:card', transactedAt: end - 8 * 3_600_000,
    }
    const { rows, ledgerOnly } = comparePayments(batch, [item, unrelated])
    expect(rows.map(row => row.status)).toEqual(['possible', 'known', 'missing'])
    expect(rows[0].matches).toEqual([])
    expect(rows[0].similarInBatch).toBe(true)
    expect(ledgerOnly).toEqual([])
  })
})
