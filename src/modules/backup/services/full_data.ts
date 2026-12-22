import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { useVehicleStore } from '../../vehicle/stores/use_vehicle_store'

/** 导出当前整库快照，覆盖记账、随礼借贷、车主模式和本机设置。 */
export async function exportFullSnapshot(): Promise<Uint8Array> {
  const transactionStore = useTransactionStore()
  const vehicleStore = useVehicleStore()
  const settingsStore = useSettingsStore()
  await Promise.all([
    transactionStore.initialize(),
    vehicleStore.initialize(),
    settingsStore.initialize(),
  ])
  return transactionStore.exportBackup()
}

/** 用完整备份覆盖本地库，并重新加载各业务模块的内存状态。 */
export async function restoreFullBackup(snapshot: Uint8Array): Promise<void> {
  const transactionStore = useTransactionStore()
  const vehicleStore = useVehicleStore()
  const settingsStore = useSettingsStore()
  await transactionStore.restoreBackup(snapshot)
  await Promise.all([vehicleStore.reload(), settingsStore.reload()])
}

/** 清空流水、随礼借贷和车主档案，分类与设置偏好保留。 */
export async function clearAllBusinessData(): Promise<void> {
  const transactionStore = useTransactionStore()
  const vehicleStore = useVehicleStore()
  await Promise.all([transactionStore.initialize(), vehicleStore.initialize()])
  const ids = transactionStore.transactions.map((item) => item.id)
  if (ids.length > 0) await transactionStore.deleteTransactions(ids)
  await vehicleStore.clearAllData()
}
