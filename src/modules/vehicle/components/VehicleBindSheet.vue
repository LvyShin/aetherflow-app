<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { TransactionView } from '../../transactions/models/transaction'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { expenseDay, expenseLabel, isVehicleSyncableExpense, vehicleBindDraft } from '../services/vehicle_expense'
import { isEnergyExpense } from '../services/vehicle_fuel_bind'
import { useVehicleStore } from '../stores/use_vehicle_store'

const emit = defineEmits<{
  close: []
  saved: [timestamp: number, vehicleId: string | null, bills: TransactionView[]]
}>()
const ledger = useTransactionStore()
const store = useVehicleStore()
const keyword = ref('')
const selectedIds = ref<string[]>([])
const vehicleId = ref(store.selectedVehicle?.id ?? (store.vehicles.length === 1 ? store.vehicles[0].id : null))
const saving = ref(false)
const error = ref('')

const pageSize = 20
const visibleCount = ref(pageSize)
const candidates = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  return ledger.transactions.filter((row) => {
    if (!isVehicleSyncableExpense(row) || row.isVehicleExpense) return false
    if (!text) return true
    return `${row.merchant} ${row.remark} ${row.subcategoryName} ${expenseDay(row.transactedAt)} ${formatCentsPlain(row.amount)}`
      .toLowerCase()
      .includes(text)
  })
})
const visibleCandidates = computed(() => candidates.value.slice(0, visibleCount.value))
watch(keyword, () => { visibleCount.value = pageSize })

async function submit(): Promise<void> {
  if (saving.value) return
  const rows = candidates.value.filter((item) => selectedIds.value.includes(item.id))
  if (!rows.length) {
    error.value = '请先选择交通账单'
    return
  }
  if (rows.some(isEnergyExpense) && !vehicleId.value && store.vehicles.length !== 1) {
    error.value = '燃油费或充电费需要先指定载具'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const bound: TransactionView[] = []
    for (const row of rows) {
      if (ledger.transactions.find((item) => item.id === row.id)?.version !== row.version) {
        throw new Error('账单已变更，请重新打开')
      }
      await ledger.updateTransaction(row.id, vehicleBindDraft(row, vehicleId.value, true))
      bound.push(ledger.transactions.find((item) => item.id === row.id) ?? {
        ...row, isVehicleExpense: true, vehicleId: vehicleId.value,
      })
    }
    const latest = Math.max(...bound.map((row) => row.transactedAt))
    emit('saved', latest, vehicleId.value, bound)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '绑定失败，请重试'
  } finally {
    saving.value = false
  }
}

function candidateLabel(row: TransactionView): string {
  return `${expenseLabel(row.subcategoryName)} · ${row.merchant}`
}
</script>

<template>
  <BaseSheet :open="true" label="关联交通账单" @close="!saving && emit('close')">
    <form class="bind" @submit.prevent="submit">
      <header>
        <button type="button" :disabled="saving" @click="emit('close')">取消</button>
        <strong>关联交通账单</strong>
        <button class="submit" :disabled="saving">{{ saving ? '绑定中…' : `绑定${selectedIds.length ? ` ${selectedIds.length}` : ''}` }}</button>
      </header>
      <p>只显示尚未同步到车主模式的交通支出，公共交通不在此列。可多选，绑定后计入费用记录，不会再记一笔。</p>
      <label>关联载具
        <select v-model="vehicleId">
          <option v-if="store.vehicles.length !== 1" :value="null">未指定载具</option>
          <option v-for="car in store.vehicles" :key="car.id" :value="car.id">
            {{ car.name }} {{ car.licensePlate }}
          </option>
        </select>
      </label>
      <input v-model="keyword" type="search" placeholder="搜索商户、分类、日期或金额" aria-label="搜索交通账单" />
      <div class="candidates">
        <label v-for="row in visibleCandidates" :key="row.id">
          <input v-model="selectedIds" type="checkbox" :value="row.id" />
          <span>{{ candidateLabel(row) }}<small>{{ expenseDay(row.transactedAt) }} · {{ row.accountName }}</small></span>
          <b>¥{{ formatCentsPlain(row.amount) }}</b>
        </label>
        <button
          v-if="candidates.length > visibleCount"
          class="more"
          type="button"
          @click="visibleCount += pageSize"
        >
          显示更多
        </button>
        <p v-if="!candidates.length">暂无待绑定的交通账单</p>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
  </BaseSheet>
</template>

<style scoped>
.bind, label { display: grid; min-width: 0; gap: 12px; }
.bind { grid-template-columns: minmax(0, 1fr); }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
button { border: 0; padding: 8px; cursor: pointer; background: none; color: var(--primary); font-weight: 700; }
button.submit { background: var(--primary); color: var(--surface); border-radius: 18px; padding-inline: 16px; }
p, small { color: var(--muted-strong); font-size: 0.72rem; line-height: 1.5; }
select, input[type='search'] {
  width: 100%;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  color: var(--text);
}
.candidates { display: grid; gap: 8px; max-height: 42vh; overflow: auto; }
.more { justify-self: center; }
.candidates label {
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
}
.candidates span { display: grid; gap: 4px; }
[role='alert'] { color: var(--danger); }
</style>
