import { createRequire } from 'node:module'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { buildCategoryId } from '../../categories/constants/default_categories'
import type { TransactionDraft } from '../../transactions/models/transaction'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { entryTypes, type PersonalEntry } from '../../transactions/services/personal_ledger'
import { personalItems, personalSummary, type PersonalFilter } from './personal_report'

const all: PersonalFilter = { year: null, person: '', state: 'all' }
const wasm = createRequire(import.meta.url).resolve('sql.js/dist/sql-wasm.wasm')
let repository: SqliteTransactionRepository

function draft(kind: PersonalEntry, amount: number, year = 2025, merchant = '测试甲'): TransactionDraft {
  const { categoryId, flowType } = entryTypes[kind]
  return {
    accountId: 'account:wechat', amount, merchant, categoryId, flowType,
    transactedAt: new Date(year, 11, 31, 16).getTime(), remark: '', sourceTag: '手动记账',
  }
}

describe('个人专项账本', () => {
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    SharedSqliteSession.resetForTests()
    repository = new SqliteTransactionRepository(() => wasm)
    await repository.initialize()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('送礼按年份和对象汇总到分，排除普通红包，收礼独立统计', async () => {
    await repository.createTransaction({ ...draft('giftOut', 10001), giftReturned: true })
    await repository.createTransaction({ ...draft('giftOut', 9999, 2025, '测试乙'), categoryId: buildCategoryId('EXPENSE', 'social', '0') })
    await repository.createTransaction(draft('giftOut', 25000, 2024))
    await repository.createTransaction(draft('giftIn', 12345))
    await repository.createTransaction({ ...draft('giftIn', 999), categoryId: buildCategoryId('INCOME', 'red-packet-in', '0') })
    const items = personalItems(await repository.listTransactions(), false)
    const sent = items.filter((item) => item.kind === 'giftOut')
    expect(items.filter((item) => item.kind === 'giftIn')).toHaveLength(1)
    expect(personalSummary(sent, all)).toMatchObject({
      total: 45000, count: 3, people: 2,
      years: [{ year: 2025, total: 20000 }, { year: 2024, total: 25000 }],
      trend: [
        { label: '2024年', amount: 25000, completed: 0 },
        { label: '2025年', amount: 20000, completed: 10001 },
      ],
    })
    const monthly = personalSummary(sent, { ...all, year: 2025, person: '测试甲' })
    expect(monthly).toMatchObject({ total: 10001, count: 1 })
    expect(monthly.trend).toHaveLength(12)
    expect(monthly.trend[0]).toMatchObject({ label: '1月', amount: 0, completed: 0 })
    expect(monthly.trend[11]).toMatchObject({ label: '12月', amount: 10001, completed: 10001 })
    expect(personalSummary(sent, { ...all, state: 'open' }).total).toBe(34999)
    expect(personalSummary(sent, { ...all, state: 'settled' }).total).toBe(10001)
    expect(personalSummary(sent, { ...all, year: 2024, state: 'settled' }).trend).toEqual([])
  })

  it('还礼标签只影响原单，重启、普通编辑、备份恢复后保留，切换方向时清除', async () => {
    const gift = await repository.createTransaction(draft('giftIn', 9001))
    await repository.setGiftReturned(gift, true)
    SharedSqliteSession.resetForTests()
    repository = new SqliteTransactionRepository(() => wasm)
    await repository.initialize()
    expect(await repository.listTransactions()).toMatchObject([{ id: gift, giftReturned: true, amount: 9001, version: 2 }])
    await repository.updateTransaction(gift, { ...draft('giftIn', 9100), remark: '乔迁' })
    const backup = await repository.exportSnapshot()
    await repository.setGiftReturned(gift, false)
    expect(await repository.listTransactions()).toMatchObject([{ giftReturned: false, remark: '乔迁' }])
    await repository.restoreSnapshot(backup)
    const restored = personalItems(await repository.listTransactions(), false)
    expect(personalSummary(restored, all).trend).toMatchObject([{ amount: 9100, completed: 9100 }])
    await repository.updateTransaction(gift, draft('giftOut', 9100))
    expect(await repository.listTransactions()).toMatchObject([{ giftReturned: false }])
    await repository.setGiftReturned(gift, true)
    await repository.updateTransaction(gift, draft('lend', 9100))
    expect(await repository.listTransactions()).toMatchObject([{ giftReturned: false }])
    await expect(repository.setGiftReturned(gift, true)).rejects.toThrow('仅随礼')
    await expect(repository.createTransaction({ ...draft('borrow', 1000), giftReturned: true })).rejects.toThrow('仅随礼')
  })

  it.each([['lend', 'collect'], ['borrow', 'repay']] as const)('%s 按本金年月拆分已还和待还，分次跨年不重复计入', async (kind, payment) => {
    const first = await repository.createTransaction({
      ...draft(kind, 10001), transactedAt: new Date(2025, 0, 1, 0, 1).getTime(),
    })
    const second = await repository.createTransaction(draft(kind, 5000))
    await repository.createTransaction(draft(kind, 3000, 2026))
    await repository.createTransaction(draft(payment, 2000), first)
    await repository.createTransaction(draft(payment, 3001, 2026), first)
    await repository.createTransaction(draft(payment, 5000, 2027), second)
    const items = personalItems(await repository.listTransactions(), true)
    expect(personalSummary(items, all).trend).toMatchObject([
      { label: '2025年', amount: 15001, completed: 10001 },
      { label: '2026年', amount: 3000, completed: 0 },
    ])
    const monthly = personalSummary(items, { ...all, year: 2025 })
    expect(monthly).toMatchObject({ paid: 10001, remaining: 5000, count: 2 })
    expect(monthly.trend).toHaveLength(12)
    expect(monthly.trend[0]).toMatchObject({ label: '1月', amount: 10001, completed: 5001 })
    expect(monthly.trend[11]).toMatchObject({ label: '12月', amount: 5000, completed: 5000 })
    expect(monthly.trend.reduce((sum, point) => sum + point.amount - point.completed, 0)).toBe(5000)
    expect(personalSummary(items, { ...all, year: 2025, state: 'open' }).trend[11]?.amount).toBe(0)
  })

  it('同一人多笔借款按流水区分，跨年分次核销，关联已有流水不增加收支笔数', async () => {
    const loan = await repository.createTransaction(draft('lend', 400000))
    await repository.createTransaction(draft('lend', 12000))
    await repository.createTransaction(draft('borrow', 77000))
    await repository.createTransaction({ ...draft('borrow', 888), categoryId: buildCategoryId('INCOME', 'borrow-in', '1') })
    const payment = await repository.createTransaction({ ...draft('collect', 100000, 2026), categoryId: buildCategoryId('INCOME', 'transfer-in', '0') })
    await repository.setRepaymentLoan(payment, loan)
    expect(await repository.listTransactions()).toHaveLength(5)
    const items = personalItems(await repository.listTransactions(), true)
    expect(items).toHaveLength(3)
    expect(items.find((item) => item.transaction.id === loan)).toMatchObject({ paid: 100000, remaining: 300000 })
    await repository.createTransaction(draft('collect', 300000, 2026), loan)
    const backup = await repository.exportSnapshot()
    await repository.setRepaymentLoan(payment, null)
    await repository.restoreSnapshot(backup)
    const restored = personalItems(await repository.listTransactions(), true)
    const settled = personalSummary(restored, { ...all, year: 2025, state: 'settled' })
    expect(settled).toMatchObject({ count: 1, paid: 400000, remaining: 0 })
    expect(settled.years[0]?.items[0]?.payments).toHaveLength(2)
    expect(personalSummary(restored, { ...all, state: 'open' }).count).toBe(2)
  })

  it('拒绝超还、重复关联、方向和日期错误，普通编辑及批量删除也不能破坏关联', async () => {
    const loan = await repository.createTransaction(draft('borrow', 20000))
    const paid = await repository.createTransaction(draft('repay', 10000), loan)
    await expect(repository.createTransaction(draft('repay', 10001), loan)).rejects.toThrow('剩余本金')
    await expect(repository.createTransaction(draft('collect', 1000), loan)).rejects.toThrow('方向')
    await expect(repository.createTransaction(draft('repay', 1000, 2024), loan)).rejects.toThrow('早于')
    await expect(repository.setRepaymentLoan(paid, loan)).rejects.toThrow('重复关联')
    await expect(repository.updateTransaction(loan, draft('borrow', 8000))).rejects.toThrow('本金')
    await expect(repository.updateTransaction(loan, draft('borrow', 20000, 2026))).rejects.toThrow('晚于')
    await expect(repository.updateTransaction(loan, draft('giftIn', 20000))).rejects.toThrow('分类')
    await expect(repository.updateTransaction(paid, draft('repay', 20001))).rejects.toThrow('剩余本金')
    await expect(repository.deleteTransaction(loan)).rejects.toThrow('解除关联')
    await repository.updateTransaction(paid, draft('repay', 20000))
    expect(personalItems(await repository.listTransactions(), true)[0]?.remaining).toBe(0)
    await repository.setRepaymentLoan(paid, null)
    expect(personalItems(await repository.listTransactions(), true)[0]?.remaining).toBe(20000)
    await repository.setRepaymentLoan(paid, loan)
    expect(await repository.deleteTransactions([loan, paid])).toBe(2)
  })

  it('同时迁移旧快照缺失的还款和还礼列，已有随礼默认未还礼', async () => {
    const loan = await repository.createTransaction(draft('lend', 5500))
    const gift = await repository.createTransaction(draft('giftIn', 1200))
    const db = SharedSqliteSession.getInstance().getDatabase()
    db.execute('DROP INDEX idx_transactions_loan; ALTER TABLE transactions DROP COLUMN loan_id; ALTER TABLE transactions DROP COLUMN gift_returned;')
    await repository.restoreSnapshot(db.export())
    expect(personalItems(await repository.listTransactions(), false)[0]?.transaction.giftReturned).toBe(false)
    await repository.setGiftReturned(gift, true)
    expect(personalItems(await repository.listTransactions(), false)[0]?.transaction.giftReturned).toBe(true)
    await repository.createTransaction(draft('collect', 500), loan)
    expect(personalItems(await repository.listTransactions(), true)[0]).toMatchObject({ paid: 500, remaining: 5000 })
  })
})
