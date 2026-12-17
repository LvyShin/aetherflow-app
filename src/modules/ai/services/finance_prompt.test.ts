import { describe, expect, it } from 'vitest'
import type { TransactionView } from '../../transactions/models/transaction'
import { buildFinanceSystemPrompt, summarizeTransactionsForAi } from './finance_prompt'

function tx(overrides: Partial<TransactionView>): TransactionView {
  const now = new Date()
  return {
    id: 'tx',
    accountId: 'account:wechat',
    categoryId: 'category:expense:food:0',
    amount: 1000,
    flowType: 'EXPENSE',
    transactedAt: new Date(now.getFullYear(), now.getMonth(), 10).getTime(),
    merchant: '测试商户',
    remark: '',
    sourceTag: '手动记账',
    isVehicleExpense: false,
    vehicleId: null,
    externalId: null,
    importBatchId: null,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    accountName: '微信支付',
    categoryName: '餐饮',
    categoryIcon: '🍔',
    primaryCategoryId: 'category:expense:food',
    primaryCategoryName: '餐饮',
    subcategoryName: '早午晚餐',
    ...overrides,
  }
}

describe('finance_prompt', () => {
  it('summarizes current month expense merchants', () => {
    const summary = summarizeTransactionsForAi([
      tx({ amount: 2000, merchant: '美团' }),
      tx({ amount: 3000, merchant: '美团' }),
      tx({ id: 'income', amount: 50000, flowType: 'INCOME', merchant: '工资' }),
    ])
    expect(summary.monthExpenseCents).toBe(5000)
    expect(summary.monthIncomeCents).toBe(50000)
    expect(summary.topMerchants[0]).toMatchObject({ name: '美团', amount: 5000 })
    expect(
      buildFinanceSystemPrompt({
        ...summary,
        year: new Date().getFullYear(),
        vehicleSummary: {
          vehicleCount: 0,
          yearTotalCostCents: 0,
          yearFuelCostCents: 0,
          vehicles: [],
          dueMaintenance: [],
          topCostVehicle: null,
        },
      }),
    ).toContain('本月支出')
  })
})
