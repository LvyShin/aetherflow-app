import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { SqliteVehicleRepository } from './sqlite_vehicle_repository'

describe('SqliteVehicleRepository seed cleanup', () => {
  beforeEach(() => {
    SharedSqliteSession.resetForTests()
  })

  it('does not seed demo vehicles on fresh install', async () => {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const repository = new SqliteVehicleRepository(() => wasmPath)
    await repository.initialize()
    expect(await repository.listVehicles()).toEqual([])
    expect(await repository.listAllFuelLogs()).toEqual([])
    expect(await repository.listAllMaintenanceLogs()).toEqual([])
  })

  it('清空车主数据时软删除全部载具、补能和维保记录', async () => {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const repository = new SqliteVehicleRepository(() => wasmPath)
    await repository.initialize()
    const vehicleId = await repository.createVehicle({
      name: '测试车辆',
      vehicleType: 'ICE',
      licensePlate: '测A12345',
      vinLastFour: '1234',
      initialMileage: 1000,
      currentMileage: 1200,
      fuelUnit: 'L',
    })
    await repository.createFuelLog({
      vehicleId,
      fuelDate: Date.now(),
      odometer: 1200,
      volume: 40,
      unitPrice: 750,
      totalAmount: 30000,
      fuelGrade: '95#',
      isFull: true,
    })
    await repository.createMaintenanceLog({
      vehicleId,
      serviceDate: '2026-12-01',
      mileage: 1200,
      serviceShop: '测试门店',
      itemsSummary: '更换机油',
      cost: 68000,
    })

    await repository.clearAllVehicleData()

    expect(await repository.listVehicles()).toEqual([])
    expect(await repository.listAllFuelLogs()).toEqual([])
    expect(await repository.listAllMaintenanceLogs()).toEqual([])
  })
})
