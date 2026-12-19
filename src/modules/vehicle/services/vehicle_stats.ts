import type { TransactionView } from '../../transactions/models/transaction'
import type {
  FuelLogEntity,
  FuelUnit,
  MaintenanceLogEntity,
  VehicleCostSummary,
  VehiclePeriodMode,
} from '../models/vehicle'
import { calculateAverageConsumption } from './automotive_engine'

type Expense = Pick<TransactionView, 'vehicleId' | 'transactedAt' | 'amount' | 'primaryCategoryName' | 'categoryName'>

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
  const expenses = input.transactions.filter((row) =>
    row.isVehicleExpense && row.flowType === 'EXPENSE' && !linked.has(row.id) &&
    (scopedVehicleId === null || row.vehicleId === scopedVehicleId),
  )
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
      amount: log.cost, primaryCategoryName: '维保费', categoryName: '维保费',
    }
  })
  const vehicleTransactions: Expense[] = [...expenses.filter((row) => !linked.has(row.id)), ...services]

  const rangedTransactions = filterTransactions(
    vehicleTransactions,
    input.mode,
    input.year,
    input.month,
  )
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
    vehicleTransactions,
    vehicleFuelLogs,
  )

  return {
    totalCost,
    expenseCount,
    fuelCost: fuelCostFromLogs,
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

function filterTransactions(
  rows: Expense[],
  mode: VehiclePeriodMode,
  year: number,
  month?: number,
): Expense[] {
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
    const label = transaction.primaryCategoryName || transaction.categoryName || '其他'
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
