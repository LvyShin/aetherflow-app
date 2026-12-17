<script setup lang="ts">
import { computed } from 'vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { ReportCategoryRankItem } from '../models/report'

const props = defineProps<{
  items: ReportCategoryRankItem[]
  total: number
}>()

const palette = ['#3855e0', '#0e9f75', '#e7a23a', '#e74f59', '#7b61ff', '#49a6d8', '#9aa3b2']

const slices = computed(() => {
  const top = props.items.slice(0, 6)
  const restAmount = props.items.slice(6).reduce((sum, item) => sum + item.amount, 0)
  const visible =
    restAmount > 0
      ? [
          ...top,
          {
            categoryId: '__other__',
            categoryName: '其他',
            categoryIcon: '⋯',
            amount: restAmount,
            ratio: props.total > 0 ? restAmount / props.total : 0,
            count: props.items.slice(6).reduce((sum, item) => sum + item.count, 0),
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
  <section class="donut-card">
    <header>
      <strong>分类构成</strong>
      <span>合计 ¥{{ formatCentsPlain(total) }}</span>
    </header>
    <div class="donut-layout">
      <svg viewBox="0 0 140 140" role="img" aria-label="分类环形图">
        <circle class="track" cx="70" cy="70" r="54" />
        <circle
          v-for="slice in slices"
          :key="slice.categoryId"
          class="slice"
          cx="70"
          cy="70"
          r="54"
          :stroke="slice.color"
          :stroke-dasharray="slice.dasharray"
          :stroke-dashoffset="slice.dashoffset"
        />
        <text x="70" y="66" text-anchor="middle" class="center-label">分类</text>
        <text x="70" y="84" text-anchor="middle" class="center-value">{{ items.length }}</text>
      </svg>
      <ul>
        <li v-for="slice in slices" :key="slice.categoryId">
          <i :style="{ background: slice.color }" />
          <span>{{ slice.categoryIcon }} {{ slice.categoryName }}</span>
          <strong>{{ (slice.ratio * 100).toFixed(1) }}%</strong>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.donut-card {
  display: grid;
  gap: 10px;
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

header span {
  color: var(--muted);
  font-size: 0.64rem;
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

li {
  display: grid;
  grid-template-columns: 10px 1fr auto;
  gap: 8px;
  align-items: center;
  font-size: 0.68rem;
}

i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

span {
  color: var(--muted-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
