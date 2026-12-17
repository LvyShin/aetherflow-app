<script setup lang="ts">
import { computed } from 'vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { ReportTrendPoint } from '../models/report'

const props = defineProps<{
  points: ReportTrendPoint[]
  accent?: 'expense' | 'income'
}>()

const width = 320
const height = 140
const padding = { top: 16, right: 12, bottom: 28, left: 12 }

const chart = computed(() => {
  if (props.points.length === 0) {
    return {
      coordinates: [] as Array<{ x: number; y: number; point: ReportTrendPoint }>,
      line: '',
      area: '',
      peak: null as { x: number; y: number; point: ReportTrendPoint } | null,
      maxValue: 1,
      labelIndexes: [] as number[],
    }
  }

  const values = props.points.map((point) => point.amount)
  const maxValue = Math.max(...values, 1)
  const innerWidth = width - padding.left - padding.right
  const innerHeight = height - padding.top - padding.bottom
  const step = props.points.length > 1 ? innerWidth / (props.points.length - 1) : 0

  const coordinates = props.points.map((point, index) => {
    const x = padding.left + index * step
    const y = padding.top + innerHeight - (point.amount / maxValue) * innerHeight
    return { x, y, point }
  })

  const line = coordinates
    .map((item, index) => `${index === 0 ? 'M' : 'L'}${item.x.toFixed(1)} ${item.y.toFixed(1)}`)
    .join(' ')
  const area = `${line} L${coordinates[coordinates.length - 1]!.x.toFixed(1)} ${padding.top + innerHeight} L${coordinates[0]!.x.toFixed(1)} ${padding.top + innerHeight} Z`

  const peak = coordinates.reduce(
    (best, item) => (item.point.amount > best.point.amount ? item : best),
    coordinates[0]!,
  )

  const labelIndexes =
    props.points.length <= 8
      ? props.points.map((_, index) => index)
      : [0, Math.floor((props.points.length - 1) / 2), props.points.length - 1]

  return { coordinates, line, area, peak, maxValue, labelIndexes }
})
</script>

<template>
  <section class="trend-card">
    <header>
      <strong>走势</strong>
      <span v-if="chart.peak">峰值 ¥{{ formatCentsPlain(chart.peak.point.amount) }} · {{ chart.peak.point.label }}</span>
    </header>
    <svg :viewBox="`0 0 ${width} ${height}`" role="img" aria-label="收支走势图">
      <path
        :d="chart.area"
        :class="['area', accent === 'income' ? 'income' : 'expense']"
      />
      <path
        :d="chart.line"
        :class="['line', accent === 'income' ? 'income' : 'expense']"
        fill="none"
      />
      <circle
        v-if="chart.peak"
        :cx="chart.peak.x"
        :cy="chart.peak.y"
        r="3.5"
        :class="accent === 'income' ? 'income' : 'expense'"
      />
      <text
        v-for="index in chart.labelIndexes"
        :key="points[index]?.key"
        :x="chart.coordinates[index]?.x"
        :y="height - 8"
        text-anchor="middle"
      >
        {{ points[index]?.label }}
      </text>
    </svg>
  </section>
</template>

<style scoped>
.trend-card {
  display: grid;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

header strong {
  font-size: 0.86rem;
}

header span {
  color: var(--muted);
  font-size: 0.64rem;
}

svg {
  width: 100%;
  height: auto;
}

.area.expense {
  fill: rgba(56, 85, 224, 0.12);
}

.area.income {
  fill: rgba(14, 159, 117, 0.12);
}

.line.expense,
circle.expense {
  stroke: var(--primary);
  fill: var(--primary);
}

.line.income,
circle.income {
  stroke: var(--income);
  fill: var(--income);
}

.line {
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

text {
  fill: var(--muted);
  font-size: 10px;
}
</style>
