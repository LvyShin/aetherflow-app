import type { TransactionView } from '../../transactions/models/transaction'
import type {
  FuelLogEntity,
  VehicleCostSummary,
  VehiclePeriodMode,
} from '../models/vehicle'
import { calculateAverageConsumption } from './automotive_engine'

export function buildVehicleCostSummary(input: {
  transactions: TransactionView[]
  fuelLogs: FuelLogEntity[]
  vehicleId: string
  mode: VehiclePeriodMode
  year: number
  month?: number
}): VehicleCostSummary {
  const rangedTransactions = filterTransactions(
    input.transactions.filter(
      (transaction) =>
        transaction.isVehicleExpense &&
        transaction.vehicleId === input.vehicleId &&
        transaction.flowType === 'EXPENSE',
    ),
    input.mode,
    input.year,
    input.month,
  )
  const rangedFuelLogs = filterFuelLogs(input.fuelLogs, input.mode, input.year, input.month)

  const fuelCostFromLogs = rangedFuelLogs.reduce((total, log) => total + log.totalAmount, 0)
  const fuelVolume = rangedFuelLogs.reduce((total, log) => total + log.volume, 0)
  const transactionCost = rangedTransactions.reduce((total, row) => total + row.amount, 0)
  const totalCost = transactionCost + fuelCostFromLogs
  const expenseCount = rangedTransactions.length + rangedFuelLogs.length

  const ranks = buildRanks(rangedTransactions, rangedFuelLogs)
  const yearCompare = buildYearCompare(input.transactions, input.fuelLogs, input.vehicleId)

  return {
    totalCost,
    expenseCount,
    fuelCost: fuelCostFromLogs,
    fuelVolume: Number(fuelVolume.toFixed(2)),
    averageConsumption: calculateAverageConsumption(
      input.fuelLogs.map((log) => ({
        odometer: log.odometer,
        volume: log.volume,
        isFull: log.isFull,
      })),
    ),
    ranks,
    yearCompare,
  }
}

function filterTransactions(
  rows: TransactionView[],
  mode: VehiclePeriodMode,
  year: number,
  month?: number,
): TransactionView[] {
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
  transactions: TransactionView[],
  fuelLogs: FuelLogEntity[],
): VehicleCostSummary['ranks'] {
  const buckets = new Map<string, { label: string; amount: number; count: number }>()

  for (const transaction of transactions) {
    const label = transaction.primaryCategoryName || transaction.categoryName || '其他'
    const current = buckets.get(label) ?? { label, amount: 0, count: 0 }
    current.amount += transaction.amount
    current.count += 1
    buckets.set(label, current)
  }

  if (fuelLogs.length > 0) {
    const fuelAmount = fuelLogs.reduce((total, log) => total + log.totalAmount, 0)
    const current = buckets.get('燃油费') ?? { label: '燃油费', amount: 0, count: 0 }
    current.amount += fuelAmount
    current.count += fuelLogs.length
    buckets.set('燃油费', current)
  }

  return [...buckets.values()].sort((left, right) => right.amount - left.amount)
}

function buildYearCompare(
  transactions: TransactionView[],
  fuelLogs: FuelLogEntity[],
  vehicleId: string,
): VehicleCostSummary['yearCompare'] {
  const endYear = new Date().getFullYear()
  return Array.from({ length: 5 }, (_, index) => {
    const year = endYear - 4 + index
    const txAmount = transactions
      .filter(
        (row) =>
          row.isVehicleExpense &&
          row.vehicleId === vehicleId &&
          row.flowType === 'EXPENSE' &&
          new Date(row.transactedAt).getFullYear() === year,
      )
      .reduce((total, row) => total + row.amount, 0)
    const fuelAmount = fuelLogs
      .filter((row) => new Date(row.fuelDate).getFullYear() === year)
      .reduce((total, row) => total + row.totalAmount, 0)
    return { year, amount: txAmount + fuelAmount }
  })
}
