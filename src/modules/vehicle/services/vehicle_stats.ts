import type { TransactionView } from '../../transactions/models/transaction'
import type {
  FuelLogEntity,
  FuelUnit,
  MaintenanceLogEntity,
  VehicleCostSummary,
  VehiclePeriodMode,
} from '../models/vehicle'
import { calculateAverageConsumption } from './automotive_engine'
import { expenseLabel, isPublicTransitExpense } from './vehicle_expense'

type Expense = Pick<TransactionView, 'vehicleId' | 'transactedAt' | 'amount' | 'subcategoryName'>

export function buildVehicleCostSummary(input: {
  transactions: TransactionView[]
  fuelLogs: FuelLogEntity[]
  maintenanceLogs?: MaintenanceLogEntity[]
  fuelUnits?: Record<string, FuelUnit>
  /** 传入具体载具 ID；为空则聚合全部车主支出 */
  vehicleId?: string | null
  vehicleNames?: Record<string, string>
  mode: VehiclePeriodMode
  year: number
  month?: number
}): VehicleCostSummary {
  const scopedVehicleId = input.vehicleId ?? null
  const vehicleFuelLogs =
    scopedVehicleId === null
      ? input.fuelLogs
      : input.fuelLogs.filter((log) => log.vehicleId === scopedVehicleId)
  const maintenance = (input.maintenanceLogs ?? []).filter((log) =>
    log.cost > 0 && (scopedVehicleId === null || log.vehicleId === scopedVehicleId),
  )
  // 车主统计以记录为准，已联动到收支账本的同一笔费用不再叠加。
  const linked = new Set([...vehicleFuelLogs, ...maintenance].map((log) => log.transactionId).filter(Boolean))
  // 只有显式绑定到车主模式的交通账单才计入。未指定载具时，仅在唯一载具下推断归属。
  const ids = Object.keys(input.vehicleNames ?? {})
  const onlyVehicle = ids.length === 1 ? ids[0] : null
  const expenses: TransactionView[] = []
  for (const row of input.transactions) {
    if (row.flowType !== 'EXPENSE' || linked.has(row.id) || !row.isVehicleExpense) continue
    if (isPublicTransitExpense(row)) continue
    const vehicleId = row.vehicleId ?? onlyVehicle
    if (scopedVehicleId !== null && vehicleId !== scopedVehicleId) continue
    expenses.push(row.vehicleId === vehicleId ? row : { ...row, vehicleId })
  }
  // 旧版 AI 维保没有保存流水 ID，仅排除同次写入且项目、金额、车辆一致的配对流水。
  const legacy = expenses.filter((row) => row.sourceTag === 'AI保养')
  const services = maintenance.map((log) => {
    if (!log.transactionId && legacy.length) {
      const match = legacy.find((row) => !linked.has(row.id) && row.vehicleId === log.vehicleId &&
        row.amount === log.cost && row.remark === log.itemsSummary && Math.abs(row.createdAt - log.createdAt) < 5000)
      if (match) linked.add(match.id)
    }
    return {
      vehicleId: log.vehicleId, transactedAt: new Date(`${log.serviceDate}T12:00:00`).getTime(),
      amount: log.cost, subcategoryName: '维修保养',
    }
  })
  const bills = expenses.filter((row) => !linked.has(row.id))
  const rangedBills = filterTransactions(bills, input.mode, input.year, input.month)
  const rangedTransactions = [...rangedBills, ...filterTransactions(services, input.mode, input.year, input.month)]
  const rangedFuelLogs = filterFuelLogs(vehicleFuelLogs, input.mode, input.year, input.month)

  const fuelCostFromLogs = rangedFuelLogs.reduce((total, log) => total + log.totalAmount, 0)
  const fuelVolume = rangedFuelLogs.reduce((total, log) => total + log.volume, 0)
  const transactionCost = rangedTransactions.reduce((total, row) => total + row.amount, 0)
  const totalCost = transactionCost + fuelCostFromLogs
  const expenseCount = rangedTransactions.length + rangedFuelLogs.length

  const ranks = buildRanks(rangedTransactions, rangedFuelLogs, input.fuelUnits)
  const vehicleRanks = buildVehicleRanks(
    rangedTransactions,
    rangedFuelLogs,
    input.vehicleNames ?? {},
  )
  const yearCompare = buildYearCompare(
    [...bills, ...services],
    vehicleFuelLogs,
  )

  return {
    expenses: rangedBills,
    expenseYears: [...new Set(bills.map(row => new Date(row.transactedAt).getFullYear()))],
    totalCost,
    expenseCount,
    fuelCost: fuelCostFromLogs + rangedBills.reduce((sum, row) =>
      sum + (['燃油费', '充电费'].includes(row.subcategoryName) ? row.amount : 0), 0),
    fuelVolume: Number(fuelVolume.toFixed(2)),
    // 多车汇总时里程/单位不一致，不计算混合平均能耗
    averageConsumption:
      scopedVehicleId === null
        ? null
        : calculateAverageConsumption(
            rangedFuelLogs.map((log) => ({
              odometer: log.odometer,
              volume: log.volume,
              isFull: log.isFull,
            })),
          ),
    ranks,
    vehicleRanks,
    yearCompare,
  }
}

