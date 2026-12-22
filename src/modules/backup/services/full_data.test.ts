import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { entryTypes } from '../../transactions/services/personal_ledger'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type { VehicleDraft } from '../../vehicle/models/vehicle'
import { useVehicleStore } from '../../vehicle/stores/use_vehicle_store'
import { clearAllBusinessData, exportFullSnapshot, restoreFullBackup } from './full_data'

const require = createRequire(import.meta.url)
SharedSqliteSession.getInstance(() => require.resolve('sql.js/dist/sql-wasm.wasm'))

const vehicleDraft: VehicleDraft = {
  name: '测试车辆',
  vehicleType: 'ICE',
  licensePlate: '测A12345',
  vinLastFour: '1234',
  initialMileage: 1000,
  currentMileage: 1000,
  fuelUnit: 'L',
}

describe('完整备份、恢复与清空', () => {
  let ledger: ReturnType<typeof useTransactionStore>
  let vehicleStore: ReturnType<typeof useVehicleStore>
  let settingsStore: ReturnType<typeof useSettingsStore>

  beforeEach(async () => {
    setActivePinia(createPinia())
    ledger = useTransactionStore()
    vehicleStore = useVehicleStore()
    settingsStore = useSettingsStore()
    await Promise.all([ledger.initialize(), vehicleStore.initialize(), settingsStore.initialize()])
    expect(ledger.error).toBe('')
    expect(vehicleStore.error).toBe('')
    expect(settingsStore.error).toBe('')
    await clearAllBusinessData()
  })

  it('清空时同时删除流水、随礼借贷和车主档案，并保留分类', async () => {
    await seedBusinessData()
    const categoryCount = ledger.categories.length

    await clearAllBusinessData()

    expect(ledger.transactions).toEqual([])
    expect(vehicleStore.vehicles).toEqual([])
    expect(vehicleStore.fuelLogs).toEqual([])
    expect(vehicleStore.maintenanceLogs).toEqual([])
    expect(ledger.categories).toHaveLength(categoryCount)
    expect(settingsStore.budget.monthlyBudgetCents).toBe(650000)
  })

  it('完整备份恢复记账、随礼借贷、车主模式和本机设置', async () => {
    await seedBusinessData()
    const snapshot = await exportFullSnapshot()

    await ledger.createTransaction({
      accountId: 'account:wechat',
      amount: 1888,
      merchant: '恢复前新增',
      categoryId: 'category:expense:food:0',
      flowType: 'EXPENSE',
      transactedAt: Date.now(),
      remark: '',
      sourceTag: '手动记账',
    })
    await vehicleStore.createVehicle({ ...vehicleDraft, name: '恢复前新车' })
    await settingsStore.setMonthlyBudgetYuan(100)

    await restoreFullBackup(snapshot)

    expect(ledger.transactions.map((item) => item.merchant).sort()).toEqual(['测试丙', '测试乙', '测试甲'])
    expect(ledger.transactions.some((item) => item.giftReturned)).toBe(true)
    expect(vehicleStore.vehicles.map((item) => item.name)).toEqual(['测试车辆'])
    expect(vehicleStore.fuelLogs).toHaveLength(1)
    expect(vehicleStore.maintenanceLogs).toHaveLength(1)
    expect(settingsStore.budget.monthlyBudgetCents).toBe(650000)
  })

  async function seedBusinessData(): Promise<void> {
    await ledger.createTransaction({
      accountId: 'account:wechat',
      amount: 3200,
      merchant: '测试甲',
      categoryId: 'category:expense:food:0',
      flowType: 'EXPENSE',
      transactedAt: new Date(2026, 11, 1, 12).getTime(),
      remark: '',
      sourceTag: '手动记账',
    })
    await ledger.createTransaction({
      accountId: 'account:wechat',
      amount: 20000,
      merchant: '测试乙',
      categoryId: entryTypes.giftOut.categoryId,
      flowType: entryTypes.giftOut.flowType,
      transactedAt: new Date(2026, 11, 2, 12).getTime(),
      remark: '',
      sourceTag: '手动记账',
      giftReturned: true,
    })
    await ledger.createTransaction({
      accountId: 'account:wechat',
      amount: 50000,
      merchant: '测试丙',
      categoryId: entryTypes.lend.categoryId,
      flowType: entryTypes.lend.flowType,
      transactedAt: new Date(2026, 11, 3, 12).getTime(),
      remark: '',
      sourceTag: '手动记账',
    })
    await vehicleStore.createVehicle(vehicleDraft)
    const vehicleId = vehicleStore.selectedVehicle!.id
    await vehicleStore.createFuelLog({
      fuelDate: new Date(2026, 11, 4, 9).getTime(),
      odometer: 1200,
      volume: 40,
      unitPrice: 750,
      totalAmount: 30000,
      fuelGrade: '95#',
      isFull: true,
    }, vehicleId)
    await vehicleStore.createMaintenanceLog({
      serviceDate: '2026-12-05',
      mileage: 1200,
      serviceShop: '测试门店',
      itemsSummary: '更换机油',
      cost: 68000,
    })
    await settingsStore.setMonthlyBudgetYuan(6500)
  }
})
