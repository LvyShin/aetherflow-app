<script setup lang="ts">
import { reactive, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import { centsToYuan, yuanToCents } from '../../../shared/utils/money'
import type { MaintenanceLogEntity } from '../models/vehicle'

const props = defineProps<{
  open: boolean
  defaultMileage: number
  maintenanceLog?: MaintenanceLogEntity | null
}>()

const emit = defineEmits<{
  close: []
  save: [payload: {
    serviceDate: string
    mileage: number
    serviceShop: string
    itemsSummary: string
    cost: number
    nextServiceMileage: number | null
  }]
  remove: []
}>()

const form = reactive({
  serviceDate: '',
  mileage: 0,
  serviceShop: '',
  itemsSummary: '',
  costYuan: 0,
  nextServiceMileage: 0,
})

const isEditing = () => Boolean(props.maintenanceLog)

watch(
  () => [props.open, props.maintenanceLog] as const,
  ([open]) => {
    if (!open) return
    if (props.maintenanceLog) {
      form.serviceDate = props.maintenanceLog.serviceDate
      form.mileage = props.maintenanceLog.mileage
      form.serviceShop = props.maintenanceLog.serviceShop
      form.itemsSummary = props.maintenanceLog.itemsSummary
      form.costYuan = centsToYuan(props.maintenanceLog.cost)
      form.nextServiceMileage = props.maintenanceLog.nextServiceMileage ?? 0
      return
    }
    const now = new Date()
    form.serviceDate = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-')
    form.mileage = props.defaultMileage
    form.serviceShop = ''
    form.itemsSummary = ''
    form.costYuan = 0
    form.nextServiceMileage = Math.round(props.defaultMileage + 5000)
  },
)

function submit(): void {
  if (!form.serviceDate || !form.serviceShop.trim() || !form.itemsSummary.trim()) return
  if (form.mileage <= 0) return
  emit('save', {
    serviceDate: form.serviceDate,
    mileage: form.mileage,
    serviceShop: form.serviceShop,
    itemsSummary: form.itemsSummary,
    cost: yuanToCents(form.costYuan),
    nextServiceMileage: form.nextServiceMileage > 0 ? form.nextServiceMileage : null,
  })
}
</script>

<template>
  <BaseSheet :open="open" :label="isEditing() ? '编辑维保' : '记录维保'" @close="emit('close')">
    <header class="sheet-header">
      <h2>{{ isEditing() ? '编辑维保' : '记录维保' }}</h2>
      <button aria-label="关闭" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>
    <form class="form" @submit.prevent="submit">
      <label>进站日期<input v-model="form.serviceDate" type="date" /></label>
      <label>表显里程 (km)<input v-model.number="form.mileage" min="0" step="1" type="number" /></label>
      <label>服务门店<input v-model="form.serviceShop" maxlength="80" type="text" /></label>
      <label>维保项目<input v-model="form.itemsSummary" maxlength="120" type="text" /></label>
      <label>花费 (元)<input v-model.number="form.costYuan" min="0" step="0.01" type="number" /></label>
      <label>下次建议里程<input v-model.number="form.nextServiceMileage" min="0" step="1" type="number" /></label>
      <button class="primary" type="submit">{{ isEditing() ? '保存修改' : '保存维保记录' }}</button>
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

input {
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
