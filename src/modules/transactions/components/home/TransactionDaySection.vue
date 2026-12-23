<script setup lang="ts">
import { computed } from 'vue'
import { formatCentsPlain } from '../../../../shared/utils/money'
import type { TransactionGroup, TransactionView } from '../../models/transaction'
import TransactionListItem from './TransactionListItem.vue'

const props = defineProps<{
  group: TransactionGroup
  privacyMode: boolean
  displayAmount: (amount: number) => string
  selectionMode?: boolean
  selectedIds?: string[]
  selectedIdSet?: Set<string>
}>()

const selectedIds = computed(() => props.selectedIdSet ?? new Set(props.selectedIds ?? []))

const emit = defineEmits<{ select: [transaction: TransactionView] }>()
</script>

<template>
  <section class="day-group">
    <header class="day-header">
      <strong>{{ group.dateLabel }}</strong>
      <span>
        支 {{ privacyMode ? '****' : `¥${formatCentsPlain(group.expense)}` }}
        <template v-if="group.income > 0">
          · 收 {{ privacyMode ? '****' : `¥${formatCentsPlain(group.income)}` }}
        </template>
      </span>
    </header>
    <div class="transaction-list">
      <TransactionListItem
        v-for="transaction in group.items"
        :key="transaction.id"
        :amount-text="displayAmount(transaction.amount)"
        :privacy-mode="privacyMode"
        :selected="selectedIds.has(transaction.id)"
        :selection-mode="selectionMode"
        :transaction="transaction"
        @select="emit('select', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.day-group {
  margin-top: 15px;
}

.day-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 8px;
  color: var(--muted);
  font-size: 0.7rem;
  font-weight: 650;
}

.day-header strong {
  color: var(--muted-strong);
  font-size: 0.76rem;
}

.transaction-list {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--surface);
  box-shadow: 0 6px 20px rgba(40, 52, 82, 0.035);
}
</style>