function filterTransactions<T extends Expense>(
  rows: T[],
  mode: VehiclePeriodMode,
  year: number,
  month?: number,
): T[] {
  if (mode === 'ALL') return rows
  return rows.filter((row) => {
    const date = new Date(row.transactedAt)
    if (date.getFullYear() !== year) return false
    if (mode === 'MONTH') return date.getMonth() === (month ?? 0)
    return true
  })
}

function filterFuelLogs(
  rows: FuelLogEntity[],
  mode: VehiclePeriodMode,
  year: number,
  month?: number,
): FuelLogEntity[] {
  if (mode === 'ALL') return rows
  return rows.filter((row) => {
    const date = new Date(row.fuelDate)
    if (date.getFullYear() !== year) return false
    if (mode === 'MONTH') return date.getMonth() === (month ?? 0)
    return true
  })
}

function buildRanks(
  transactions: Expense[],
  fuelLogs: FuelLogEntity[],
  units?: Record<string, FuelUnit>,
): VehicleCostSummary['ranks'] {
  const buckets = new Map<string, { label: string; amount: number; count: number }>()

  for (const transaction of transactions) {
    const label = expenseLabel(transaction.subcategoryName)
    const current = buckets.get(label) ?? { label, amount: 0, count: 0 }
    current.amount += transaction.amount
    current.count += 1
    buckets.set(label, current)
  }

  for (const log of fuelLogs) {
    const label = units?.[log.vehicleId] === 'kWh' ? '充电费' : '燃油费'
    const current = buckets.get(label) ?? { label, amount: 0, count: 0 }
    current.amount += log.totalAmount
    current.count++
    buckets.set(label, current)
  }

  return [...buckets.values()].sort((left, right) => right.amount - left.amount)
}

function buildVehicleRanks(
  transactions: Expense[],
  fuelLogs: FuelLogEntity[],
  vehicleNames: Record<string, string>,
): VehicleCostSummary['vehicleRanks'] {
  const buckets = new Map<string, { vehicleId: string; label: string; amount: number; count: number }>()

  for (const transaction of transactions) {
    const vehicleId = transaction.vehicleId || 'unknown'
    const current = buckets.get(vehicleId) ?? {
      vehicleId,
      label: vehicleNames[vehicleId] || '未关联载具',
      amount: 0,
      count: 0,
    }
    current.amount += transaction.amount
    current.count += 1
    buckets.set(vehicleId, current)
  }

  for (const log of fuelLogs) {
    const current = buckets.get(log.vehicleId) ?? {
      vehicleId: log.vehicleId,
      label: vehicleNames[log.vehicleId] || '未知载具',
      amount: 0,
      count: 0,
    }
    current.amount += log.totalAmount
    current.count += 1
    buckets.set(log.vehicleId, current)
  }

  return [...buckets.values()].sort((left, right) => right.amount - left.amount)
}

function buildYearCompare(
  transactions: Expense[],
  fuelLogs: FuelLogEntity[],
): VehicleCostSummary['yearCompare'] {
  const endYear = new Date().getFullYear()
  return Array.from({ length: 5 }, (_, index) => {
    const year = endYear - 4 + index
    const txAmount = transactions
      .filter((row) => new Date(row.transactedAt).getFullYear() === year)
      .reduce((total, row) => total + row.amount, 0)
    const fuelAmount = fuelLogs
      .filter((row) => new Date(row.fuelDate).getFullYear() === year)
      .reduce((total, row) => total + row.totalAmount, 0)
    return { year, amount: txAmount + fuelAmount }
  })
}
