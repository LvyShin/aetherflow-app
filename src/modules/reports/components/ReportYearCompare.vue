<script setup lang="ts">
import { computed } from 'vue'
import { formatCents } from '../../../shared/utils/money'
import type { ReportYearCompareItem } from '../models/report'

const props = defineProps<{
  items: ReportYearCompareItem[]
  focus: 'EXPENSE' | 'INCOME'
}>()

const emit = defineEmits<{ select: [year: number] }>()

const maxAmount = computed(() =>
  Math.max(...props.items.map((item) => (props.focus === 'EXPENSE' ? item.expense : item.income)), 1),
)
</script>

<template>
  <section class="compare-card">
    <header>
      <strong>年份对比</strong>
      <span>近 {{ items.length }} 年{{ focus === 'EXPENSE' ? '支出' : '收入' }} · 点击年份查看详情</span>
    </header>
    <div class="bars">
      <button
        v-for="item in items" :key="item.year" class="bar-col" type="button"
        :aria-label="`查看 ${item.year} 年${focus === 'EXPENSE' ? '支出' : '收入'}详情`"
        @click="emit('select', item.year)"
      >
        <strong>¥{{ formatCents(focus === 'EXPENSE' ? item.expense : item.income) }}</strong>
        <span class="track">
          <i
            :class="{ income: focus === 'INCOME' }"
            :style="{
              height: `${((focus === 'EXPENSE' ? item.expense : item.income) / maxAmount) * 100}%`,
            }"
          />
        </span>
        <span class="year">{{ item.year }} ›</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.compare-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

header strong {
  font-size: 0.86rem;
}

header span {
  color: var(--muted);
  font-size: 0.64rem;
}

.bars {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
  align-items: end;
  min-height: 180px;
}

.bar-col {
  display: grid;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  grid-template-rows: auto 1fr auto;
  gap: 8px;
  justify-items: center;
  min-height: 160px;
}

.bar-col strong {
  overflow-wrap: anywhere;
  min-width: 0;
  font-size: 0.58rem;
  color: var(--muted-strong);
  text-align: center;
}

.track {
  display: flex;
  align-items: flex-end;
  width: 28px;
  height: 120px;
  border-radius: 10px;
  background: var(--surface-soft);
  overflow: hidden;
}

.track i {
  display: block;
  width: 100%;
  border-radius: 10px 10px 0 0;
  background: linear-gradient(180deg, #7b91ff, var(--primary));
}

.track i.income {
  background: linear-gradient(180deg, #63d8b1, var(--income));
}

.year {
  color: var(--primary);
  font-size: 0.7rem;
  font-weight: 700;
}
</style>
