<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import VehicleBindSheet from '../components/VehicleBindSheet.vue'
import VehicleCostPanel from '../components/VehicleCostPanel.vue'
import VehicleEditorSheet from '../components/VehicleEditorSheet.vue'
import VehicleExpenseSheet from '../components/VehicleExpenseSheet.vue'
import type { TransactionView } from '../../transactions/models/transaction'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import VehicleFuelSheet from '../components/VehicleFuelSheet.vue'
import VehicleHeaderCard from '../components/VehicleHeaderCard.vue'
import VehicleImportSheet from '../components/VehicleImportSheet.vue'
import VehicleMaintenancePanel from '../components/VehicleMaintenancePanel.vue'
import VehicleMaintenanceSheet from '../components/VehicleMaintenanceSheet.vue'
import VehiclePickerPanel from '../components/VehiclePickerPanel.vue'
import type {
  FuelLogEntity,
  MaintenanceLogEntity,
  VehicleDraft,
  VehicleEntity,
} from '../models/vehicle'
import { resolveEnergyBillBind } from '../composables/use_energy_bill_bind'
import { vehicleBindDraft } from '../services/vehicle_expense'
import { isEnergyExpense } from '../services/vehicle_fuel_bind'
import { useVehicleStore } from '../stores/use_vehicle_store'

const store = useVehicleStore()
const ledger = useTransactionStore()
const {
  vehicles,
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
  fuelLogs,
  maintenanceLogs,
  recentMaintenanceLabel,
} = storeToRefs(store)

const pickerOpen = ref(false)
const editorOpen = ref(false)
const editingVehicle = ref(false)
const expenseOpen = ref(false)
const bindOpen = ref(false)
const editingExpense = ref<TransactionView | null>(null)
const editingFuelLog = ref<FuelLogEntity | null>(null)
const pendingFuelBill = ref<TransactionView | null>(null)
const pendingFuelVehicleId = ref<string | null>(null)
const fuelSheetOpen = computed(() => !!editingFuelLog.value || !!pendingFuelBill.value)
const maintOpen = ref(false)
const editingMaintLog = ref<MaintenanceLogEntity | null>(null)
const importOpen = ref(false)
const actionLabels = { fuel: '记一笔', maintenance: '记维保', import: '批量导入' }
type VehicleAction = keyof typeof actionLabels
const pendingAction = ref<VehicleAction | null>(null)
const selecting = ref(false)

const years = computed(() => {
  const current = new Date().getFullYear()
  const options = new Set(Array.from({ length: 5 }, (_, index) => current - index))
  options.add(selectedYear.value)
  for (const year of costSummary.value.expenseYears) options.add(year)
  for (const log of fuelLogs.value) options.add(new Date(log.fuelDate).getFullYear())
  for (const log of maintenanceLogs.value) options.add(Number(log.serviceDate.slice(0, 4)))
  return [...options].filter(Number.isFinite).sort((a, b) => b - a)
})

const periodFuelLogs = computed(() => {
  if (periodMode.value === 'ALL') return fuelLogs.value
  return fuelLogs.value.filter((log) => {
    const date = new Date(log.fuelDate)
    return date.getFullYear() === selectedYear.value &&
      (periodMode.value === 'YEAR' || date.getMonth() === selectedMonth.value)
  })
})

const fuelUnitLabel = computed(() => {
  const vehicleId = editingFuelLog.value?.vehicleId ?? pendingFuelVehicleId.value
  if (vehicleId) {
    const vehicle = vehicles.value.find((item) => item.id === vehicleId)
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
  const vehicleId = editingFuelLog.value?.vehicleId ?? pendingFuelVehicleId.value
  if (vehicleId) {
    const vehicle = vehicles.value.find((item) => item.id === vehicleId)
    return vehicle?.currentMileage ?? editingFuelLog.value?.odometer ?? 0
  }
  return selectedVehicle.value?.currentMileage ?? 0
})
const fuelPrefill = computed(() => pendingFuelBill.value
  ? {
      fuelDate: pendingFuelBill.value.transactedAt,
      totalAmount: pendingFuelBill.value.amount,
      remark: pendingFuelBill.value.remark,
    }
  : null)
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
  if (selecting.value) return
  selecting.value = true
  try {
    await store.selectVehicle(vehicleId)
    pickerOpen.value = false
    if (selectedVehicle.value?.id === vehicleId) continueAction()
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '切换载具失败')
  } finally {
    selecting.value = false
  }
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

