<script setup lang="ts">
import { formatCents } from '../../../shared/utils/money'
import type { MaintenanceLogEntity } from '../models/vehicle'

const props = defineProps<{
  recentLabel: string
  logs: MaintenanceLogEntity[]
  isGlobalScope: boolean
  vehicleNames: Record<string, string>
}>()

const emit = defineEmits<{
  add: []
  select: [log: MaintenanceLogEntity]
  remove: [log: MaintenanceLogEntity]
}>()

function vehicleLabel(vehicleId: string): string {
  return props.vehicleNames[vehicleId] ?? '未知载具'
}
</script>

<template>
  <div class="maint-panel">
    <section class="health-card">
      <div>
        <strong>{{ isGlobalScope ? '全部载具维保履历' : '车辆健康与维保履历' }}</strong>
        <small>{{ recentLabel }}</small>
      </div>
      <button type="button" @click="emit('add')">＋ 记维保</button>
    </section>

    <div v-if="logs.length === 0" class="empty">
      还没有维保记录，点击上方按钮添加。
    </div>

    <article
      v-for="log in logs"
      :key="log.id"
      class="timeline-card"
    >
      <button class="timeline-main" type="button" @click="emit('select', log)">
        <div class="dot" />
        <div class="content">
          <header>
            <strong>{{ log.serviceDate }}</strong>
            <span>{{ log.mileage.toLocaleString('zh-CN') }} 公里</span>
          </header>
          <p v-if="isGlobalScope" class="shop">{{ vehicleLabel(log.vehicleId) }}</p>
          <p class="shop">{{ log.serviceShop }}</p>
          <p class="items">{{ log.itemsSummary }}</p>
          <p v-if="log.remark" class="items">备注：{{ log.remark }}</p>
          <footer>
            <span>花费 ¥{{ formatCents(log.cost) }}</span>
            <span v-if="log.nextServiceMileage">
              下次建议 {{ log.nextServiceMileage.toLocaleString('zh-CN') }} 公里
            </span>
          </footer>
          <em>点击编辑</em>
        </div>
      </button>
      <button class="remove" type="button" @click="emit('remove', log)">删除</button>
    </article>
  </div>
</template>

<style scoped>
.maint-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  overflow-wrap: anywhere;
}

.health-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.health-card strong {
  display: block;
  font-size: 0.88rem;
}

.health-card small,
.empty,
.shop,
.items,
footer span,
em {
  color: var(--muted);
  font-size: 0.64rem;
}

.health-card small {
  display: block;
  margin-top: 4px;
}

.health-card button {
  flex: 0 0 auto;
  padding: 8px 12px;
  border: 0;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.empty {
  padding: 28px 8px;
  text-align: center;
}

.timeline-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
}

.timeline-main {
  display: grid;
  grid-template-columns: 16px 1fr;
  gap: 10px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.remove {
  padding: 4px 0;
  border: 0;
  background: transparent;
  color: var(--danger);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.dot {
  width: 10px;
  height: 10px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--primary);
}

.content {
  display: grid;
  gap: 6px;
  min-width: 0;
}

header {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

header strong {
  font-size: 0.8rem;
}

header span {
  color: var(--muted-strong);
  font-size: 0.68rem;
}

.shop,
.items {
  margin: 0;
  line-height: 1.5;
}

.items {
  color: var(--muted-strong);
  white-space: pre-line;
}

footer {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

em {
  font-style: normal;
  color: var(--primary);
}
</style>
