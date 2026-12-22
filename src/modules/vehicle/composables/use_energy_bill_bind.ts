import { formatCentsPlain } from '../../../shared/utils/money'
import type { TransactionView } from '../../transactions/models/transaction'
import type { FuelLogEntity } from '../models/vehicle'
import {
  findMatchingFuelLogs,
  isEnergyExpense,
  linkedFuelLog,
  mergeFuelPrompt,
} from '../services/vehicle_fuel_bind'
import { useVehicleStore } from '../stores/use_vehicle_store'

export type EnergyBindResult =
  | { kind: 'skip' }
  | { kind: 'merged'; log: FuelLogEntity }
  | { kind: 'edit'; bill: TransactionView; vehicleId: string }

export async function resolveEnergyBillBind(
  bill: TransactionView,
  vehicleId: string | null,
): Promise<EnergyBindResult> {
  if (!bill.isVehicleExpense || !isEnergyExpense(bill)) return { kind: 'skip' }
  const store = useVehicleStore()
  await store.initialize()
  const logs = await store.listAllFuelLogs()
  const linked = linkedFuelLog(logs, bill.id)
  if (linked) return { kind: 'merged', log: linked }

  const resolvedVehicleId = vehicleId
    ?? bill.vehicleId
    ?? (store.vehicles.length === 1 ? store.vehicles[0].id : null)
  const matches = findMatchingFuelLogs(logs, bill, resolvedVehicleId)
  if (matches.length) {
    const [candidate] = matches
    if (window.confirm(mergeFuelPrompt(candidate, formatCentsPlain(bill.amount)))) {
      await store.linkFuelLogTransaction(candidate.id, bill.id)
      const merged = (await store.listAllFuelLogs()).find((log) => log.id === candidate.id) ?? candidate
      return { kind: 'merged', log: { ...merged, transactionId: bill.id } }
    }
  }
  if (!resolvedVehicleId) throw new Error('燃油费或充电费需要先指定载具，才能补全加油记录')
  return { kind: 'edit', bill, vehicleId: resolvedVehicleId }
}
