<script setup lang="ts">
import { formatCents } from '../../../shared/utils/money'
import type { ReportFlowFocus, ReportSummary } from '../models/report'

defineProps<{
  summary: ReportSummary
  focus: ReportFlowFocus
  previousLabel: string
}>()

function formatDelta(delta: number, ratio: number | null): string {
  const sign = delta > 0 ? '+' : ''
  const amountText = `${sign}¥${formatCents(Math.abs(delta))}`
  if (ratio === null) return `${amountText} · 上期无数据`
  const percent = `${sign}${(ratio * 100).toFixed(1)}%`
  return `${amountText}（${percent}）`
}
</script>

<template>
  <section class="summary-card">
    <div class="hero">
      <span>{{ focus === 'EXPENSE' ? '本期支出' : '本期收入' }}</span>
      <strong :class="{ income: focus === 'INCOME' }">
        ¥{{ formatCents(focus === 'EXPENSE' ? summary.expense : summary.income) }}
      </strong>
    </div>

    <div class="metrics">
      <div>
        <span>结余</span>
        <strong :class="{ negative: summary.balance < 0, income: summary.balance >= 0 }">
          {{ summary.balance < 0 ? '-' : '+' }}¥{{ formatCents(Math.abs(summary.balance)) }}
        </strong>
      </div>
      <div>
        <span>日均支出</span>
        <strong>¥{{ formatCents(summary.dailyAverage) }}</strong>
      </div>
      <div>
        <span>记账笔数</span>
        <strong>{{ summary.transactionCount }}</strong>
      </div>
    </div>

    <p class="delta">
      较{{ previousLabel }}
      {{
        focus === 'EXPENSE'
          ? formatDelta(summary.expenseDelta, summary.expenseDeltaRatio)
          : formatDelta(summary.incomeDelta, summary.incomeDeltaRatio)
      }}
    </p>
  </section>
</template>

<style scoped>
.summary-card {
  display: grid;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background:
    radial-gradient(circle at 100% 0%, rgba(56, 85, 224, 0.12), transparent 42%),
    var(--surface);
}

.hero {
  display: grid;
  gap: 4px;
}

.hero span,
.metrics span,
.delta {
  color: var(--muted);
  font-size: 0.68rem;
}

.hero strong {
  font-size: 1.7rem;
  letter-spacing: -0.03em;
}

.hero strong.income,
.metrics strong.income {
  color: var(--income);
}

.metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.metrics div {
  display: grid;
  gap: 4px;
}

.metrics strong {
  font-size: 0.86rem;
}

.metrics strong.negative {
  color: var(--danger);
}

.delta {
  margin: 0;
  line-height: 1.5;
}
</style>
