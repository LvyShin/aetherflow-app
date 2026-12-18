import { describe, expect, it } from 'vitest'
import type { VehicleEntity } from '../../vehicle/models/vehicle'
import {
  buildFuelPayloadFromAction,
  buildMaintenancePayloadFromAction,
  buildTransactionDraftFromAction,
  matchVehicleByName,
} from './ai_write_executor'

const vehicle: VehicleEntity = {
  id: 'vehicle:1',
  name: '昂科威',
  vehicleType: 'ICE',
  licensePlate: '贵A12345',
  vinLastFour: '1234',
  initialMileage: 10000,
  currentMileage: 52000,
  fuelUnit: 'L',
  createdAt: 1,
  updatedAt: 1,
  version: 1,
}

describe('ai_write_executor', () => {
  it('builds transaction draft with guessed category', () => {
    const draft = buildTransactionDraftFromAction(
      {
        type: 'create_transaction',
        amountYuan: 32,
        flowType: 'EXPENSE',
        merchant: '星巴克咖啡',
      },
      [{ id: 'account:wechat', name: '微信支付', type: 'WECHAT', sortOrder: 0 }],
    )
    expect(draft.amount).toBe(3200)
    expect(draft.sourceTag).toBe('AI记账')
    expect(draft.categoryId).toContain('food')
  })

  it('derives fuel volume from total and unit price', () => {
    const payload = buildFuelPayloadFromAction(
      {
        type: 'create_fuel_log',
        vehicleName: '昂科威',
        totalYuan: 320,
        unitPriceYuan: 8,
        linkExpense: true,
      },
      vehicle,
    )
    expect(payload.volume).toBe(40)
    expect(payload.totalAmount).toBe(32000)
    expect(payload.odometer).toBe(52000)
    expect(payload.expenseDraft?.isVehicleExpense).toBe(true)
  })

  it('builds maintenance payload with next mileage default', () => {
    const payload = buildMaintenancePayloadFromAction(
      {
        type: 'create_maintenance_log',
        vehicleName: '昂科威',
        itemsSummary: '更换机油',
        costYuan: 680,
        linkExpense: true,
      },
      vehicle,
    )
    expect(payload.cost).toBe(68000)
    expect(payload.nextServiceMileage).toBe(57000)
    expect(payload.expenseDraft?.sourceTag).toBe('AI保养')
  })

  it('matches vehicle by fuzzy name', () => {
    expect(matchVehicleByName([vehicle], '昂科')?.name).toBe('昂科威')
  })
})
