<script setup lang="ts">
import { computed } from 'vue'
import { formatCents } from '../../../shared/utils/money'
import type { ReportYearCompareItem } from '../models/report'

const props = defineProps<{
  items: ReportYearCompareItem[]
  focus: 'EXPENSE' | 'INCOME'
}>()

const maxAmount = computed(() =>
  Math.max(...props.items.map((item) => (props.focus === 'EXPENSE' ? item.expense : item.income)), 1),
)
</script>

<template>
  <section class="compare-card">
    <header>
      <strong>年份对比</strong>
      <span>近 {{ items.length }} 年{{ focus === 'EXPENSE' ? '支出' : '收入' }}</span>
    </header>
    <div class="bars">
      <div v-for="item in items" :key="item.year" class="bar-col">
        <strong>¥{{ formatCents(focus === 'EXPENSE' ? item.expense : item.income) }}</strong>
        <div class="track">
          <i
            :class="{ income: focus === 'INCOME' }"
            :style="{
              height: `${Math.max(
                ((focus === 'EXPENSE' ? item.expense : item.income) / maxAmount) * 100,
                4,
              )}%`,
            }"
          />
        </div>
        <span>{{ item.year }}</span>
      </div>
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
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
  align-items: end;
  min-height: 180px;
}

.bar-col {
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: 8px;
  justify-items: center;
  min-height: 160px;
}

.bar-col strong {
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

.bar-col span {
  color: var(--muted);
  font-size: 0.64rem;
}
</style>
