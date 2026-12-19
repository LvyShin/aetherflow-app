<script setup lang="ts">
import type { ReportFlowFocus, ReportPeriodMode } from '../models/report'

defineProps<{
  mode: ReportPeriodMode
  focus: ReportFlowFocus
  label: string
  yearDetail?: boolean
}>()

const emit = defineEmits<{
  'update:mode': [mode: ReportPeriodMode]
  'update:focus': [focus: ReportFlowFocus]
  step: [step: number]
}>()

const modes: Array<{ id: ReportPeriodMode; label: string }> = [
  { id: 'WEEK', label: '周' },
  { id: 'MONTH', label: '月' },
  { id: 'YEAR', label: '年' },
  { id: 'COMPARE', label: '对比' },
]
</script>

<template>
  <section class="period-bar">
    <div v-if="!yearDetail" class="mode-tabs">
      <button
        v-for="item in modes"
        :key="item.id"
        type="button"
        :class="{ active: mode === item.id }"
        @click="emit('update:mode', item.id)"
      >
        {{ item.label }}
      </button>
    </div>

    <strong v-if="yearDetail" class="year-title">{{ label }}收支明细</strong>
    <div v-else class="period-stepper">
      <button type="button" aria-label="上一周期" @click="emit('step', -1)">‹</button>
      <strong>{{ label }}</strong>
      <button type="button" aria-label="下一周期" @click="emit('step', 1)">›</button>
    </div>

    <div class="focus-tabs">
      <button
        type="button"
        :class="{ active: focus === 'EXPENSE' }"
        @click="emit('update:focus', 'EXPENSE')"
      >
        支出
      </button>
      <button
        type="button"
        :class="{ active: focus === 'INCOME' }"
        @click="emit('update:focus', 'INCOME')"
      >
        收入
      </button>
    </div>
  </section>
</template>

<style scoped>
.year-title {
  padding: 10px 4px 0;
  font-size: 1rem;
}

.period-bar {
  display: grid;
  gap: 12px;
  margin: 4px 0 4px 0;
}

.mode-tabs,
.focus-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
}

.focus-tabs {
  grid-template-columns: repeat(2, 1fr);
}

.mode-tabs button,
.focus-tabs button,
.period-stepper button {
  border: 0;
  background: transparent;
  color: var(--muted-strong);
  cursor: pointer;
}

.mode-tabs button,
.focus-tabs button {
  min-height: 34px;
  border-radius: 12px;
  font-size: 0.74rem;
  font-weight: 700;
}

.mode-tabs button.active,
.focus-tabs button.active {
  background: var(--primary-soft);
  color: var(--primary);
}

.period-stepper {
  display: grid;
  grid-template-columns: 40px 1fr 40px;
  align-items: center;
  gap: 8px;
}

.period-stepper strong {
  text-align: center;
  font-size: 1rem;
}

.period-stepper button {
  width: 40px;
  height: 40px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font-size: 1.2rem;
}
</style>