function closeEditor(): void {
  editorOpen.value = false
  editingVehicle.value = false
  pendingAction.value = null
}

function startAction(action: VehicleAction): void {
  pickerOpen.value = false
  pendingAction.value = action
  if (!hasVehicles.value) openCreateVehicle()
  else if (selectedVehicle.value) continueAction()
}

function addVehicleForFuel(): void {
  expenseOpen.value = false
  pendingAction.value = 'fuel'
  openCreateVehicle()
}

function continueAction(): void {
  const action = pendingAction.value
  if (!action || !selectedVehicle.value) return
  pendingAction.value = null
  if (action === 'fuel') {
    openExpense()
  } else if (action === 'maintenance') {
    editingMaintLog.value = null
    maintOpen.value = true
  } else {
    importOpen.value = true
  }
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
      continueAction()
    }
    closeEditor()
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

function openExpense(expense: TransactionView | null = null): void {
  pickerOpen.value = false
  if (expense && isEnergyExpense(expense)) {
    void openEnergyExpense(expense)
    return
  }
  editingExpense.value = expense
  expenseOpen.value = true
}

async function openEnergyExpense(expense: TransactionView): Promise<void> {
  try {
    const result = await resolveEnergyBillBind(expense, expense.vehicleId)
    if (result.kind === 'merged') {
      editingFuelLog.value = result.log
      pendingFuelBill.value = null
      pendingFuelVehicleId.value = result.log.vehicleId
      return
    }
    if (result.kind === 'edit') {
      editingFuelLog.value = null
      pendingFuelBill.value = result.bill
      pendingFuelVehicleId.value = result.vehicleId
    }
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '打开加油记录失败')
  }
}

function closeFuelSheet(): void {
  editingFuelLog.value = null
  pendingFuelBill.value = null
  pendingFuelVehicleId.value = null
}

async function expenseSaved(timestamp: number, vehicleId: string | null): Promise<void> {
  expenseOpen.value = false
  store.setSubView('COST')
  if (periodMode.value !== 'ALL') {
    const date = new Date(timestamp)
    store.setYear(date.getFullYear())
    selectedMonth.value = date.getMonth()
  }
  if (!isGlobalScope.value && vehicleId !== selectedVehicleId.value) {
    await store.selectAllVehicles()
  }
}

async function bindSaved(
  timestamp: number,
  vehicleId: string | null,
  bills: TransactionView[],
): Promise<void> {
  bindOpen.value = false
  await expenseSaved(timestamp, vehicleId)
  const energyBills = bills.filter(isEnergyExpense)
  if (bills.length === 1 && energyBills.length === 1) {
    await openEnergyExpense(energyBills[0])
    return
  }
  for (const bill of energyBills) {
    try {
      await resolveEnergyBillBind(bill, bill.vehicleId ?? vehicleId)
    } catch (reason) {
      window.alert(reason instanceof Error ? reason.message : '打开加油记录失败')
    }
  }
}

async function handleSaveFuel(
  payload: Parameters<typeof store.createFuelLog>[0],
): Promise<void> {
  const log = editingFuelLog.value
  const bill = pendingFuelBill.value
  try {
    if (log) {
      await store.updateFuelLog(log.id, payload, log.vehicleId)
      await expenseSaved(payload.fuelDate, log.vehicleId)
    } else if (bill && pendingFuelVehicleId.value) {
      await store.createFuelLog({ ...payload, transactionId: bill.id }, pendingFuelVehicleId.value)
      await expenseSaved(payload.fuelDate, pendingFuelVehicleId.value)
    } else {
      return
    }
    closeFuelSheet()
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存补能失败')
  }
}

