<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import VehicleCostPanel from '../components/VehicleCostPanel.vue'
import VehicleEditorSheet from '../components/VehicleEditorSheet.vue'
import VehicleFuelSheet from '../components/VehicleFuelSheet.vue'
import VehicleHeaderCard from '../components/VehicleHeaderCard.vue'
import VehicleMaintenancePanel from '../components/VehicleMaintenancePanel.vue'
import VehicleMaintenanceSheet from '../components/VehicleMaintenanceSheet.vue'
import VehiclePickerPanel from '../components/VehiclePickerPanel.vue'
import type {
  FuelLogEntity,
  MaintenanceLogEntity,
  VehicleDraft,
  VehicleEntity,
} from '../models/vehicle'
import { useVehicleStore } from '../stores/use_vehicle_store'

const store = useVehicleStore()
const {
  vehicles,
  selectedVehicleId,
  selectedVehicle,
  isGlobalScope,
  vehicleNames,
  subView,
  periodMode,
  selectedYear,
  loading,
  error,
  costSummary,
  fuelLogs,
  maintenanceLogs,
  recentMaintenanceLabel,
} = storeToRefs(store)

const pickerOpen = ref(false)
const editorOpen = ref(false)
const editingVehicle = ref(false)
const fuelOpen = ref(false)
const editingFuelLog = ref<FuelLogEntity | null>(null)
const maintOpen = ref(false)
const editingMaintLog = ref<MaintenanceLogEntity | null>(null)

const years = computed(() => {
  const current = new Date().getFullYear()
  return [current, current - 1, current - 2, current - 3, current - 4]
})

const fuelUnitLabel = computed(() => {
  if (editingFuelLog.value) {
    const vehicle = vehicles.value.find((item) => item.id === editingFuelLog.value?.vehicleId)
    return vehicle?.fuelUnit ?? 'L'
  }
  if (isGlobalScope.value) return 'L'
  return selectedVehicle.value?.fuelUnit ?? 'L'
})
const vehicleFuelUnits = computed(() =>
  Object.fromEntries(vehicles.value.map((vehicle) => [vehicle.id, vehicle.fuelUnit])),
)
const editorVehicle = computed(() => (editingVehicle.value ? selectedVehicle.value : null))
const hasVehicles = computed(() => vehicles.value.length > 0)
const fuelSheetOdometer = computed(() => {
  if (editingFuelLog.value) {
    const vehicle = vehicles.value.find((item) => item.id === editingFuelLog.value?.vehicleId)
    return vehicle?.currentMileage ?? editingFuelLog.value.odometer
  }
  return selectedVehicle.value?.currentMileage ?? 0
})
const maintSheetMileage = computed(() => {
  if (editingMaintLog.value) {
    const vehicle = vehicles.value.find((item) => item.id === editingMaintLog.value?.vehicleId)
    return vehicle?.currentMileage ?? editingMaintLog.value.mileage
  }
  return selectedVehicle.value?.currentMileage ?? 0
})

onMounted(() => {
  void store.initialize()
})

async function handleSelectVehicle(vehicleId: string): Promise<void> {
  await store.selectVehicle(vehicleId)
  pickerOpen.value = false
}

async function handleSelectAllVehicles(): Promise<void> {
  await store.selectAllVehicles()
  pickerOpen.value = false
}

function openCreateVehicle(): void {
  pickerOpen.value = false
  editingVehicle.value = false
  editorOpen.value = true
}

async function openEditVehicle(vehicle: VehicleEntity): Promise<void> {
  pickerOpen.value = false
  // 编辑和删除共用当前载具，必须先切换到用户点选的那一台。
  if (vehicle.id !== selectedVehicleId.value) await store.selectVehicle(vehicle.id)
  if (selectedVehicle.value?.id !== vehicle.id) return
  editingVehicle.value = true
  editorOpen.value = true
}

async function handleSaveVehicle(draft: VehicleDraft): Promise<void> {
  try {
    if (editingVehicle.value && selectedVehicle.value) {
      await store.updateVehicle(selectedVehicle.value.id, draft)
    } else {
      await store.createVehicle(draft)
    }
    editorOpen.value = false
    editingVehicle.value = false
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存载具失败')
  }
}

async function handleDeleteVehicle(): Promise<void> {
  if (!window.confirm('确定删除当前载具及其补能、维保记录吗？')) return
  try {
    await store.deleteSelectedVehicle()
    pickerOpen.value = false
    editorOpen.value = false
    editingVehicle.value = false
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除失败')
  }
}

function openCreateFuel(): void {
  if (isGlobalScope.value) {
    window.alert('请先在载具列表中选择具体车辆，再记补能')
    return
  }
  editingFuelLog.value = null
  fuelOpen.value = true
}

function openEditFuel(log: FuelLogEntity): void {
  editingFuelLog.value = log
  fuelOpen.value = true
}

async function handleSaveFuel(
  payload: Parameters<typeof store.createFuelLog>[0],
): Promise<void> {
  try {
    if (editingFuelLog.value) {
      await store.updateFuelLog(
        editingFuelLog.value.id,
        payload,
        editingFuelLog.value.vehicleId,
      )
    } else {
      await store.createFuelLog(payload)
    }
    fuelOpen.value = false
    editingFuelLog.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存补能失败')
  }
}

