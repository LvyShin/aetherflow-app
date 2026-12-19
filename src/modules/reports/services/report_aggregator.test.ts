import { ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useReportWorkspace } from '../composables/use_report_workspace'
import type { TransactionView } from '../../transactions/models/transaction'
import { buildReportPeriod } from './report_period'
import {
  buildReportSnapshot,
  filterTransactionsByCategory,
} from './report_aggregator'

function transaction(overrides: Partial<TransactionView>): TransactionView {
  return {
    id: 'tx-1',
    accountId: 'account:wechat',
    categoryId: 'category:expense:food:0',
    amount: 1000,
    flowType: 'EXPENSE',
    transactedAt: new Date(2026, 9, 10, 12, 0).getTime(),
    merchant: '测试商户',
    remark: '',
    sourceTag: '微信支付',
    isVehicleExpense: false,
    vehicleId: null,
    externalId: null,
    importBatchId: null,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    accountName: '微信支付',
    categoryName: '早午晚餐',
    categoryIcon: '🍔',
    primaryCategoryId: 'category:expense:food',
    primaryCategoryName: '餐饮',
    subcategoryName: '早午晚餐',
    ...overrides,
  }
}

describe('report aggregator', () => {
  it('aggregates summary, trend and category ranking for a month', () => {
    const period = buildReportPeriod('MONTH', new Date(2026, 9, 1))
    const rows = [
      transaction({ id: 'e1', amount: 2500, transactedAt: new Date(2026, 9, 5).getTime() }),
      transaction({
        id: 'e2',
        amount: 1500,
        primaryCategoryId: 'category:expense:transport',
        primaryCategoryName: '交通',
        categoryIcon: '🚕',
        transactedAt: new Date(2026, 9, 12).getTime(),
      }),
      transaction({
        id: 'i1',
        amount: 10000,
        flowType: 'INCOME',
        primaryCategoryId: 'category:income:salary',
        primaryCategoryName: '薪资',
        categoryIcon: '💰',
        transactedAt: new Date(2026, 9, 15).getTime(),
      }),
      transaction({
        id: 'outside',
        amount: 9999,
        transactedAt: new Date(2026, 8, 30).getTime(),
      }),
    ]

    const snapshot = buildReportSnapshot(rows, period, 'EXPENSE')

    expect(snapshot.summary).toMatchObject({
      expense: 4000,
      income: 10000,
      balance: 6000,
      transactionCount: 3,
    })
    expect(snapshot.trend).toHaveLength(31)
    expect(snapshot.trend[4]?.amount).toBe(2500)
    expect(snapshot.categories[0]).toMatchObject({
      categoryId: 'category:expense:food',
      amount: 2500,
      ratio: 0.625,
    })
    expect(filterTransactionsByCategory(snapshot.focusedTransactions, 'category:expense:food')).toHaveLength(1)
  })

  it('builds year compare series ending at the selected year', () => {
    const period = buildReportPeriod('COMPARE', new Date(2026, 0, 1))
    const rows = [
      transaction({
        id: 'y2025',
        amount: 3000,
        transactedAt: new Date(2025, 3, 1).getTime(),
      }),
      transaction({
        id: 'y2026',
        amount: 5000,
        transactedAt: new Date(2026, 3, 1).getTime(),
      }),
    ]

    const snapshot = buildReportSnapshot(rows, period, 'EXPENSE', 3)
    expect(snapshot.yearCompare.map((item) => item.year)).toEqual([2024, 2025, 2026])
    expect(snapshot.yearCompare[1]?.expense).toBe(3000)
    expect(snapshot.yearCompare[2]?.expense).toBe(5000)
  })

  it('从对比进入指定年度时保持收入筛选，按月份汇总且不混入其他年份', () => {
    const workspace = useReportWorkspace(ref([
      transaction({ flowType: 'INCOME', amount: 7300, transactedAt: new Date(2025, 11, 31, 23, 59).getTime() }),
      transaction({ flowType: 'INCOME', amount: 1000, transactedAt: new Date(2026, 0, 1).getTime() }),
      transaction({ flowType: 'EXPENSE', amount: 500, transactedAt: new Date(2025, 11, 29).getTime() }),
    ]))
    workspace.setMode('COMPARE', new Date(2026, 0, 1))
    workspace.setFocus('INCOME')
    const year = workspace.snapshot.value.yearCompare.find(item => item.year === 2025)!
    workspace.setMode('YEAR', new Date(year.year, 0, 1))
    expect(workspace.period.value.label).toBe('2025年')
    expect(workspace.snapshot.value.trend).toHaveLength(12)
    expect(workspace.snapshot.value.trend[11].amount).toBe(7300)
    expect(workspace.snapshot.value.summary.income).toBe(year.income)
    expect(workspace.snapshot.value.focusedTransactions).toHaveLength(1)
  })
})
