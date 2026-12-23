<script setup lang="ts">
import { reactive, watch } from 'vue'
import { centsToYuan, yuanToCents } from '../../../shared/utils/money'
import type { MaintenanceLogDraft, MaintenanceLogEntity } from '../models/vehicle'
import VehicleLogSheet from './VehicleLogSheet.vue'

const props = defineProps<{
  open: boolean
  defaultMileage: number
  maintenanceLog?: MaintenanceLogEntity | null
}>()

const emit = defineEmits<{
  close: []
  save: [payload: Omit<MaintenanceLogDraft, 'vehicleId'>]
  remove: []
}>()

const form = reactive({
  serviceDate: '',
  mileage: '' as number | '',
  serviceShop: '',
  costYuan: '' as number | '',
  nextServiceMileage: '' as number | '',
})

watch(
  () => [props.open, props.maintenanceLog] as const,
  ([open, log]) => {
    if (!open) return
    const now = new Date()
    form.serviceDate = log?.serviceDate ?? [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-')
    form.mileage = (log?.mileage ?? props.defaultMileage) || ''
    form.serviceShop = log?.serviceShop ?? ''
    form.costYuan = log ? centsToYuan(log.cost) : 0
    form.nextServiceMileage = log?.nextServiceMileage ?? ''
  },
  { immediate: true },
)

function submit(itemsSummary: string, remark: string): void {
  if (!form.serviceDate || !form.serviceShop.trim() || !itemsSummary || !form.mileage || form.costYuan === '') {
    return
  }
  emit('save', {
    serviceDate: form.serviceDate,
    mileage: form.mileage,
    serviceShop: form.serviceShop.trim(),
    itemsSummary,
    remark,
    cost: yuanToCents(form.costYuan),
    nextServiceMileage: form.nextServiceMileage || null,
  })
}
</script>

<template>
  <VehicleLogSheet
    :date="form.serviceDate"
    :mileage="form.mileage"
    :amount="form.costYuan"
    kind="维保"
    :open="open"
    :editing="!!maintenanceLog"
    :removable="!!maintenanceLog"
    :choices="['保养', '维修', '换胎']"
    :detail="maintenanceLog?.itemsSummary ?? ''"
    :remark="maintenanceLog?.remark"
    @update:date="form.serviceDate = $event"
    @update:mileage="form.mileage = $event"
    @update:amount="form.costYuan = $event"
    @close="emit('close')"
    @submit="submit"
    @remove="emit('remove')"
  >
    <label class="row">
      <span>服务门店<em>*</em></span>
      <input
        v-model="form.serviceShop"
        maxlength="80"
        pattern=".*\S.*"
        placeholder="填写服务门店"
        required
        type="text"
      />
    </label>
    <template #extra>
      <label class="row">
        <span>下次建议里程</span>
        <input
          v-model.number="form.nextServiceMileage"
          inputmode="decimal"
          :min="Math.floor(Number(form.mileage)) + 1"
          placeholder="选填，须大于当前里程"
          step="any"
          type="number"
        />
        <small>公里</small>
      </label>
    </template>
  </VehicleLogSheet>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 8px;
}

span,
small {
  flex-shrink: 0;
}

small {
  color: var(--muted-strong);
  font-size: 0.74rem;
}

em {
  color: var(--danger);
}
</style>
