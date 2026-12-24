import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { DEFAULT_CATEGORIES } from '../../categories/constants/default_categories'
import { guessBillCategory } from '../../categories/services/category_guesser'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { buildExpenseDraft, expenseLink, expenseOptions, transportId, vehicleBindDraft } from '../services/vehicle_expense'
import { useVehicleStore } from './use_vehicle_store'

const require = createRequire(import.meta.url)
SharedSqliteSession.getInstance(() => require.resolve('sql.js/dist/sql-wasm.wasm'))
const input = {
  accountId: 'account:wechat', vehicleId: null, categoryId: `${transportId}:5`,
  label: '车辆保险', amount: '3760.92', day: '2026-10-22', remark: '年度保费',
}

describe('交通支出与车主模式共用账单', () => {
  it('默认费用选项保留旧分类 ID，历史保险别名不重复展示', () => {
    const options = expenseOptions([...DEFAULT_CATEGORIES, {
      id: 'custom', name: '保险', parentId: transportId, flowType: 'EXPENSE', icon: '', sortOrder: 20,
    }])
    expect(options.map(row => row.label)).toEqual([
      '燃油费', '停车费', '车辆保险', '装饰美容', '高速通行费', '维修保养',
      '违章罚款', '车辆改装', '其他', '充电费',
    ])
    expect(options[5].id).toBe(`${transportId}:4`)
    expect(guessBillCategory('交强险保费', 'EXPENSE').categoryId).toBe(input.categoryId)
    expect(guessBillCategory('人身保险', 'EXPENSE').categoryId).not.toBe(input.categoryId)
  })

  it('拦截不完整金额、无效日期和精度溢出', () => {
    for (const amount of ['0', '-1', '12abc', '0.001', '1e10', '123456789123456789']) {
      expect(() => buildExpenseDraft({ ...input, amount })).toThrow('金额')
    }
    expect(() => buildExpenseDraft({ ...input, day: '2026-02-29' })).toThrow('日期')
  })

  it('账单新增、车主编辑、改分类与删除均更新同一条 SQLite 流水', async () => {
    setActivePinia(createPinia())
    const ledger = useTransactionStore()
    const store = useVehicleStore()
    const opening = ledger.initialize()
    await Promise.all([store.initialize(), ledger.initialize().then(() => {
      expect(ledger.categories.some(category => category.id === input.categoryId)).toBe(true)
    }), opening])
    store.setYear(2026)
    const date = new Date(2026, 9, 22, 15, 35).getTime()
    const id = await ledger.createTransaction({
      ...buildExpenseDraft(input), merchant: '测试保险公司', transactedAt: date,
      sourceTag: '账单导入', isVehicleExpense: false,
    })
    expect(store.costSummary.totalCost).toBe(0)
    await ledger.updateTransaction(id, {
      ...buildExpenseDraft(input), merchant: '测试保险公司', transactedAt: date,
      sourceTag: '账单导入',
    })
    expect(store.costSummary.totalCost).toBe(376092)
    const [original] = store.costSummary.expenses
    expect(original.id).toBe(id)
    await ledger.updateTransaction(id, buildExpenseDraft({ ...input, amount: '99.99' }, original))
    expect(ledger.transactions).toHaveLength(1)
    const [updated] = ledger.transactions
    expect(updated).toMatchObject({ id, merchant: '测试保险公司', transactedAt: date, amount: 9999 })
    expect(store.costSummary.totalCost).toBe(9999)
    const food = 'category:expense:food'
    await ledger.updateTransaction(id, {
      ...buildExpenseDraft(input, updated), categoryId: food, ...expenseLink(food, null, updated, false),
    })
    expect(store.costSummary.totalCost).toBe(0)
    const carId = await ledger.createTransaction(buildExpenseDraft(input))
    expect(store.costSummary.expenses.map(row => row.id)).toEqual([carId])
    await ledger.deleteTransaction(carId)
    expect(store.costSummary.expenses).toEqual([])
  })

  it('燃油账单合并到同时间同金额补能后只计一次，未合并则可补全加油记录', async () => {
    setActivePinia(createPinia())
    const ledger = useTransactionStore()
    const store = useVehicleStore()
    await Promise.all([store.initialize(), ledger.initialize()])
    await store.createVehicle({
      name: '测试家用车', vehicleType: 'ICE', licensePlate: '测A10001', vinLastFour: '',
      initialMileage: 65000, currentMileage: 65210, fuelUnit: 'L',
    })
    store.setPeriodMode('ALL')
    const fuelDate = new Date(2026, 11, 22, 20, 22, 8).getTime()
    await store.createFuelLog({
      fuelDate, odometer: 65210, volume: 23.45, unitPrice: 853,
      totalAmount: 20000, fuelGrade: '92#', isFull: true,
    })
    const billId = await ledger.createTransaction({
      accountId: ledger.accounts[0].id,
      categoryId: `${transportId}:0`,
      amount: 20000,
      flowType: 'EXPENSE',
      transactedAt: new Date(2026, 11, 22, 20, 22, 41).getTime(),
      merchant: '测试加油站',
      remark: '',
      sourceTag: '账单导入',
      isVehicleExpense: true,
      vehicleId: store.selectedVehicle!.id,
    })
    expect(store.costSummary.expenseCount).toBe(2)
    const [fuel] = store.fuelLogs
    await store.linkFuelLogTransaction(fuel.id, billId)
    expect(store.costSummary.expenseCount).toBe(1)
    expect(store.costSummary.totalCost).toBe(20000)
    expect(store.costSummary.expenses).toEqual([])
    expect(store.fuelLogs[0].transactionId).toBe(billId)
  })

  it('从车主费用移除关联账单和燃油费后，原始账单仍保留', async () => {
    setActivePinia(createPinia())
    const ledger = useTransactionStore()
    const store = useVehicleStore()
    await Promise.all([store.initialize(), ledger.initialize()])
    await store.createVehicle({
      name: '测试家用车', vehicleType: 'ICE', licensePlate: '测A10002', vinLastFour: '',
      initialMileage: 1000, currentMileage: 1200, fuelUnit: 'L',
    })
    store.setPeriodMode('ALL')
    const parkingId = await ledger.createTransaction({
      accountId: ledger.accounts[0].id,
      categoryId: `${transportId}:1`,
      amount: 1500,
      flowType: 'EXPENSE',
      transactedAt: new Date(2026, 11, 20, 10, 0).getTime(),
      merchant: '测试停车场',
      remark: '',
      sourceTag: '手动记账',
      isVehicleExpense: true,
      vehicleId: store.selectedVehicle!.id,
    })
    const fuelBillId = await ledger.createTransaction({
      accountId: ledger.accounts[0].id,
      categoryId: `${transportId}:0`,
      amount: 8800,
      flowType: 'EXPENSE',
      transactedAt: new Date(2026, 11, 21, 18, 30).getTime(),
      merchant: '测试加油站',
      remark: '',
      sourceTag: '手动记账',
      isVehicleExpense: true,
      vehicleId: store.selectedVehicle!.id,
    })
    await store.createFuelLog({
      fuelDate: new Date(2026, 11, 21, 18, 30).getTime(),
      odometer: 1200,
      volume: 10,
      unitPrice: 880,
      totalAmount: 8800,
      fuelGrade: '95#',
      isFull: true,
      transactionId: fuelBillId,
    })
    expect(store.costSummary.expenseCount).toBe(2)

    const parking = ledger.transactions.find((row) => row.id === parkingId)!
    await ledger.updateTransaction(parkingId, vehicleBindDraft(parking, null, false))
    const fuel = store.fuelLogs.find((log) => log.transactionId === fuelBillId)!
    await store.deleteFuelLog(fuel.id)
    const fuelBill = ledger.transactions.find((row) => row.id === fuelBillId)!
    await ledger.updateTransaction(fuelBillId, vehicleBindDraft(fuelBill, null, false))

    expect(ledger.transactions.find((row) => row.id === parkingId)).toMatchObject({
      amount: 1500, isVehicleExpense: false, vehicleId: null,
    })
    expect(ledger.transactions.find((row) => row.id === fuelBillId)).toMatchObject({
      amount: 8800, isVehicleExpense: false, vehicleId: null,
    })
    expect(store.fuelLogs).toEqual([])
    expect(store.costSummary.expenses.map((row) => row.id)).not.toContain(parkingId)
    expect(store.costSummary.expenses.map((row) => row.id)).not.toContain(fuelBillId)
    expect(store.costSummary.expenseCount).toBe(0)
    expect(store.costSummary.totalCost).toBe(0)
  })

  it('公共交通即使勾选同步也不计入车主费用，关联草稿会解除绑定', async () => {
    setActivePinia(createPinia())
    const ledger = useTransactionStore()
    const store = useVehicleStore()
    await Promise.all([store.initialize(), ledger.initialize()])
    store.setPeriodMode('ALL')
    const beforeCost = store.costSummary.totalCost
    const transitId = await ledger.createTransaction({
      accountId: ledger.accounts[0].id,
      categoryId: `${transportId}:2`,
      amount: 400,
      flowType: 'EXPENSE',
      transactedAt: new Date(2026, 11, 18, 8, 30).getTime(),
      merchant: '测试地铁',
      remark: '',
      sourceTag: '手动记账',
      isVehicleExpense: true,
      vehicleId: null,
    })
    expect(store.costSummary.expenses.map((row) => row.id)).not.toContain(transitId)
    expect(store.costSummary.totalCost).toBe(beforeCost)
    const transit = ledger.transactions.find((row) => row.id === transitId)!
    expect(vehicleBindDraft(transit, null, true)).toMatchObject({
      isVehicleExpense: false, vehicleId: null,
    })
    expect(expenseLink(transportId, null, transit, true, transit.categoryId, transit.subcategoryName)).toEqual({
      isVehicleExpense: false, vehicleId: null,
    })
    expect(ledger.transactions.find((row) => row.id === transitId)).toMatchObject({
      amount: 400, merchant: '测试地铁', categoryId: `${transportId}:2`,
    })
  })

  it('新增维保记录可以删除，且不会生成日常账单', async () => {
    setActivePinia(createPinia())
    const ledger = useTransactionStore()
    const store = useVehicleStore()
    await Promise.all([store.initialize(), ledger.initialize()])
    await store.createVehicle({
      name: '测试家用车', vehicleType: 'ICE', licensePlate: '测A10003', vinLastFour: '',
      initialMileage: 1000, currentMileage: 1200, fuelUnit: 'L',
    })
    await store.selectVehicle(store.vehicles[0].id)
    const before = ledger.transactions.length
    await store.createMaintenanceLog({
      serviceDate: '2026-12-22',
      mileage: 1200,
      serviceShop: '测试门店',
      itemsSummary: '更换机油',
      cost: 68000,
      nextServiceMileage: null,
    })
    expect(store.maintenanceLogs).toHaveLength(1)
    await store.deleteMaintenanceLog(store.maintenanceLogs[0].id)
    expect(store.maintenanceLogs).toEqual([])
    expect(ledger.transactions).toHaveLength(before)
  })
})
