<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import { centsToYuan, yuanToCents } from '../../../shared/utils/money'
import type { FuelLogEntity } from '../models/vehicle'

const props = defineProps<{
  open: boolean
  fuelUnitLabel: string
  defaultOdometer: number
  fuelLog?: FuelLogEntity | null
}>()

const emit = defineEmits<{
  close: []
  save: [payload: {
    fuelDate: number
    odometer: number
    volume: number
    unitPrice: number
    totalAmount: number
    fuelGrade: string
    isFull: boolean
  }]
  remove: []
}>()

const form = reactive({
  date: '',
  odometer: 0,
  volume: 0,
  unitPriceYuan: 0,
  totalYuan: 0,
  fuelGrade: '95#',
  isFull: true,
})

const syncing = ref(false)
const isEditing = () => Boolean(props.fuelLog)

watch(
  () => [props.open, props.fuelLog] as const,
  ([open]) => {
    if (!open) return
    syncing.value = true
    if (props.fuelLog) {
      form.date = toDateTimeLocal(new Date(props.fuelLog.fuelDate))
      form.odometer = props.fuelLog.odometer
      form.volume = roundVolume(props.fuelLog.volume)
      form.unitPriceYuan = roundMoney(centsToYuan(props.fuelLog.unitPrice))
      form.totalYuan = roundMoney(centsToYuan(props.fuelLog.totalAmount))
      form.fuelGrade = props.fuelLog.fuelGrade
      form.isFull = props.fuelLog.isFull
    } else {
      const now = new Date()
      form.date = toDateTimeLocal(now)
      form.odometer = props.defaultOdometer
      form.unitPriceYuan = 8
      form.totalYuan = 320
      form.volume = roundVolume(form.totalYuan / form.unitPriceYuan)
      form.fuelGrade = props.fuelUnitLabel === 'kWh' ? '快充' : '95#'
      form.isFull = true
    }
    queueMicrotask(() => {
      syncing.value = false
    })
  },
)

function onUnitPriceInput(): void {
  recalculateFromPriceAndTotal()
}

function onTotalInput(): void {
  recalculateFromPriceAndTotal()
}

function onVolumeInput(): void {
  if (syncing.value) return
  if (form.unitPriceYuan > 0 && form.volume > 0) {
    form.totalYuan = roundMoney(form.volume * form.unitPriceYuan)
  }
}

function recalculateFromPriceAndTotal(): void {
  if (syncing.value) return
  if (form.unitPriceYuan > 0 && form.totalYuan > 0) {
    form.volume = roundVolume(form.totalYuan / form.unitPriceYuan)
  }
}

function submit(): void {
  const fuelDate = new Date(form.date).getTime()
  if (!Number.isFinite(fuelDate)) return
  if (form.odometer <= 0 || form.volume <= 0 || form.totalYuan <= 0 || form.unitPriceYuan <= 0) {
    return
  }
  emit('save', {
    fuelDate,
    odometer: form.odometer,
    volume: form.volume,
    unitPrice: yuanToCents(form.unitPriceYuan),
    totalAmount: yuanToCents(form.totalYuan),
    fuelGrade: form.fuelGrade,
    isFull: form.isFull,
  })
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function roundVolume(value: number): number {
  return Math.round(value * 100) / 100
}

function toDateTimeLocal(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}
</script>

<template>
  <BaseSheet :open="open" :label="isEditing() ? '编辑补能' : '记录补能'" @close="emit('close')">
    <header class="sheet-header">
      <h2>{{ isEditing() ? '编辑补能' : '记录补能' }}</h2>
      <button aria-label="关闭" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>
    <form class="form" @submit.prevent="submit">
      <label>时间<input v-model="form.date" type="datetime-local" /></label>
      <label>表显里程 (km)<input v-model.number="form.odometer" min="0" step="1" type="number" /></label>
      <label>
        单价 (元/{{ fuelUnitLabel }})
        <input
          v-model.number="form.unitPriceYuan"
          min="0"
          step="0.01"
          type="number"
          @input="onUnitPriceInput"
        />
      </label>
      <label>
        消费金额 (元)
        <input
          v-model.number="form.totalYuan"
          min="0"
          step="0.01"
          type="number"
          @input="onTotalInput"
        />
      </label>
      <label>
        加油量 ({{ fuelUnitLabel }})
        <input
          v-model.number="form.volume"
          min="0"
          step="0.01"
          type="number"
          @input="onVolumeInput"
        />
        <small>根据单价和消费金额自动计算，也可手动改加油量反推消费</small>
      </label>
      <label>标号 / 模式<input v-model="form.fuelGrade" maxlength="20" type="text" /></label>
      <label class="check"><input v-model="form.isFull" type="checkbox" /> 本次已加满 / 充满</label>
      <button class="primary" type="submit">{{ isEditing() ? '保存修改' : '保存补能记录' }}</button>
      <button v-if="isEditing()" class="danger" type="button" @click="emit('remove')">删除记录</button>
    </form>
  </BaseSheet>
</template>

<style scoped>
.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.sheet-header h2 {
  margin: 0;
  font-size: 1rem;
}

.sheet-header button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--surface-soft);
  cursor: pointer;
}

.form {
  display: grid;
  gap: 10px;
}

label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: 0.68rem;
}

label small {
  color: var(--muted);
  font-size: 0.58rem;
  line-height: 1.4;
}

input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-size: 0.78rem;
}

.check input {
  width: auto;
}

.primary,
.danger {
  margin-top: 6px;
  min-height: 44px;
  border: 0;
  border-radius: 14px;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
}

.primary {
  background: var(--primary);
  color: white;
}

.danger {
  background: rgba(231, 79, 89, 0.1);
  color: var(--danger);
}
</style>
