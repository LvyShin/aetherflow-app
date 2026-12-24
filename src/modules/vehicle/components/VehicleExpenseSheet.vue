<script setup lang="ts">
import { computed, ref } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { TransactionView } from '../../transactions/models/transaction'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { buildExpenseDraft, expenseDay, expenseOptions, isPublicTransitExpense } from '../services/vehicle_expense'
import { useVehicleStore } from '../stores/use_vehicle_store'
import VehicleEntryKind from './VehicleEntryKind.vue'
import VehicleFuelSheet from './VehicleFuelSheet.vue'
import type { FuelLogDraft } from '../models/vehicle'

const props = defineProps<{ expense: TransactionView | null }>()
const emit = defineEmits<{
  close: []
  addVehicle: []
  saved: [timestamp: number, vehicleId: string | null]
  remove: []
}>()
const ledger = useTransactionStore()
const store = useVehicleStore()
const original = props.expense
const options = computed(() => {
  const items = expenseOptions(ledger.categories)
  if (original && !isPublicTransitExpense(original) && !items.some(item => item.id === original.categoryId)) {
    items.unshift({ id: original.categoryId, label: original.subcategoryName || original.primaryCategoryName })
  }
  return items
})
const vehicleId = ref(original?.vehicleId ?? store.selectedVehicle?.id ??
  (store.vehicles.length === 1 ? store.vehicles[0].id : null))
const vehicle = computed(() => store.vehicles.find(item => item.id === vehicleId.value))
// 空分类表示带里程和用量的补能记录。编辑账单时只允许更换账单分类。
const categoryId = ref(original?.categoryId ?? '')
const label = computed(() => options.value.find(item => item.id === categoryId.value)?.label ?? '补能')
const day = ref(expenseDay(original?.transactedAt ?? Date.now()))
const amount = ref(original ? formatCentsPlain(original.amount) : '')
const accountId = ref(original?.accountId ?? ledger.accounts[0]?.id ?? '')
const remark = ref(original?.remark ?? '')
const busy = ref(false)
const error = ref('')

async function saveFuel(payload: Omit<FuelLogDraft, 'vehicleId'>): Promise<void> {
  if (busy.value || !vehicle.value) return
  busy.value = true
  try {
    await store.createFuelLog(payload, vehicle.value.id)
    emit('saved', payload.fuelDate, vehicleId.value)
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存补能失败')
  } finally {
    busy.value = false
  }
}

async function save(): Promise<void> {
  if (busy.value || !categoryId.value) return
  busy.value = true
  error.value = ''
  try {
    const draft = buildExpenseDraft({
      vehicleId: vehicleId.value, categoryId: categoryId.value, accountId: accountId.value,
      label: label.value, amount: amount.value.trim(), day: day.value, remark: remark.value,
    }, original)
    if (original) {
      if (ledger.transactions.find(row => row.id === original.id)?.version !== original.version) {
        throw new Error('账单已变更，请重新打开')
      }
      await ledger.updateTransaction(original.id, draft)
    } else {
      await ledger.createTransaction(draft)
    }
    emit('saved', draft.transactedAt, vehicleId.value)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '保存费用失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <VehicleFuelSheet
    v-if="!original && vehicle"
    :key="vehicle.id"
    :open="!categoryId"
    :default-odometer="vehicle.currentMileage"
    :fuel-unit-label="vehicle.fuelUnit"
    @close="!busy && emit('close')"
    @save="saveFuel"
  >
    <template #category>
      <VehicleEntryKind v-model="categoryId" :options="options" label="补能" />
    </template>
  </VehicleFuelSheet>
  <BaseSheet v-if="categoryId || !vehicle" open :label="original ? '编辑费用' : '记一笔'" @close="!busy && emit('close')">
    <form @submit.prevent="save">
      <header>
        <strong>{{ original ? '编辑费用' : '记一笔' }}</strong>
        <button type="button" :disabled="busy" @click="emit('close')">取消</button>
      </header>
      <div class="row">
        <VehicleEntryKind v-model="categoryId" :options="options" :label="label" :editing="!!original" />
        <input v-if="categoryId" v-model="day" type="date" required aria-label="费用日期" />
        <small v-else>点左侧切换费用分类</small>
      </div>
      <div v-if="!categoryId" class="vehicle-picker">
        <strong>{{ store.vehicles.length ? '请选择补能载具' : '记录补能前请先添加载具' }}</strong>
        <button v-for="car in store.vehicles" :key="car.id" type="button" @click="vehicleId = car.id">
          {{ car.name }} {{ car.licensePlate }} · {{ car.fuelUnit === 'kWh' ? '充电' : '加油' }} ›
        </button>
        <button v-if="!store.vehicles.length" type="button" @click="emit('addVehicle')">＋ 添加载具</button>
      </div>
      <template v-else>
        <label class="money">¥
          <input v-model="amount" inputmode="decimal" placeholder="请输入金额" aria-label="费用金额" required />
        </label>
        <div class="row">
          <label>关联载具
            <select v-model="vehicleId" :disabled="!store.vehicles.length">
              <option v-if="store.vehicles.length !== 1" :value="null">未指定载具</option>
              <option v-for="car in store.vehicles" :key="car.id" :value="car.id">{{ car.name }} {{ car.licensePlate }}</option>
            </select>
          </label>
          <label>支付账户
            <select v-model="accountId" required>
              <option v-for="account in ledger.accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
            </select>
          </label>
        </div>
        <label class="note">
          <textarea v-model="remark" rows="3" maxlength="200" placeholder="备注" aria-label="费用备注" />
          <small>{{ remark.length }}/200</small>
        </label>
        <small>与账单共用同一笔支出。已记补能或维保的费用无需再次录入。</small>
        <small v-if="error" role="alert">{{ error }}</small>
        <button type="submit" :disabled="busy">{{ busy ? '保存中…' : '保存费用' }}</button>
        <button v-if="original" class="danger" type="button" :disabled="busy" @click="emit('remove')">
          从车主费用移除
        </button>
      </template>
    </form>
  </BaseSheet>
</template>

<style scoped>
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
header, .row, .money { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
button, input, select, textarea {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  min-width: 0;
}
button { color: var(--primary); cursor: pointer; }
.row { font-size: .84rem; }
.row label:not(.kind) { flex: 1; min-width: 0; color: var(--muted-strong); font-size: .74rem; }
label:not(.kind) select, .money, .note {
  display: flex;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
}
label:not(.kind) select { width: 100%; margin-top: 6px; }
button[type='submit'] {
  background: var(--primary);
  color: white;
  padding: 12px 16px;
  border-radius: 14px;
  font-weight: 700;
}
.danger {
  padding: 12px 16px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
  font-weight: 700;
}
.vehicle-picker { display: grid; gap: 10px; font-size: .86rem; }
.vehicle-picker button { padding: 14px; border-radius: 14px; background: var(--surface); text-align: left; }
.money { font-size: 1.5rem; font-weight: 700; padding: 18px 14px; }
.money input, textarea { width: 100%; }
.money input::placeholder { font-size: 1rem; font-weight: 400; }
.note { flex-direction: column; gap: 4px; }
.note small { align-self: flex-end; }
textarea { resize: vertical; font-size: .9rem; }
small { color: var(--muted-strong); font-size: .74rem; line-height: 1.5; }
[role='alert'] { color: var(--danger); }
</style>