async function unbindBill(row: TransactionView): Promise<void> {
  const latest = ledger.transactions.find((item) => item.id === row.id) ?? row
  if (!latest.isVehicleExpense) return
  await ledger.updateTransaction(latest.id, vehicleBindDraft(latest, null, false))
}

async function releaseVehicleBill(row: TransactionView): Promise<void> {
  const fuel = (await store.listAllFuelLogs()).find((log) => log.transactionId === row.id)
  if (fuel) await store.deleteFuelLog(fuel.id)
  await unbindBill(row)
}

async function handleRemoveExpense(): Promise<void> {
  if (!editingExpense.value) return
  if (!window.confirm('从车主费用中移除这条记录？原始账单会保留。')) return
  try {
    await releaseVehicleBill(editingExpense.value)
    expenseOpen.value = false
    editingExpense.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '移除费用失败')
  }
}

async function handleDeleteFuel(): Promise<void> {
  const log = editingFuelLog.value
  const bill = pendingFuelBill.value
    ?? (log?.transactionId ? ledger.transactions.find((row) => row.id === log.transactionId) ?? null : null)
  if (bill) {
    if (!window.confirm('从车主费用中移除这条记录？原始账单会保留。')) return
    try {
      await releaseVehicleBill(bill)
      closeFuelSheet()
    } catch (reason) {
      window.alert(reason instanceof Error ? reason.message : '移除费用失败')
    }
    return
  }
  if (!log) return
  if (!window.confirm('确定删除这条补能记录吗？')) return
  try {
    await store.deleteFuelLog(log.id)
    closeFuelSheet()
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除补能失败')
  }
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
    store.setSubView('MAINT')
    maintOpen.value = false
    editingMaintLog.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存维保失败')
  }
}

