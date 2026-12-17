import { describe, expect, it } from 'vitest'
import type { TransactionView } from '../../transactions/models/transaction'
import type { FuelLogEntity } from '../models/vehicle'
import { buildVehicleCostSummary } from './vehicle_stats'

function transaction(overrides: Partial<TransactionView>): TransactionView {
  return {
    id: 'tx',
    accountId: 'account:wechat',
    categoryId: 'category:expense:transport:0',
    amount: 1000,
    flowType: 'EXPENSE',
    transactedAt: new Date(2026, 9, 10).getTime(),
    merchant: '停车费',
    remark: '',
    sourceTag: '手动记账',
    isVehicleExpense: true,
    vehicleId: 'vehicle:enclave',
    externalId: null,
    importBatchId: null,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    accountName: '微信支付',
    categoryName: '停车费',
    categoryIcon: '🅿️',
    primaryCategoryId: 'category:expense:transport',
    primaryCategoryName: '交通',
    subcategoryName: '停车费',
    ...overrides,
  }
}

function fuelLog(overrides: Partial<FuelLogEntity>): FuelLogEntity {
  return {
    id: 'fuel',
    vehicleId: 'vehicle:enclave',
    transactionId: null,
    fuelDate: new Date(2026, 9, 12).getTime(),
    odometer: 56000,
    volume: 40,
    unitPrice: 800,
    totalAmount: 32000,
    fuelGrade: '95#',
    isFull: true,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  }
}

describe('buildVehicleCostSummary', () => {
  it('aggregates vehicle expenses and fuel logs for a year', () => {
    const summary = buildVehicleCostSummary({
      transactions: [
        transaction({ amount: 5000 }),
        transaction({
          id: 'other-year',
          amount: 9000,
          transactedAt: new Date(2025, 1, 1).getTime(),
        }),
      ],
      fuelLogs: [
        fuelLog({ id: 'f1', odometer: 56000, volume: 40, totalAmount: 32000, isFull: true }),
        fuelLog({
          id: 'f2',
          odometer: 56450,
          volume: 38,
          totalAmount: 30400,
          isFull: true,
          fuelDate: new Date(2026, 10, 1).getTime(),
        }),
      ],
      vehicleId: 'vehicle:enclave',
      mode: 'YEAR',
      year: 2026,
    })

    expect(summary.totalCost).toBe(5000 + 32000 + 30400)
    expect(summary.expenseCount).toBe(3)
    expect(summary.fuelVolume).toBe(78)
    expect(summary.averageConsumption).toBe(8.44)
    expect(summary.ranks[0]?.label).toBe('燃油费')
    expect(summary.vehicleRanks[0]?.vehicleId).toBe('vehicle:enclave')
  })

  it('aggregates all vehicles when vehicleId is omitted', () => {
    const summary = buildVehicleCostSummary({
      transactions: [
        transaction({ id: 'tx-a', amount: 5000, vehicleId: 'vehicle:a' }),
        transaction({ id: 'tx-b', amount: 3000, vehicleId: 'vehicle:b' }),
        transaction({
          id: 'tx-other',
          amount: 9000,
          isVehicleExpense: false,
          vehicleId: null,
        }),
      ],
      fuelLogs: [
        fuelLog({
          id: 'f-a',
          vehicleId: 'vehicle:a',
          totalAmount: 20000,
          fuelDate: new Date(2026, 5, 1).getTime(),
        }),
        fuelLog({
          id: 'f-b',
          vehicleId: 'vehicle:b',
          totalAmount: 15000,
          fuelDate: new Date(2026, 6, 1).getTime(),
        }),
      ],
      vehicleNames: {
        'vehicle:a': '家用车',
        'vehicle:b': '电驴',
      },
      mode: 'YEAR',
      year: 2026,
    })

    expect(summary.totalCost).toBe(5000 + 3000 + 20000 + 15000)
    expect(summary.expenseCount).toBe(4)
    expect(summary.averageConsumption).toBeNull()
    expect(summary.vehicleRanks).toEqual([
      { vehicleId: 'vehicle:a', label: '家用车', amount: 25000, count: 2 },
      { vehicleId: 'vehicle:b', label: '电驴', amount: 18000, count: 2 },
    ])
  })
})
