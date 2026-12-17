import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type {
  FuelLogDraft,
  MaintenanceLogDraft,
  VehicleDraft,
  VehiclePeriodMode,
  VehicleSubView,
} from '../models/vehicle'
import { SqliteVehicleRepository } from '../repositories/sqlite_vehicle_repository'
import { buildVehicleCostSummary } from '../services/vehicle_stats'

const repository = new SqliteVehicleRepository()

export const useVehicleStore = defineStore('vehicle', () => {
  const transactionStore = useTransactionStore()
  const vehicles = ref<Awaited<ReturnType<typeof repository.listVehicles>>>([])
  const fuelLogs = ref<Awaited<ReturnType<typeof repository.listFuelLogs>>>([])
  const maintenanceLogs = ref<Awaited<ReturnType<typeof repository.listMaintenanceLogs>>>([])
  const selectedVehicleId = ref('')
  const subView = ref<VehicleSubView>('COST')
  const periodMode = ref<VehiclePeriodMode>('YEAR')
  const selectedYear = ref(new Date().getFullYear())
  const selectedMonth = ref(new Date().getMonth())
  const loading = ref(false)
  const error = ref('')
  let initialized = false

  const selectedVehicle = computed(
    () => vehicles.value.find((vehicle) => vehicle.id === selectedVehicleId.value) ?? null,
  )

  const costSummary = computed(() => {
    if (!selectedVehicleId.value) {
      return {
        totalCost: 0,
        expenseCount: 0,
        fuelCost: 0,
        fuelVolume: 0,
        averageConsumption: null,
        ranks: [],
        yearCompare: [],
      }
    }
    return buildVehicleCostSummary({
      transactions: transactionStore.transactions,
      fuelLogs: fuelLogs.value,
      vehicleId: selectedVehicleId.value,
      mode: periodMode.value,
      year: selectedYear.value,
      month: selectedMonth.value,
    })
  })

  const recentMaintenanceLabel = computed(() => {
    const latest = maintenanceLogs.value[0]
    return latest ? `最近一次体检: ${latest.serviceDate}` : '暂无维保记录'
  })

  async function initialize(): Promise<void> {
    if (initialized || loading.value) return
    loading.value = true
    error.value = ''
    try {
      await transactionStore.initialize()
      await repository.initialize()
      vehicles.value = await repository.listVehicles()
      selectedVehicleId.value = vehicles.value[0]?.id ?? ''
      await refreshVehicleDetails()
      initialized = true
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '车主模块初始化失败'
    } finally {
      loading.value = false
    }
  }

  async function refreshVehicleDetails(): Promise<void> {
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
    if (!selectedVehicleId.value) return
    if (vehicles.value.length <= 1) throw new Error('至少保留一台载具')
    await repository.deleteVehicle(selectedVehicleId.value)
    vehicles.value = await repository.listVehicles()
    selectedVehicleId.value = vehicles.value[0]?.id ?? ''
    await refreshVehicleDetails()
  }

  async function createFuelLog(draft: Omit<FuelLogDraft, 'vehicleId'>): Promise<void> {
    if (!selectedVehicleId.value) throw new Error('请先选择载具')
    await repository.createFuelLog({ ...draft, vehicleId: selectedVehicleId.value })
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function updateFuelLog(
    id: string,
    draft: Omit<FuelLogDraft, 'vehicleId'>,
  ): Promise<void> {
    if (!selectedVehicleId.value) throw new Error('请先选择载具')
    await repository.updateFuelLog(id, { ...draft, vehicleId: selectedVehicleId.value })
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
    if (!selectedVehicleId.value) throw new Error('请先选择载具')
    await repository.createMaintenanceLog({ ...draft, vehicleId: selectedVehicleId.value })
    vehicles.value = await repository.listVehicles()
    await refreshVehicleDetails()
  }

  async function updateMaintenanceLog(
    id: string,
    draft: Omit<MaintenanceLogDraft, 'vehicleId'>,
  ): Promise<void> {
    if (!selectedVehicleId.value) throw new Error('请先选择载具')
    await repository.updateMaintenanceLog(id, {
      ...draft,
      vehicleId: selectedVehicleId.value,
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
    subView,
    periodMode,
    selectedYear,
    selectedMonth,
    loading,
    error,
    costSummary,
    recentMaintenanceLabel,
    initialize,
    selectVehicle,
    setSubView,
    setPeriodMode,
    setYear,
    createVehicle,
    updateVehicle,
    deleteSelectedVehicle,
    createFuelLog,
    updateFuelLog,
    deleteFuelLog,
    createMaintenanceLog,
    updateMaintenanceLog,
    deleteMaintenanceLog,
  }
})
