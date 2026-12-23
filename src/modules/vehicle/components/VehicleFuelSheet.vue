<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { centsToYuan, yuanToCents } from '../../../shared/utils/money'
import type { FuelLogDraft, FuelLogEntity } from '../models/vehicle'
import VehicleLogSheet from './VehicleLogSheet.vue'

const props = defineProps<{
  open: boolean
  fuelUnitLabel: string
  defaultOdometer: number
  fuelLog?: FuelLogEntity | null
  prefill?: { fuelDate: number; totalAmount: number; remark?: string } | null
}>()

const emit = defineEmits<{
  close: []
  save: [payload: Omit<FuelLogDraft, 'vehicleId'>]
  remove: []
}>()

const charging = computed(() => props.fuelUnitLabel === 'kWh')
const unit = computed(() => charging.value ? '度' : '升')
const form = reactive({
  date: '',
  odometer: '' as number | '',
  volume: '' as number | '',
  unitPriceYuan: '' as number | '',
  totalYuan: '' as number | '',
  isFull: true,
})
let calculateTotal = false

// 在同一次「记一笔」里切换费用分类只隐藏表单，保留已填写的补能草稿。
watch(
  () => [props.fuelLog, props.prefill] as const,
  ([log, prefill]) => {
    calculateTotal = false
    form.date = toDateTimeLocal(new Date(log?.fuelDate ?? prefill?.fuelDate ?? Date.now()))
    form.odometer = (log?.odometer ?? props.defaultOdometer) || ''
    form.volume = log?.volume ?? ''
    form.unitPriceYuan = log ? centsToYuan(log.unitPrice) : ''
    form.totalYuan = log ? centsToYuan(log.totalAmount) : prefill ? centsToYuan(prefill.totalAmount) : ''
    form.isFull = log?.isFull ?? true
  },
  { immediate: true },
)

function setAmount(value: number | ''): void {
  form.totalYuan = value
  recalculate('amount')
}

// 以最后手填的金额或数量为准，调整单价时只更新另一项，避免舍入误差反写。
function recalculate(source: 'amount' | 'volume' | 'price'): void {
  if (source !== 'price') calculateTotal = source === 'volume'
  const { volume, unitPriceYuan, totalYuan } = form
  if (!unitPriceYuan || unitPriceYuan <= 0) return
  if (calculateTotal && volume && volume > 0) {
    form.totalYuan = centsToYuan(yuanToCents(volume * unitPriceYuan))
  } else if (!calculateTotal && totalYuan && totalYuan > 0) {
    form.volume = Math.round(totalYuan / unitPriceYuan * 100) / 100
  }
}

function submit(fuelGrade: string, remark: string): void {
  const sourceDate = props.fuelLog?.fuelDate ?? props.prefill?.fuelDate
  const fuelDate = sourceDate && form.date === toDateTimeLocal(new Date(sourceDate))
    ? sourceDate
    : new Date(form.date).getTime()
  if (!Number.isFinite(fuelDate) || !form.odometer || !form.volume || !form.totalYuan || !form.unitPriceYuan) {
    return
  }
  emit('save', {
    fuelDate,
    odometer: form.odometer,
    volume: form.volume,
    unitPrice: yuanToCents(form.unitPriceYuan),
    totalAmount: yuanToCents(form.totalYuan),
    fuelGrade,
    remark,
    isFull: form.isFull,
  })
}

function toDateTimeLocal(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}
</script>

<template>
  <VehicleLogSheet
    :date="form.date"
    :mileage="form.odometer"
    :amount="form.totalYuan"
    :open="open"
    :editing="!!fuelLog || !!prefill"
    :removable="!!fuelLog || !!prefill"
    :kind="charging ? '充电' : '加油'"
    :choices="charging ? ['快充', '慢充', '家充'] : ['92#', '95#', '98#']"
    :detail="fuelLog?.fuelGrade ?? (charging ? '快充' : '95#')"
    :remark="fuelLog?.remark ?? prefill?.remark"
    @update:date="form.date = $event"
    @update:mileage="form.odometer = $event"
    @update:amount="setAmount"
    @close="emit('close')"
    @submit="submit"
    @remove="emit('remove')"
  >
    <template v-if="$slots.category" #category>
      <slot name="category" />
    </template>
    <div class="calculation">
      <label>
        {{ charging ? '充电量' : '加油量' }}（{{ unit }}）
        <input
          v-model.number="form.volume"
          inputmode="decimal"
          min="0.001"
          placeholder="0.00"
          required
          step="any"
          type="number"
          @input="recalculate('volume')"
        />
      </label>
      <span>×</span>
      <label>
        单价（元/{{ unit }}）
        <input
          v-model.number="form.unitPriceYuan"
          inputmode="decimal"
          min="0.01"
          placeholder="0.00"
          required
          step="0.01"
          type="number"
          @input="recalculate('price')"
        />
      </label>
      <span>＝ 金额</span>
    </div>
    <template #extra>
      <label class="check">
        <input v-model="form.isFull" type="checkbox" />
        本次已{{ charging ? '充满' : '加满' }}
      </label>
    </template>
  </VehicleLogSheet>
</template>

<style scoped>
.calculation {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto;
  gap: 6px;
  align-items: end;
  color: var(--muted-strong);
  font-size: 0.76rem;
}

.calculation label {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.calculation span {
  line-height: 44px;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
}

.check input {
  width: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--primary);
}
</style>
