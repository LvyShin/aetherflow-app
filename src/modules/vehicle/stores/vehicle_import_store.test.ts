import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { VehicleDraft } from '../models/vehicle'
import { SqliteVehicleRepository } from '../repositories/sqlite_vehicle_repository'
import { importHeaders, previewVehicleImport, type VehicleImportKind } from '../services/vehicle_import'
import { useVehicleStore } from './use_vehicle_store'

const require = createRequire(import.meta.url)
const session = SharedSqliteSession.getInstance(() => require.resolve('sql.js/dist/sql-wasm.wasm'))
const repository = new SqliteVehicleRepository()
const vehicle: VehicleDraft = {
  name: '测试车辆', vehicleType: 'ICE', licensePlate: '', vinLastFour: '',
  initialMileage: 0, currentMileage: 500, fuelUnit: 'L',
}
const first = ['2023-01-03 08:30', 950, 10, 7.29, 72.90, '95#', '是']
const second = ['2022-12-30', 800, 11, 7.29, 80.19, '92#', '否']
let store: ReturnType<typeof useVehicleStore>

function preview(kind: VehicleImportKind, ...data: unknown[][]) {
  const lines = [importHeaders(kind, 'L'), ...data].map((cells, index) => ({ line: index + 1, cells }))
  return previewVehicleImport(store.selectedVehicle!, kind, lines, [])
}

