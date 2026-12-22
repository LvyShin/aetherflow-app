import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { ALL_VEHICLES_ID } from '../constants/default_vehicles'
import type {
  FuelLogDraft,
  MaintenanceLogDraft,
  VehicleDraft,
  VehiclePeriodMode,
  VehicleSubView,
} from '../models/vehicle'
import { SqliteVehicleRepository } from '../repositories/sqlite_vehicle_repository'
import type { VehicleImportPreview, VehicleImportResult } from '../services/vehicle_import'
import { buildVehicleCostSummary } from '../services/vehicle_stats'

const repository = new SqliteVehicleRepository()

export const useVehicleStore = defineStore('vehicle', () => {
  const transactionStore = useTransactionStore()
  const vehicles = ref<Awaited<ReturnType<typeof repository.listVehicles>>>([])
  const fuelLogs = ref<Awaited<ReturnType<typeof repository.listFuelLogs>>>([])
  const maintenanceLogs = ref<Awaited<ReturnType<typeof repository.listMaintenanceLogs>>>([])
  const selectedVehicleId = ref(ALL_VEHICLES_ID)
  const subView = ref<VehicleSubView>('COST')
  const periodMode = ref<VehiclePeriodMode>('YEAR')
  const selectedYear = ref(new Date().getFullYear())
  const selectedMonth = ref(new Date().getMonth())
  const loading = ref(false)
  const error = ref('')
  let initialized = false

  const isGlobalScope = computed(() => !selectedVehicleId.value || selectedVehicleId.value === ALL_VEHICLES_ID)

  const selectedVehicle = computed(() => {
    if (isGlobalScope.value) return null
    return vehicles.value.find((vehicle) => vehicle.id === selectedVehicleId.value) ?? null
  })

  const vehicleNames = computed(() =>
    Object.fromEntries(vehicles.value.map((vehicle) => [vehicle.id, vehicle.name])),
  )

  const costSummary = computed(() => {
    return buildVehicleCostSummary({
      transactions: transactionStore.transactions,
      fuelLogs: fuelLogs.value,
      maintenanceLogs: maintenanceLogs.value,
      fuelUnits: Object.fromEntries(vehicles.value.map((vehicle) => [vehicle.id, vehicle.fuelUnit])),
      vehicleId: isGlobalScope.value ? null : selectedVehicleId.value,
      vehicleNames: vehicleNames.value,
      mode: periodMode.value,
      year: selectedYear.value,
      month: selectedMonth.value,
    })
  })

  const recentMaintenanceLabel = computed(() => {
    const latest = maintenanceLogs.value[0]
    if (!latest) return '暂无维保记录'
    if (isGlobalScope.value) {
      const name = vehicleNames.value[latest.vehicleId] ?? '未知载具'
      return `最近一次体检: ${latest.serviceDate} · ${name}`
    }
    return `最近一次体检: ${latest.serviceDate}`
  })

  async function initialize(): Promise<void> {
    if (initialized || loading.value) return
    await loadVehicleState()
  }

  async function reload(): Promise<void> {
    initialized = false
    await loadVehicleState()
  }

  async function loadVehicleState(): Promise<void> {
    loading.value = true
    error.value = ''
    try {
      await transactionStore.initialize()
      await repository.initialize()
      vehicles.value = await repository.listVehicles()
      selectedVehicleId.value = vehicles.value.length > 0 ? ALL_VEHICLES_ID : ''
      await refreshVehicleDetails()
      initialized = true
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '车主模块初始化失败'
    } finally {
      loading.value = false
    }
  }

  async function clearAllData(): Promise<void> {
    await repository.initialize()
    await repository.clearAllVehicleData()
    await reload()
  }

  async function refreshVehicleDetails(): Promise<void> {
    if (vehicles.value.length === 0) {
      fuelLogs.value = []
      maintenanceLogs.value = []
      return
    }
    if (isGlobalScope.value) {
      ;[fuelLogs.value, maintenanceLogs.value] = await Promise.all([
        repository.listAllFuelLogs(),
        repository.listAllMaintenanceLogs(),
      ])
      return
    }
    if (!selectedVehicleId.value) {
      fuelLogs.value = []
      maintenanceLogs.value = []
      return
    }
    ;[fuelLogs.value, maintenanceLogs.value] = await Promise.all([
      repository.listFuelLogs(selectedVehicleId.value),
      repository.listMaintenanceLogs(selectedVehicleId.value),
    ])
  }

  async function selectVehicle(vehicleId: string): Promise<void> {
    selectedVehicleId.value = vehicleId
    await refreshVehicleDetails()
  }

  async function selectAllVehicles(): Promise<void> {
    selectedVehicleId.value = ALL_VEHICLES_ID
    await refreshVehicleDetails()
  }

  function setSubView(view: VehicleSubView): void {
    subView.value = view
  }

  function setPeriodMode(mode: VehiclePeriodMode): void {
    periodMode.value = mode
  }

  function setYear(year: number): void {
    selectedYear.value = year
  }

  async function createVehicle(draft: VehicleDraft): Promise<void> {
    const id = await repository.createVehicle(draft)
    vehicles.value = await repository.listVehicles()
    await selectVehicle(id)
  }

  async function updateVehicle(id: string, draft: VehicleDraft): Promise<void> {
    await repository.updateVehicle(id, draft)
    vehicles.value = await repository.listVehicles()
  }

  async function deleteSelectedVehicle(): Promise<void> {
    if (isGlobalScope.value || !selectedVehicleId.value) {
      throw new Error('请先选择要删除的载具')
    }
    if (vehicles.value.length <= 1) throw new Error('至少保留一台载具')
    await repository.deleteVehicle(selectedVehicleId.value)
    vehicles.value = await repository.listVehicles()
    selectedVehicleId.value = vehicles.value.length > 0 ? ALL_VEHICLES_ID : ''
    await refreshVehicleDetails()
  }

  async function importVehicleLogs(preview: VehicleImportPreview): Promise<VehicleImportResult> {
    if (!selectedVehicle.value || preview.vehicleId !== selectedVehicle.value.id) {
      throw new Error('当前载具已变更，请重新选择文件')
    }
    const result = await repository.importVehicleLogs(preview)
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
    if (selectedVehicleId.value === preview.vehicleId && result.latestYear !== null) {
      setSubView(preview.kind === 'fuel' ? 'COST' : 'MAINT')
      setPeriodMode('YEAR')
      setYear(result.latestYear)
    }
    return result
  }

  async function listAllFuelLogs(): Promise<typeof fuelLogs.value> {
    await repository.initialize()
    return repository.listAllFuelLogs()
  }

  async function createFuelLog(draft: Omit<FuelLogDraft, 'vehicleId'>, vehicleId = selectedVehicleId.value): Promise<void> {
    if (!vehicles.value.some(vehicle => vehicle.id === vehicleId)) {
      throw new Error('请先选择载具后再记补能')
    }
    await repository.createFuelLog({ ...draft, vehicleId })
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function linkFuelLogTransaction(id: string, transactionId: string | null): Promise<void> {
    await repository.linkFuelLogTransaction(id, transactionId)
    await refreshVehicleDetails()
  }

  async function updateFuelLog(
    id: string,
    draft: Omit<FuelLogDraft, 'vehicleId'>,
    vehicleId?: string,
  ): Promise<void> {
    const targetVehicleId = vehicleId ?? selectedVehicleId.value
    if (!targetVehicleId || targetVehicleId === ALL_VEHICLES_ID) {
      throw new Error('请先选择载具')
    }
    const previous = (await repository.listAllFuelLogs()).find((log) => log.id === id)
    await repository.updateFuelLog(id, {
      ...draft,
      vehicleId: targetVehicleId,
      transactionId: previous?.transactionId ?? draft.transactionId ?? null,
    })
    if (previous?.transactionId) {
      const linked = transactionStore.transactions.find((row) => row.id === previous.transactionId)
      if (linked && (linked.amount !== draft.totalAmount || linked.transactedAt !== draft.fuelDate)) {
        await transactionStore.updateTransaction(linked.id, {
          accountId: linked.accountId,
          categoryId: linked.categoryId,
          amount: draft.totalAmount,
          flowType: 'EXPENSE',
          transactedAt: draft.fuelDate,
          merchant: linked.merchant,
          remark: draft.remark ?? linked.remark,
          sourceTag: linked.sourceTag,
          giftReturned: linked.giftReturned,
          isVehicleExpense: linked.isVehicleExpense,
          vehicleId: linked.vehicleId,
        })
      }
    }
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function deleteFuelLog(id: string): Promise<void> {
    await repository.deleteFuelLog(id)
    await refreshVehicleDetails()
  }

  async function createMaintenanceLog(
    draft: Omit<MaintenanceLogDraft, 'vehicleId'>,
  ): Promise<void> {
    if (isGlobalScope.value || !selectedVehicleId.value) {
      throw new Error('请先选择载具后再记维保')
    }
    await repository.createMaintenanceLog({ ...draft, vehicleId: selectedVehicleId.value })
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function updateMaintenanceLog(
    id: string,
    draft: Omit<MaintenanceLogDraft, 'vehicleId'>,
    vehicleId?: string,
  ): Promise<void> {
    const targetVehicleId = vehicleId ?? selectedVehicleId.value
    if (!targetVehicleId || targetVehicleId === ALL_VEHICLES_ID) {
      throw new Error('请先选择载具')
    }
    await repository.updateMaintenanceLog(id, {
      ...draft,
      vehicleId: targetVehicleId,
    })
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function deleteMaintenanceLog(id: string): Promise<void> {
    await repository.deleteMaintenanceLog(id)
    await refreshVehicleDetails()
  }

  return {
    vehicles,
    fuelLogs,
    maintenanceLogs,
    selectedVehicleId,
    selectedVehicle,
    isGlobalScope,
    vehicleNames,
    subView,
    periodMode,
    selectedYear,
    selectedMonth,
    loading,
    error,
    costSummary,
    recentMaintenanceLabel,
    initialize,
    reload,
    clearAllData,
    selectVehicle,
    selectAllVehicles,
    setSubView,
    setPeriodMode,
    setYear,
    createVehicle,
    updateVehicle,
    deleteSelectedVehicle,
    importVehicleLogs,
    listAllFuelLogs,
    createFuelLog,
    updateFuelLog,
    linkFuelLogTransaction,
    deleteFuelLog,
    createMaintenanceLog,
    updateMaintenanceLog,
    deleteMaintenanceLog,
  }
})