async function handleDeleteFuel(): Promise<void> {
  if (!editingFuelLog.value) return
  if (!window.confirm('确定删除这条补能记录吗？')) return
  try {
    await store.deleteFuelLog(editingFuelLog.value.id)
    fuelOpen.value = false
    editingFuelLog.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除补能失败')
  }
}

function openCreateMaint(): void {
  if (isGlobalScope.value) {
    window.alert('请先在载具列表中选择具体车辆，再记维保')
    return
  }
  editingMaintLog.value = null
  maintOpen.value = true
}

function openEditMaint(log: MaintenanceLogEntity): void {
  editingMaintLog.value = log
  maintOpen.value = true
}

async function handleSaveMaint(
  payload: Parameters<typeof store.createMaintenanceLog>[0],
): Promise<void> {
  try {
    if (editingMaintLog.value) {
      await store.updateMaintenanceLog(
        editingMaintLog.value.id,
        payload,
        editingMaintLog.value.vehicleId,
      )
    } else {
      await store.createMaintenanceLog(payload)
    }
    maintOpen.value = false
    editingMaintLog.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存维保失败')
  }
}

async function handleDeleteMaint(): Promise<void> {
  if (!editingMaintLog.value) return
  if (!window.confirm('确定删除这条维保记录吗？')) return
  try {
    await store.deleteMaintenanceLog(editingMaintLog.value.id)
    maintOpen.value = false
    editingMaintLog.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除维保失败')
  }
}
</script>

<template>
  <div class="vehicle-page">
    <VehicleHeaderCard
      :is-global-scope="isGlobalScope"
      :picker-open="pickerOpen"
      :sub-view="subView"
      :vehicle="selectedVehicle"
      :vehicle-count="vehicles.length"
      @add="openCreateVehicle"
      @toggle-picker="pickerOpen = !pickerOpen"
      @update:sub-view="store.setSubView"
    />

    <VehiclePickerPanel
      :open="pickerOpen"
      :selected-vehicle-id="selectedVehicleId"
      :vehicles="vehicles"
      @add="openCreateVehicle"
      @edit="openEditVehicle"
      @remove="handleDeleteVehicle"
      @select="handleSelectVehicle"
      @select-all="handleSelectAllVehicles"
    />

    <p v-if="error" class="form-error">{{ error }}</p>
    <div v-if="loading" class="loading-state"><span />正在打开车主账本…</div>

    <template v-else-if="hasVehicles">
      <VehicleCostPanel
        v-if="subView === 'COST'"
        :fuel-logs="fuelLogs"
        :fuel-unit-label="fuelUnitLabel"
        :is-global-scope="isGlobalScope"
        :period-mode="periodMode"
        :selected-year="selectedYear"
        :summary="costSummary"
        :vehicle-fuel-units="vehicleFuelUnits"
        :vehicle-names="vehicleNames"
        :years="years"
        @add-fuel="openCreateFuel"
        @select-fuel="openEditFuel"
        @update:period-mode="store.setPeriodMode"
        @update:selected-year="store.setYear"
      />
      <VehicleMaintenancePanel
        v-else
        :is-global-scope="isGlobalScope"
        :logs="maintenanceLogs"
        :recent-label="recentMaintenanceLabel"
        :vehicle-names="vehicleNames"
        @add="openCreateMaint"
        @select="openEditMaint"
      />
    </template>

    <div v-else class="empty-state">
      <strong>还没有载具档案</strong>
      <p>添加第一台车后，即可开始记录补能与维保。</p>
      <button type="button" @click="openCreateVehicle">添加载具</button>
    </div>

    <VehicleEditorSheet
      :open="editorOpen"
      :vehicle="editorVehicle"
      @close="editorOpen = false; editingVehicle = false"
      @remove="handleDeleteVehicle"
      @save="handleSaveVehicle"
    />
    <VehicleFuelSheet
      :default-odometer="fuelSheetOdometer"
      :fuel-log="editingFuelLog"
      :fuel-unit-label="fuelUnitLabel"
      :open="fuelOpen"
      @close="fuelOpen = false; editingFuelLog = null"
      @remove="handleDeleteFuel"
      @save="handleSaveFuel"
    />
    <VehicleMaintenanceSheet
      :default-mileage="maintSheetMileage"
      :maintenance-log="editingMaintLog"
      :open="maintOpen"
      @close="maintOpen = false; editingMaintLog = null"
      @remove="handleDeleteMaint"
      @save="handleSaveMaint"
    />
  </div>
</template>

<style scoped>
.vehicle-page {
  display: grid;
  gap: 14px;
  padding-bottom: 12px;
}

.loading-state,
.empty-state {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 36px 12px;
  color: var(--muted);
  text-align: center;
  font-size: 0.72rem;
}

.loading-state span {
  width: 28px;
  height: 28px;
  border: 2px solid var(--line);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.empty-state strong {
  color: var(--text);
  font-size: 0.9rem;
}

.empty-state button,
.form-error {
  margin-top: 4px;
}

.empty-state button {
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: var(--primary);
  color: white;
  font-weight: 700;
  cursor: pointer;
}

.form-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(231, 79, 89, 0.08);
  color: var(--danger);
  font-size: 0.68rem;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
