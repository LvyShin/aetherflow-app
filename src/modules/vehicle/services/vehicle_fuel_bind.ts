import type { TransactionView } from '../../transactions/models/transaction'
import type { FuelLogEntity } from '../models/vehicle'
import { expenseLabel } from './vehicle_expense'

export function isEnergyExpense(
  row: Pick<TransactionView, 'flowType' | 'subcategoryName'>,
): boolean {
  return row.flowType === 'EXPENSE' && ['燃油费', '充电费'].includes(expenseLabel(row.subcategoryName))
}

/** 加油表单只精确到分钟，账单秒级时间按同一分钟对齐。 */
export function sameFuelMinute(left: number, right: number): boolean {
  const start = new Date(left)
  const end = new Date(right)
  return start.getFullYear() === end.getFullYear()
    && start.getMonth() === end.getMonth()
    && start.getDate() === end.getDate()
    && start.getHours() === end.getHours()
    && start.getMinutes() === end.getMinutes()
}

export function linkedFuelLog(
  logs: FuelLogEntity[],
  transactionId: string,
): FuelLogEntity | undefined {
  return logs.find((log) => log.transactionId === transactionId)
}

export function findMatchingFuelLogs(
  logs: FuelLogEntity[],
  bill: Pick<TransactionView, 'id' | 'amount' | 'transactedAt' | 'vehicleId'>,
  vehicleId: string | null,
): FuelLogEntity[] {
  const scopedVehicleId = vehicleId ?? bill.vehicleId
  return logs.filter((log) => {
    if (log.transactionId && log.transactionId !== bill.id) return false
    if (scopedVehicleId && log.vehicleId !== scopedVehicleId) return false
    return log.totalAmount === bill.amount && sameFuelMinute(log.fuelDate, bill.transactedAt)
  })
}

export function mergeFuelPrompt(log: FuelLogEntity, amountText: string): string {
  const date = new Date(log.fuelDate)
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return `已有同一时间、同一金额的补能记录（${stamp} · ¥${amountText}），是否合并？`
}
