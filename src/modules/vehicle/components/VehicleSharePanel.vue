<script setup lang="ts">
import { computed } from 'vue'
import { formatCents, formatCentsPlain } from '../../../shared/utils/money'
import type { VehicleCostSummary } from '../models/vehicle'

const props = defineProps<{
  items: VehicleCostSummary['vehicleRanks']
  totalCost: number
}>()

const palette = ['#3855e0', '#0e9f75', '#e7a23a', '#e74f59', '#7b61ff', '#49a6d8', '#9aa3b2']

const slices = computed(() => {
  const total = props.totalCost > 0 ? props.totalCost : 1
  const ranked = props.items.map((item) => ({
    ...item,
    ratio: item.amount / total,
  }))
  const top = ranked.slice(0, 6)
  const rest = ranked.slice(6)
  const restAmount = rest.reduce((sum, item) => sum + item.amount, 0)
  const visible =
    restAmount > 0
      ? [
          ...top,
          {
            vehicleId: '__other__',
            label: '其他载具',
            amount: restAmount,
            count: rest.reduce((sum, item) => sum + item.count, 0),
            ratio: restAmount / total,
          },
        ]
      : top

  const radius = 54
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return visible.map((item, index) => {
    const length = item.ratio * circumference
    const slice = {
      ...item,
      color: palette[index % palette.length]!,
      dasharray: `${length} ${circumference - length}`,
      dashoffset: -offset,
    }
    offset += length
    return slice
  })
})
</script>

<template>
  <section class="share-card">
    <header>
      <strong>载具花费占比</strong>
      <span>合计 ¥{{ formatCentsPlain(totalCost) }}</span>
    </header>

    <div v-if="items.length === 0" class="empty">暂无跨车消费记录</div>

    <template v-else>
      <div class="donut-layout">
        <svg viewBox="0 0 140 140" role="img" aria-label="载具花费占比环形图">
          <circle class="track" cx="70" cy="70" r="54" />
          <circle
            v-for="slice in slices"
            :key="slice.vehicleId"
            class="slice"
            cx="70"
            cy="70"
            r="54"
            :stroke="slice.color"
            :stroke-dasharray="slice.dasharray"
            :stroke-dashoffset="slice.dashoffset"
          />
          <text x="70" y="66" text-anchor="middle" class="center-label">载具</text>
          <text x="70" y="84" text-anchor="middle" class="center-value">{{ items.length }}</text>
        </svg>
        <ul>
          <li v-for="slice in slices" :key="`legend-${slice.vehicleId}`">
            <i :style="{ background: slice.color }" />
            <span>{{ slice.label }}</span>
            <strong>{{ (slice.ratio * 100).toFixed(1) }}%</strong>
          </li>
        </ul>
      </div>

      <div class="share-list">
        <div v-for="slice in slices" :key="`bar-${slice.vehicleId}`" class="share-row">
          <div class="title-row">
            <span class="dot" :style="{ background: slice.color }" />
            <strong>{{ slice.label }}</strong>
            <b>¥{{ formatCents(slice.amount) }}</b>
          </div>
          <div class="bar-track">
            <i :style="{ width: `${Math.max(slice.ratio * 100, 2)}%`, background: slice.color }" />
          </div>
          <small>{{ slice.count }} 笔 · {{ (slice.ratio * 100).toFixed(1) }}%</small>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.share-card {
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
}

header strong {
  font-size: 0.86rem;
}

header span,
.empty,
small {
  color: var(--muted);
  font-size: 0.64rem;
}

.empty {
  padding: 18px 0;
  text-align: center;
}

.donut-layout {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: 12px;
  align-items: center;
}

svg {
  width: 140px;
  height: 140px;
}

.track,
.slice {
  fill: none;
  stroke-width: 16;
  transform: rotate(-90deg);
  transform-origin: 70px 70px;
}

.track {
  stroke: var(--surface-soft);
}

.center-label {
  fill: var(--muted);
  font-size: 11px;
}

.center-value {
  fill: var(--text);
  font-size: 16px;
  font-weight: 700;
}

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

ul li {
  display: grid;
  grid-template-columns: 10px 1fr auto;
  gap: 8px;
  align-items: center;
  font-size: 0.68rem;
}

ul i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

ul span {
  color: var(--muted-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.share-list {
  display: grid;
  gap: 12px;
  padding-top: 4px;
  border-top: 1px solid var(--line);
}

.share-row {
  display: grid;
  gap: 6px;
}

.title-row {
  display: grid;
  grid-template-columns: 10px 1fr auto;
  gap: 8px;
  align-items: center;
  font-size: 0.76rem;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.title-row strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-track {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-soft);
}

.bar-track i {
  display: block;
  height: 100%;
  border-radius: 999px;
}

@media (max-width: 420px) {
  .donut-layout {
    grid-template-columns: 1fr;
    justify-items: center;
  }

  ul {
    width: 100%;
  }
}
</style>
