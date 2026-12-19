<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { ReportTrendPoint } from '../models/report'

const props = defineProps<{
  points: ReportTrendPoint[]
  accent?: 'expense' | 'income'
}>()

const selected = ref<ReportTrendPoint>()
const peak = computed(() => props.points.reduce<ReportTrendPoint | undefined>(
  (best, point) => !best || point.amount > best.amount ? point : best, undefined,
))
const current = computed(() => selected.value ?? peak.value)
const maxAmount = computed(() => Math.max(peak.value?.amount ?? 0, 1))
const flowLabel = computed(() => props.accent === 'income' ? '收入' : '支出')

watch(() => props.points, () => {
  selected.value = undefined
})

function showLabel(index: number): boolean {
  const count = props.points.length
  if (count <= 8 || index === count - 1) return true
  if (count === 12) return index % 2 === 0 && index < 10
  return index === 0 || ((index + 1) % 5 === 0 && count - index > 3)
}
</script>

<template>
  <section class="trend-card">
    <header>
      <strong>{{ flowLabel }}走势</strong>
      <span v-if="current" aria-live="polite">
        {{ selected ? '选中' : '峰值' }} ¥{{ formatCentsPlain(current.amount) }} · {{ current.label }}{{ points.length > 12 ? '日' : '' }}
      </span>
    </header>
    <div class="bars" :class="accent" role="group" :aria-label="`${flowLabel}走势柱状图`">
      <button
        v-for="(point, index) in points"
        :key="point.key"
        type="button"
        :aria-label="`${point.label}${points.length > 12 ? '日' : ''}，${flowLabel} ${formatCentsPlain(point.amount)} 元`"
        :aria-pressed="selected?.key === point.key"
        @click="selected = selected?.key === point.key ? undefined : point"
      >
        <i :style="{ height: `${point.amount / maxAmount * 100}%` }" />
        <small v-if="showLabel(index)">{{ point.label }}</small>
      </button>
    </div>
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

.bars {
  --bar-color: var(--primary);
  display: flex;
  height: 120px;
  margin: 8px 4px 22px;
  border-bottom: 1px solid var(--line);
  background: repeating-linear-gradient(var(--line) 0 1px, transparent 1px 25%);
}

.bars.income { --bar-color: var(--income); }

.bars button {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: flex-end;
  justify-content: center;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.bars i {
  width: min(70%, 26px);
  border-radius: 5px 5px 0 0;
  background: var(--bar-color);
}

.bars button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--bar-color) 14%, transparent);
}

.bars small {
  position: absolute;
  top: calc(100% + 6px);
  color: var(--muted-strong);
  white-space: nowrap;
  font-size: 0.63rem;
}
</style>
