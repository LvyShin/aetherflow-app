<script setup lang="ts">
import { reactive, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import type { VehicleDraft, VehicleEntity, VehicleType } from '../models/vehicle'

const props = defineProps<{
  open: boolean
  vehicle?: VehicleEntity | null
}>()

const emit = defineEmits<{
  close: []
  save: [draft: VehicleDraft]
  remove: []
}>()

const form = reactive({
  name: '',
  vehicleType: 'ICE' as VehicleType,
  licensePlate: '',
  vinLastFour: '',
  initialMileage: 0,
  currentMileage: 0,
  fuelUnit: 'L' as 'L' | 'kWh',
})

const isEditing = () => Boolean(props.vehicle)

watch(
  () => [props.open, props.vehicle] as const,
  ([open]) => {
    if (!open) return
    if (props.vehicle) {
      form.name = props.vehicle.name
      form.vehicleType = props.vehicle.vehicleType
      form.licensePlate = props.vehicle.licensePlate
      form.vinLastFour = props.vehicle.vinLastFour
      form.initialMileage = props.vehicle.initialMileage
      form.currentMileage = props.vehicle.currentMileage
      form.fuelUnit = props.vehicle.fuelUnit
      return
    }
    reset()
  },
)

watch(
  () => form.vehicleType,
  (type) => {
    if (props.vehicle) return
    form.fuelUnit = type === 'EV' || type === 'EBIKE' ? 'kWh' : 'L'
  },
)

function reset(): void {
  form.name = ''
  form.vehicleType = 'ICE'
  form.licensePlate = ''
  form.vinLastFour = ''
  form.initialMileage = 0
  form.currentMileage = 0
  form.fuelUnit = 'L'
}

function submit(): void {
  if (!form.name.trim()) return
  emit('save', {
    name: form.name,
    vehicleType: form.vehicleType,
    licensePlate: form.licensePlate,
    vinLastFour: form.vinLastFour,
    initialMileage: form.initialMileage,
    currentMileage: form.currentMileage || form.initialMileage,
    fuelUnit: form.fuelUnit,
  })
  if (!props.vehicle) reset()
}
</script>

<template>
  <BaseSheet :open="open" :label="isEditing() ? '编辑载具' : '添加载具'" @close="emit('close')">
    <header class="sheet-header">
      <h2>{{ isEditing() ? '编辑载具' : '添加载具' }}</h2>
      <button aria-label="关闭" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>
    <form class="form" @submit.prevent="submit">
      <label>名称<input v-model="form.name" maxlength="40" placeholder="如：昂科威 532T" type="text" /></label>
      <label>
        类型
        <select v-model="form.vehicleType">
          <option value="ICE">燃油车</option>
          <option value="EV">纯电车</option>
          <option value="PHEV">插混车</option>
          <option value="MOTO">燃油摩托</option>
          <option value="EBIKE">两轮电动</option>
        </select>
      </label>
      <label>车牌<input v-model="form.licensePlate" maxlength="16" type="text" /></label>
      <label>VIN 后四位<input v-model="form.vinLastFour" maxlength="4" type="text" /></label>
      <label>初始里程<input v-model.number="form.initialMileage" min="0" step="1" type="number" /></label>
      <label>当前里程<input v-model.number="form.currentMileage" min="0" step="1" type="number" /></label>
      <button class="primary" type="submit">{{ isEditing() ? '保存修改' : '保存载具' }}</button>
      <button
        v-if="isEditing()"
        class="danger"
        type="button"
        @click="emit('remove')"
      >
        删除载具
      </button>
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

input,
select {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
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
