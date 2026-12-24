<script setup lang="ts">
import { computed, toRef, watch } from 'vue'
import { canSyncToVehicle } from '../../../vehicle/services/vehicle_expense'
import { useVehicleStore } from '../../../vehicle/stores/use_vehicle_store'
import type { AccountEntity } from '../../../accounts/models/account'
import type { CategoryEntity, CategoryFlowType } from '../../../categories/models/category'
import BaseSheet from '../../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../../shared/components/AppIcon.vue'
import type { TransactionDraft, TransactionView } from '../../models/transaction'
import { useTransactionForm } from '../../composables/use_transaction_form'
import TransactionAmountKeypad from './TransactionAmountKeypad.vue'
import TransactionCategoryPicker from './TransactionCategoryPicker.vue'
import TransactionFlowSwitch from './TransactionFlowSwitch.vue'
import TransactionFormFields from './TransactionFormFields.vue'

const props = defineProps<{
  open: boolean
  transaction?: TransactionView | null
  accounts: AccountEntity[]
  categories: CategoryEntity[]
  saving?: boolean
}>()

const emit = defineEmits<{ close: []; save: [draft: TransactionDraft] }>()

const {
  amountText,
  validationError,
  form,
  primaryCategories,
  subcategories,
  selectedPrimary,
  localDateTime,
  setFlow,
  selectPrimary,
  selectSubcategory,
  pressKey,
  buildDraft,
} = useTransactionForm({
  open: toRef(props, 'open'),
  transaction: toRef(props, 'transaction'),
  accounts: toRef(props, 'accounts'),
  categories: toRef(props, 'categories'),
})

const vehicleStore = useVehicleStore()
const selectedSubcategory = computed(() =>
  props.categories.find((category) => category.id === (form.subcategoryId || form.primaryCategoryId)),
)
const isTraffic = computed(() =>
  props.open && canSyncToVehicle(
    form.primaryCategoryId,
    form.subcategoryId || form.primaryCategoryId,
    selectedSubcategory.value?.name ?? '',
  ),
)
watch(isTraffic, (active) => {
  if (active) void vehicleStore.initialize()
  else form.syncToVehicle = false
}, { immediate: true })

const flowModel = computed<CategoryFlowType>({
  get: () => form.flowType,
  set: setFlow,
})

const categoryLabel = computed(() => {
  if (!selectedPrimary.value) return ''
  const sub = subcategories.value.find((item) => item.id === form.subcategoryId)
  return sub
    ? `${selectedPrimary.value.name} · ${sub.name}`
    : selectedPrimary.value.name
})

const headerDateLabel = computed(() => {
  const date = new Date(localDateTime.value)
  if (Number.isNaN(date.getTime())) return localDateTime.value
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${date.getFullYear()}/${month}/${day} ${hour}:${minute}`
})

function submit(): void {
  if (isTraffic.value && form.syncToVehicle && vehicleStore.vehicles.length === 1 && !form.vehicleId) {
    form.vehicleId = vehicleStore.vehicles[0].id
  }
  const draft = buildDraft()
  if (draft) emit('save', draft)
}
</script>

<template>
  <BaseSheet :open="open" label="记一笔" content-class="editor-sheet" @close="emit('close')">
    <header class="sheet-header">
      <TransactionFlowSwitch v-model="flowModel" />
      <div class="header-right">
        <span class="date-label">{{ headerDateLabel }}</span>
        <button class="close-button" aria-label="关闭" type="button" @click="emit('close')">
          <AppIcon name="close" />
        </button>
      </div>
    </header>

    <TransactionCategoryPicker
      :primary-categories="primaryCategories"
      :selected-primary-id="form.primaryCategoryId"
      :selected-subcategory-id="form.subcategoryId"
      :subcategories="subcategories"
      @select-primary="selectPrimary"
      @select-subcategory="selectSubcategory"
    />

    <div v-if="isTraffic" class="vehicle-bind">
      <label class="vehicle-link">
        <span>同步到车主模式</span>
        <input v-model="form.syncToVehicle" type="checkbox" aria-label="同步到车主模式" />
      </label>
      <label v-if="form.syncToVehicle" class="vehicle-link">
        关联载具
        <select v-if="vehicleStore.vehicles.length > 1" v-model="form.vehicleId" aria-label="关联载具">
          <option :value="null">全部载具 · 未指定</option>
          <option v-for="vehicle in vehicleStore.vehicles" :key="vehicle.id" :value="vehicle.id">
            {{ vehicle.name }} {{ vehicle.licensePlate }}
          </option>
        </select>
        <span v-else>{{ vehicleStore.vehicles[0]?.name ?? '未关联载具' }}</span>
      </label>
    </div>

    <TransactionFormFields
      v-model:account-id="form.accountId"
      v-model:date-time="localDateTime"
      v-model:merchant="form.merchant"
      v-model:remark="form.remark"
      :accounts="accounts"
      :amount-text="amountText"
      :category-label="categoryLabel"
    />

    <p v-if="validationError" class="form-error">{{ validationError }}</p>

    <TransactionAmountKeypad
      :saving="Boolean(saving)"
      @press="pressKey"
      @save="submit"
    />
  </BaseSheet>
</template>

<style scoped>
.vehicle-bind {
  display: grid;
  gap: 8px;
  padding: 4px 0 2px;
  background: var(--surface);
}

.vehicle-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  color: var(--muted-strong);
  font-size: 0.72rem;
}

.vehicle-link :is(span, select) {
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--primary);
  background: var(--surface);
  border: 0;
}

.vehicle-link input {
  width: 18px;
  height: 18px;
  accent-color: var(--primary);
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.date-label {
  color: var(--muted);
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
}

.close-button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 50%;
  background: var(--surface-soft);
  color: var(--muted-strong);
  cursor: pointer;
}

.form-error {
  margin: 8px 0 0;
  color: var(--danger);
  font-size: 0.72rem;
  font-weight: 650;
}
</style>

<style>
.base-sheet.editor-sheet {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: min(92vh, 760px);
  padding-top: 14px;
  overflow-y: auto;
  background: var(--surface);
}

.base-sheet.editor-sheet > * {
  flex-shrink: 0;
}
</style>
