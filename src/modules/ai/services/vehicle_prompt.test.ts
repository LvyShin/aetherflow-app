import { describe, expect, it } from 'vitest'
import type { TransactionView } from '../../transactions/models/transaction'
import type { FuelLogEntity, MaintenanceLogEntity, VehicleEntity } from '../../vehicle/models/vehicle'
import { summarizeVehiclesForAi } from './vehicle_prompt'

function vehicle(overrides: Partial<VehicleEntity> = {}): VehicleEntity {
  return {
    id: 'vehicle:a',
    name: '家用车',
    vehicleType: 'ICE',
    licensePlate: '贵A12345',
    vinLastFour: '1234',
    initialMileage: 50000,
    currentMileage: 58000,
    fuelUnit: 'L',
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  }
}

function fuel(overrides: Partial<FuelLogEntity> = {}): FuelLogEntity {
  return {
    id: 'fuel:1',
    vehicleId: 'vehicle:a',
    transactionId: null,
    fuelDate: new Date(2026, 5, 1).getTime(),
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

function maint(overrides: Partial<MaintenanceLogEntity> = {}): MaintenanceLogEntity {
  return {
    id: 'maint:1',
    vehicleId: 'vehicle:a',
    serviceDate: '2026-03-01',
    mileage: 55000,
    serviceShop: '4S店',
    itemsSummary: '小保',
    cost: 80000,
    nextServiceMileage: 57000,
    createdAt: 1,
    updatedAt: 1,
    version: 1,
    ...overrides,
  }
}

describe('summarizeVehiclesForAi', () => {
  it('flags overdue maintenance and aggregates year costs', () => {
    const summary = summarizeVehiclesForAi({
      vehicles: [vehicle()],
      fuelLogs: [
        fuel(),
        fuel({
          id: 'fuel:2',
          odometer: 56450,
          volume: 38,
          totalAmount: 30400,
          fuelDate: new Date(2026, 8, 1).getTime(),
        }),
      ],
      maintenanceLogs: [maint()],
      transactions: [] as TransactionView[],
      year: 2026,
    })

    expect(summary.vehicleCount).toBe(1)
    expect(summary.yearFuelCostCents).toBe(62400)
    expect(summary.dueMaintenance[0]).toMatchObject({
      name: '家用车',
      overdueKm: 1000,
    })
    expect(summary.vehicles[0]?.averageConsumption).toBe(8.44)
  })
})
