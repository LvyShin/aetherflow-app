<script setup lang="ts">
import type { VehicleEntity, VehicleSubView } from '../models/vehicle'
import { VEHICLE_TYPE_LABELS } from '../constants/default_vehicles'

defineProps<{
  vehicle: VehicleEntity | null
  isGlobalScope: boolean
  vehicleCount: number
  subView: VehicleSubView
  pickerOpen: boolean
}>()

const emit = defineEmits<{
  togglePicker: []
  'update:subView': [view: VehicleSubView]
  add: []
}>()
</script>

<template>
  <section class="header-card">
    <div class="identity">
      <div class="avatar">{{ isGlobalScope ? '📊' : '🚘' }}</div>
      <div>
        <div class="name-row">
          <button
            class="name-btn"
            type="button"
            :aria-expanded="pickerOpen"
            @click="emit('togglePicker')"
          >
            <strong>{{ isGlobalScope ? '全部载具' : (vehicle?.name ?? '暂无载具') }}</strong>
          </button>
          <button type="button" aria-label="切换载具" :aria-expanded="pickerOpen" @click="emit('togglePicker')">
            {{ pickerOpen ? '▴' : '▾' }}
          </button>
          <button class="add-btn" type="button" aria-label="添加载具" @click="emit('add')">＋</button>
        </div>
        <small v-if="isGlobalScope">
          合计 {{ vehicleCount }} 台载具 · 全局费用与维保统计
        </small>
        <small v-else-if="vehicle">
          {{ vehicle.licensePlate || '未登记车牌' }}
          <template v-if="vehicle.vinLastFour"> · VIN后四位: {{ vehicle.vinLastFour }}</template>
          · {{ VEHICLE_TYPE_LABELS[vehicle.vehicleType] }}
        </small>
      </div>
    </div>
    <slot name="actions" />
    <div class="sub-tabs">
      <button
        type="button"
        :class="{ active: subView === 'COST' }"
        @click="emit('update:subView', 'COST')"
      >
        费用统计
      </button>
      <button
        type="button"
        :class="{ active: subView === 'MAINT' }"
        @click="emit('update:subView', 'MAINT')"
      >
        维保记录
      </button>
    </div>
  </section>
</template>

<style scoped>
.header-card {
  display: grid;
  gap: 14px;
  padding: 16px;
  margin: 4px 0 4px 0;
  border: 1px solid var(--line);
  border-radius: 24px;
  background: var(--surface);
}

.identity {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  overflow-wrap: anywhere;
}

.avatar {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--primary-soft);
  font-size: 1.3rem;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.name-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.name-row strong {
  font-size: 0.98rem;
}

.name-row > button,
.add-btn {
  border: 0;
  background: transparent;
  color: var(--muted-strong);
  cursor: pointer;
}

.add-btn {
  color: var(--primary);
  font-size: 1rem;
}

small {
  display: block;
  margin-top: 4px;
  color: var(--muted);
  font-size: 0.64rem;
}

.sub-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: 16px;
  background: var(--surface-soft);
}

.sub-tabs button {
  min-height: 34px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--muted);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.sub-tabs button.active {
  background: var(--surface);
  color: var(--primary);
  box-shadow: var(--shadow);
}
</style>
