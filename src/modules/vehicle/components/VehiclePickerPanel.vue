<script setup lang="ts">
import { ALL_VEHICLES_ID } from '../constants/default_vehicles'
import AppIcon from '../../../shared/components/AppIcon.vue'
import type { VehicleEntity } from '../models/vehicle'

defineProps<{
  open: boolean
  vehicles: VehicleEntity[]
  selectedVehicleId: string
}>()

const emit = defineEmits<{
  select: [vehicleId: string]
  edit: [vehicle: VehicleEntity]
  selectAll: []
  add: []
  remove: []
}>()
</script>

<template>
  <section v-if="open" class="picker-panel">
    <span class="eyebrow">选择查看范围</span>
    <button
      type="button"
      :class="{ active: selectedVehicleId === ALL_VEHICLES_ID }"
      @click="emit('selectAll')"
    >
      <strong>全部载具</strong>
      <small>跨车汇总费用与维保</small>
    </button>
    <div
      v-for="vehicle in vehicles"
      :key="vehicle.id"
      class="vehicle-row"
      :class="{ active: vehicle.id === selectedVehicleId }"
    >
      <button
        type="button"
        @click="vehicle.id === selectedVehicleId ? emit('edit', vehicle) : emit('select', vehicle.id)"
      >
        <strong>{{ vehicle.name }}</strong>
        <small>{{ vehicle.licensePlate || '未登记车牌' }} · {{ vehicle.id === selectedVehicleId ? '当前载具，点击编辑' : '点击切换' }}</small>
      </button>
      <button class="edit" type="button" :aria-label="`编辑${vehicle.name}`" @click="emit('edit', vehicle)">
        <AppIcon name="pencil" :size="17" />
      </button>
    </div>
    <footer>
      <button type="button" @click="emit('add')">+ 添加新载具</button>
      <button
        class="danger"
        type="button"
        :disabled="selectedVehicleId === ALL_VEHICLES_ID"
        @click="emit('remove')"
      >
        删除当前车辆
      </button>
    </footer>
  </section>
</template>

<style scoped>
.picker-panel {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.eyebrow {
  padding: 0 6px 4px;
  color: var(--muted);
  font-size: 0.58rem;
  font-weight: 700;
}

button {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.vehicle-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 44px;
  border-radius: 12px;
  overflow-wrap: anywhere;
}

.edit {
  place-items: center;
  color: var(--primary);
}

.active {
  background: var(--primary-soft);
}

button strong {
  font-size: 0.78rem;
}

button small {
  color: var(--muted);
  font-size: 0.62rem;
}

footer {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

footer button {
  width: auto;
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 700;
}

footer button.danger {
  color: var(--danger);
}

footer button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
</style>