async function handleDeleteMaint(log: MaintenanceLogEntity | null = editingMaintLog.value): Promise<void> {
  if (!log) return
  if (!window.confirm('确定删除这条维保记录吗？')) return
  try {
    await store.deleteMaintenanceLog(log.id)
    if (log.transactionId) {
      const row = ledger.transactions.find((item) => item.id === log.transactionId)
      if (row) await unbindBill(row)
    }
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
    >
      <template #actions>
        <div class="quick-actions" role="group" aria-label="车主记账">
          <button type="button" :disabled="loading || selecting" @click="openExpense()">
            {{ actionLabels.fuel }}<small>补能 / 费用</small>
          </button>
          <button type="button" :disabled="loading || selecting" @click="startAction('maintenance')">
            {{ actionLabels.maintenance }}<small>保养 / 维修</small>
          </button>
          <button type="button" :disabled="loading || selecting" @click="startAction('import')">
            {{ actionLabels.import }}<small>历史记录</small>
          </button>
        </div>
      </template>
    </VehicleHeaderCard>

    <BaseSheet
      :open="!!pendingAction && hasVehicles && !editorOpen"
      label="选择记账载具"
      @close="pendingAction = null"
    >
      <div v-if="pendingAction" class="action-picker">
        <strong>{{ actionLabels[pendingAction] }} · 请选择载具</strong>
        <button
          v-for="vehicle in vehicles"
          :key="vehicle.id"
          type="button"
          :disabled="selecting"
          @click="handleSelectVehicle(vehicle.id)"
        >
          <span>{{ vehicle.name }}<small>{{ vehicle.licensePlate || '未登记车牌' }}</small></span>
          <b>{{ actionLabels[pendingAction] }} ›</b>
        </button>
        <button type="button" class="cancel" @click="pendingAction = null">取消</button>
      </div>
    </BaseSheet>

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

    <template v-else-if="hasVehicles || subView === 'COST'">
      <VehicleCostPanel
        v-if="subView === 'COST'"
        :fuel-logs="periodFuelLogs"
        :fuel-unit-label="fuelUnitLabel"
        :is-global-scope="isGlobalScope"
        :period-mode="periodMode"
        :selected-month="selectedMonth"
        :selected-year="selectedYear"
        :summary="costSummary"
        :vehicle-fuel-units="vehicleFuelUnits"
        :vehicle-names="vehicleNames"
        :years="years"
        @select-expense="openExpense"
        @add-fuel="openExpense()"
        @bind-bills="bindOpen = true"
        @select-fuel="editingFuelLog = $event; pendingFuelBill = null; pendingFuelVehicleId = $event.vehicleId"
        @update:period-mode="store.setPeriodMode"
        @update:selected-month="selectedMonth = $event"
        @update:selected-year="store.setYear"
      />
      <VehicleMaintenancePanel
        v-else
        :is-global-scope="isGlobalScope"
        :logs="maintenanceLogs"
        :recent-label="recentMaintenanceLabel"
        :vehicle-names="vehicleNames"
        @add="startAction('maintenance')"
        @remove="handleDeleteMaint"
        @select="openEditMaint"
      />
    </template>

    <div v-else class="empty-state">
      <strong>还没有载具档案</strong>
      <p>请先添加载具，再记录补能、维保或批量导入。</p>
      <button type="button" @click="openCreateVehicle">添加载具</button>
    </div>

    <VehicleExpenseSheet
      v-if="expenseOpen"
      :expense="editingExpense"
      @add-vehicle="addVehicleForFuel"
      @close="expenseOpen = false"
      @remove="handleRemoveExpense"
      @saved="expenseSaved"
    />
    <VehicleBindSheet
      v-if="bindOpen"
      @close="bindOpen = false"
      @saved="(timestamp, vehicleId, bills) => { void bindSaved(timestamp, vehicleId, bills) }"
    />
    <VehicleEditorSheet
      :open="editorOpen"
      :vehicle="editorVehicle"
      @close="closeEditor"
      @remove="handleDeleteVehicle"
      @save="handleSaveVehicle"
    />
    <VehicleFuelSheet
      v-if="fuelSheetOpen"
      :default-odometer="fuelSheetOdometer"
      :fuel-log="editingFuelLog"
      :fuel-unit-label="fuelUnitLabel"
      :prefill="fuelPrefill"
      open
      @close="closeFuelSheet"
      @remove="handleDeleteFuel"
      @save="handleSaveFuel"
    />
    <VehicleMaintenanceSheet
      v-if="maintOpen"
      :default-mileage="maintSheetMileage"
      :maintenance-log="editingMaintLog"
      open
      @close="maintOpen = false; editingMaintLog = null"
      @remove="() => { void handleDeleteMaint() }"
      @save="handleSaveMaint"
    />
    <VehicleImportSheet
      v-if="importOpen && selectedVehicle"
      :vehicle="selectedVehicle"
      @close="importOpen = false"
    />
  </div>
</template>

<style scoped>
.vehicle-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding-bottom: 12px;
}

.quick-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.quick-actions button,
.action-picker button {
  padding: 12px 4px;
  border: 0;
  border-radius: 14px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.quick-actions button:first-child {
  background: var(--primary);
  color: var(--surface);
}

.quick-actions small,
.action-picker small {
  display: block;
  margin-top: 4px;
  font-size: 0.68rem;
  font-weight: 500;
}

.action-picker {
  display: grid;
  gap: 10px;
}

.action-picker button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding-inline: 14px;
  background: var(--surface);
  color: var(--text);
  text-align: left;
  overflow-wrap: anywhere;
}

.action-picker small {
  color: var(--muted-strong);
}

.action-picker b {
  flex-shrink: 0;
  color: var(--primary);
}

.action-picker .cancel {
  justify-content: center;
  color: var(--muted-strong);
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
