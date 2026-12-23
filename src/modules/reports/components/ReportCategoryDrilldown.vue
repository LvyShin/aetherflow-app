<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import { formatCents } from '../../../shared/utils/money'
import type { ReportCategoryRankItem } from '../models/report'
import type { TransactionView } from '../../transactions/models/transaction'
import { transactionRemarkText } from '../../transactions/services/transaction_display'

const props = defineProps<{
  open: boolean
  category: ReportCategoryRankItem | null
  transactions: TransactionView[]
  displayAmount: (amount: number) => string
}>()

const pageSize = 20
const visibleCount = ref(pageSize)
const visibleTransactions = computed(() => props.transactions.slice(0, visibleCount.value))
watch(() => [props.open, props.category?.categoryId, props.transactions], () => {
  visibleCount.value = pageSize
})

const emit = defineEmits<{
  close: []
  select: [transaction: TransactionView]
}>()
</script>

<template>
  <BaseSheet
    :open="open && Boolean(category)"
    content-class="category-drilldown-sheet"
    label="分类明细"
    @close="emit('close')"
  >
    <header class="sheet-header">
      <div>
        <span>分类明细</span>
        <h2 v-if="category">{{ category.categoryIcon }} {{ category.categoryName }}</h2>
      </div>
      <button aria-label="关闭分类明细" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>

    <p v-if="category" class="summary">
      共 {{ transactions.length }} 笔 · ¥{{ formatCents(category.amount) }}
    </p>

    <div v-if="transactions.length === 0" class="empty">
      <span>📭</span>
      <strong>该分类本周期暂无流水</strong>
      <p>换一个周期或分类再看看。</p>
    </div>

    <div v-else class="tx-list">
      <button
        v-for="transaction in visibleTransactions"
        :key="transaction.id"
        class="tx-row"
        type="button"
        @click="emit('select', transaction)"
      >
        <div>
          <strong>{{ transaction.merchant }}</strong>
          <small>
            {{ transaction.subcategoryName || transaction.categoryName }} ·
            {{ new Date(transaction.transactedAt).toLocaleDateString('zh-CN') }}
            <template v-if="transactionRemarkText(transaction)"> · {{ transactionRemarkText(transaction) }}</template>
          </small>
        </div>
        <b :class="{ income: transaction.flowType === 'INCOME' }">
          {{ transaction.flowType === 'INCOME' ? '+' : '-' }}¥{{ displayAmount(transaction.amount) }}
        </b>
      </button>
      <button
        v-if="transactions.length > visibleCount"
        class="more"
        type="button"
        @click="visibleCount += pageSize"
      >
        显示更多
      </button>
    </div>
  </BaseSheet>
</template>

<style scoped>
.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.sheet-header div {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.sheet-header span,
.summary,
.empty p,
small {
  color: var(--muted);
  font-size: 0.64rem;
}

.sheet-header h2 {
  margin: 0;
  font-size: 1.02rem;
}

.sheet-header button {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--surface-soft);
  color: var(--muted-strong);
  cursor: pointer;
}

.summary {
  margin: 0 0 8px;
}

.empty {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 36px 12px;
  text-align: center;
}

.empty span {
  font-size: 1.6rem;
}

.empty strong {
  font-size: 0.86rem;
}

.empty p {
  margin: 0;
}

.tx-list {
  display: grid;
}

.tx-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 14px 0;
  border: 0;
  border-top: 1px solid var(--line);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.tx-row:first-child {
  border-top: 0;
}

.tx-row div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.tx-row strong {
  font-size: 0.78rem;
}

.tx-row b {
  flex: 0 0 auto;
  font-size: 0.8rem;
}

.tx-row b.income {
  color: var(--income);
}

.more {
  width: 100%;
  padding: 12px 0 4px;
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}
</style>

<style>
.category-drilldown-sheet {
  background: var(--surface);
}
</style>