describe('车主批量导入与 SQLite 快照', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    store = useVehicleStore()
    await store.initialize()
    expect(store.error).toBe('')
    await store.createVehicle(vehicle)
  })

  afterEach(() => vi.restoreAllMocks())

  it('全部载具下从记一笔指定补能车辆，不改变查看范围或写入另一辆车', async () => {
    const carId = store.selectedVehicle!.id
    await store.createVehicle({ ...vehicle, name: '另一辆车' })
    await store.selectAllVehicles()
    const draft = {
      fuelDate: Date.now(), odometer: 800, volume: 10, unitPrice: 750,
      totalAmount: 7500, fuelGrade: '95#', isFull: true,
    }
    await expect(store.createFuelLog(draft)).rejects.toThrow('选择载具')
    await expect(store.createFuelLog(draft, '不存在')).rejects.toThrow('选择载具')
    await store.createFuelLog(draft, carId)
    expect(store.isGlobalScope).toBe(true)
    expect(store.fuelLogs.filter(log => log.vehicleId === carId)).toMatchObject([{ ...draft, vehicleId: carId }])
  })

  it('预览不写库，确认后只保存一次快照，刷新最大里程、费用和最新年份', async () => {
    store.setSubView('MAINT')
    store.setPeriodMode('MONTH')
    const persist = vi.spyOn(session, 'persist')
    const batch = preview('fuel', first, second, first)
    expect(await repository.listFuelLogs(batch.vehicleId)).toEqual([])
    expect(persist).not.toHaveBeenCalled()
    expect(await store.importVehicleLogs(batch)).toEqual({ imported: 2, skipped: 1, latestYear: 2023 })
    expect(persist).toHaveBeenCalledOnce()
    expect(store.selectedVehicle).toMatchObject({ currentMileage: 950, version: 2 })
    expect(store.fuelLogs).toHaveLength(2)
    expect(store.fuelLogs[0]).toMatchObject({ totalAmount: 7290, unitPrice: 729, transactionId: null })
    expect(store.subView).toBe('COST')
    expect(store.periodMode).toBe('YEAR')
    expect(store.selectedYear).toBe(2023)
    expect(store.costSummary.fuelCost).toBe(7290)
    expect(await store.importVehicleLogs(batch)).toEqual({ imported: 0, skipped: 3, latestYear: null })
    expect(persist).toHaveBeenCalledOnce()
  })

  it('提交前重新查重，保留手工记录和其他车辆；软删除后可再次导入', async () => {
    const batch = preview('fuel', first, second)
    const draft = batch.rows[0].draft
    if (!('fuelDate' in draft)) throw new Error('预期为补能记录')
    await repository.createFuelLog({ ...draft, transactionId: '原流水' })
    const [original] = await repository.listFuelLogs(batch.vehicleId)
    expect(await store.importVehicleLogs(batch)).toEqual({ imported: 1, skipped: 1, latestYear: 2022 })
    expect(store.fuelLogs[0]).toEqual(original)
    await store.deleteFuelLog(original.id)
    expect((await store.importVehicleLogs(batch)).imported).toBe(1)
    await store.createVehicle({ ...vehicle, name: '第二辆车' })
    await expect(store.importVehicleLogs(batch)).rejects.toThrow('当前载具')
    expect((await store.importVehicleLogs(preview('fuel', first))).imported).toBe(1)
    expect(store.fuelLogs).toHaveLength(1)
    expect(await repository.listFuelLogs(batch.vehicleId)).toHaveLength(2)
    await store.selectAllVehicles()
    await expect(store.importVehicleLogs(batch)).rejects.toThrow('当前载具')
  })

  it('导入维保后切换面板，不以建议里程或历史里程覆盖当前里程', async () => {
    const maintenance = ['2021-03-04', 900, '门店', '更换轮胎', 520.01, 10000, '前轮']
    const batch = preview('maintenance', maintenance, maintenance)
    expect(await store.importVehicleLogs(batch)).toEqual({ imported: 1, skipped: 1, latestYear: 2021 })
    expect(store.maintenanceLogs[0]).toMatchObject({ cost: 52001, nextServiceMileage: 10000, remark: '前轮', itemsSummary: '更换轮胎' })
    expect(store.costSummary).toMatchObject({ totalCost: 52001, expenseCount: 1 })
    expect(store.selectedVehicle?.currentMileage).toBe(900)
    expect(store.subView).toBe('MAINT')
    expect(store.selectedYear).toBe(2021)
    const history = preview('maintenance', ['2020-03-04', 450, '门店', '检查', 0], maintenance)
    expect((await store.importVehicleLogs(history)).imported).toBe(1)
    expect(store.selectedVehicle?.currentMileage).toBe(900)
    expect(store.maintenanceLogs).toHaveLength(2)
    expect(store.fuelLogs).toEqual([])
  })

  it('恢复旧车主库后独立保存两类备注，编辑备注不会改变标号和导入查重', async () => {
    await store.importVehicleLogs(preview('fuel', first))
    await store.importVehicleLogs(preview('maintenance', ['2022-01-01', 700, '门店', '保养', 30]))
    const db = session.getDatabase()
    db.execute(`ALTER TABLE fuel_logs DROP COLUMN remark;
      ALTER TABLE maintenance_logs DROP COLUMN remark;
      ALTER TABLE maintenance_logs DROP COLUMN transaction_id;`)
    await session.replaceSnapshot(db.export())
    const [fuel] = store.fuelLogs
    const [maintenance] = store.maintenanceLogs
    await store.updateFuelLog(fuel.id, { ...fuel, remark: '会员优惠' })
    await store.updateMaintenanceLog(maintenance.id, { ...maintenance, remark: '检查胎压' })
    expect(store.fuelLogs[0]).toMatchObject({ fuelGrade: '95#', remark: '会员优惠' })
    expect(store.maintenanceLogs[0]).toMatchObject({ itemsSummary: '保养', remark: '检查胎压' })
    expect(await store.importVehicleLogs(preview('fuel', first))).toMatchObject({ imported: 0, skipped: 1 })
  })

  it('文件有错误、跨车混入或载具被删除时整批拒绝，事务中出错也不留下前几行', async () => {
    const invalid = preview('fuel', first, ['错误行'])
    await expect(store.importVehicleLogs(invalid)).rejects.toThrow('修正')
    const batch = preview('fuel', first, second)
    batch.rows[1].draft.vehicleId = '其他车辆'
    await expect(store.importVehicleLogs(batch)).rejects.toThrow('第 3 行')
    expect(await repository.listFuelLogs(batch.vehicleId)).toEqual([])
    expect((await repository.listVehicles()).find((item) => item.id === batch.vehicleId)).toEqual(store.selectedVehicle)
    await repository.deleteVehicle(batch.vehicleId)
    await expect(store.importVehicleLogs(batch)).rejects.toThrow('载具已删除')
  })

  it('保存快照失败后撤销本批记录及里程变化，保留原始数据并可安全重试', async () => {
    await store.createMaintenanceLog({
      serviceDate: '2020-01-02', mileage: 600, serviceShop: '门店', itemsSummary: '检查', cost: 0,
    })
    const batch = preview('fuel', first, second)
    vi.spyOn(session, 'persist').mockRejectedValueOnce(new Error('存储空间不足'))
    await expect(store.importVehicleLogs(batch)).rejects.toThrow('存储空间不足')
    expect(await repository.listFuelLogs(batch.vehicleId)).toEqual([])
    expect(await repository.listMaintenanceLogs(batch.vehicleId)).toEqual(store.maintenanceLogs)
    expect((await repository.listVehicles()).find((item) => item.id === batch.vehicleId)).toEqual(store.selectedVehicle)
    expect((await store.importVehicleLogs(batch)).imported).toBe(2)
  })
})
