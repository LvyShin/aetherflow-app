import { describe, expect, it } from 'vitest'
import type { FuelLogEntity } from '../models/vehicle'
import { findMatchingFuelLogs, isEnergyExpense, sameFuelMinute } from './vehicle_fuel_bind'

function fuelLog(overrides: Partial<FuelLogEntity> = {}): FuelLogEntity {
  return {
    id: 'fuel',
    vehicleId: 'car',
    transactionId: null,
    fuelDate: new Date(2026, 11, 22, 20, 22, 8).getTime(),
    odometer: 65210,
    volume: 23.45,
    unitPrice: 853,
    totalAmount: 20000,
    fuelGrade: '92#',
    isFull: true,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  }
}

describe('燃油账单与补能记录对齐', () => {
  it('只把燃油费和充电费视为补能账单', () => {
    expect(isEnergyExpense({ flowType: 'EXPENSE', subcategoryName: '燃油费' })).toBe(true)
    expect(isEnergyExpense({ flowType: 'EXPENSE', subcategoryName: '充电费' })).toBe(true)
    expect(isEnergyExpense({ flowType: 'EXPENSE', subcategoryName: '停车费' })).toBe(false)
  })

  it('同一分钟且金额相同才视为可合并记录', () => {
    const billAt = new Date(2026, 11, 22, 20, 22, 41).getTime()
    expect(sameFuelMinute(fuelLog().fuelDate, billAt)).toBe(true)
    expect(findMatchingFuelLogs(
      [fuelLog(), fuelLog({ id: 'other-amount', totalAmount: 19900 }), fuelLog({ id: 'other-time', fuelDate: billAt + 60_000 })],
      { id: 'bill', amount: 20000, transactedAt: billAt, vehicleId: 'car' },
      'car',
    ).map((log) => log.id)).toEqual(['fuel'])
  })

  it('已关联其他账单或属于其他载具的补能记录不参与合并', () => {
    const billAt = new Date(2026, 11, 22, 20, 22).getTime()
    expect(findMatchingFuelLogs(
      [
        fuelLog({ transactionId: 'another-bill' }),
        fuelLog({ id: 'other-car', vehicleId: 'bike' }),
        fuelLog({ id: 'same-bill', transactionId: 'bill' }),
      ],
      { id: 'bill', amount: 20000, transactedAt: billAt, vehicleId: 'car' },
      'car',
    ).map((log) => log.id)).toEqual(['same-bill'])
  })
})
