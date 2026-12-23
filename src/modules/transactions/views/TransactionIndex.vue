<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { formatCents } from '../../../shared/utils/money'
import type { TransactionDraft, TransactionView } from '../models/transaction'
import TransactionAccountFilter from '../components/home/TransactionAccountFilter.vue'
import TransactionBalanceCard from '../components/home/TransactionBalanceCard.vue'
import TransactionDaySection from '../components/home/TransactionDaySection.vue'
import TransactionMonthHeader from '../components/home/TransactionMonthHeader.vue'
import TransactionMonthPicker from '../components/home/TransactionMonthPicker.vue'
import TransactionEmptyState from '../components/home/TransactionEmptyState.vue'
import TransactionDetailSheet from '../components/detail/TransactionDetailSheet.vue'
import TransactionSelectionBar from '../components/selection/TransactionSelectionBar.vue'
import YesterdayReviewSheet from '../components/yesterday/YesterdayReviewSheet.vue'
import {
  formatDayLabel,
  formatMonthLabel,
  getMonthRange,
  getYesterday,
  resolveVisibleMonth,
  selectTransactionsForDay,
} from '../services/transaction_date'
import { groupTransactionsByDay } from '../services/transaction_aggregator'
import { useIncrementalGroups } from '../composables/use_incremental_groups'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionEditorStore } from '../stores/use_transaction_editor_store'
import { useTransactionDetailStore } from '../stores/use_transaction_detail_store'
import { useTransactionSelectionStore } from '../stores/use_transaction_selection_store'
import { useTransactionStore } from '../stores/use_transaction_store'

defineOptions({ name: 'TransactionIndex' })

const store = useTransactionStore()
const settingsStore = useSettingsStore()
const editorStore = useTransactionEditorStore()
const detailStore = useTransactionDetailStore()
const selectionStore = useTransactionSelectionStore()
const {
  transactions,
  accounts,
  categories,
  selectedAccountId,
  privacyMode,
  groupedTransactions,
  filteredTransactions,
  todayTotals,
  monthTotals,
  loading,
  error,
} = storeToRefs(store)
const { monthlyBudgetYuan, budget } = storeToRefs(settingsStore)
const {
  selectedTransaction,
  saving: savingDetail,
  error: detailError,
} = storeToRefs(detailStore)
const {
  active: selectionActive,
  selectedIds,
  selectedCount,
  deleting: selectionDeleting,
  error: selectionError,
} = storeToRefs(selectionStore)
const yesterdaySheetOpen = ref(false)
const monthPickerOpen = ref(false)
const {
  sentinel: loadMoreSentinel,
  visibleGroups,
  hasMore: hasMoreGroups,
  reset: resetVisibleGroups,
  ensureMonthVisible,
} = useIncrementalGroups(groupedTransactions)

function handleOpenYesterdayReview(): void {
  yesterdaySheetOpen.value = true
}

const listContainer = ref<HTMLElement | null>(null)
let scrollContainer: HTMLElement | null = null
const visibleMonthKey = ref('')
const currentMonthKey = resolveVisibleMonth(Date.now(), Date.now())
const monthKeys = computed(() => {
  const keys = new Set(
    filteredTransactions.value.map((transaction) =>
      resolveVisibleMonth(transaction.transactedAt, transaction.transactedAt),
    ),
  )
  return [...keys].sort((left, right) => right.localeCompare(left))
})

const listMonthKey = computed(() => visibleMonthKey.value || monthKeys.value[0] || '')
const showMonthHeader = computed(
  () => Boolean(listMonthKey.value) && listMonthKey.value !== currentMonthKey,
)

const listMonthLabel = computed(() => formatMonthLabel(listMonthKey.value || '1970-01'))
const listMonthTotals = computed(() => {
  if (!listMonthKey.value) return { expense: '0.00', income: '0.00' }
  const { start, end } = getMonthRange(listMonthKey.value)
  return {
    expense: displayAmountRaw(
      filteredTransactions.value.reduce((total, transaction) => {
        if (transaction.transactedAt < start.getTime() || transaction.transactedAt >= end.getTime()) return total
        return transaction.flowType === 'EXPENSE' ? total + transaction.amount : total
      }, 0),
    ),
    income: displayAmountRaw(
      filteredTransactions.value.reduce((total, transaction) => {
        if (transaction.transactedAt < start.getTime() || transaction.transactedAt >= end.getTime()) return total
        return transaction.flowType === 'INCOME' ? total + transaction.amount : total
      }, 0),
    ),
  }
})

function displayAmountRaw(amountCents: number): string {
  return formatCents(amountCents)
}

const visibleIds = computed(() => filteredTransactions.value.map((transaction) => transaction.id))
const allSelected = computed(() => selectionStore.isAllSelected(visibleIds.value))
const selectedIdSet = computed(() => new Set(selectedIds.value))

const yesterday = getYesterday()
const yesterdayLabel = formatDayLabel(yesterday)
const yesterdayTransactions = computed(() => selectTransactionsForDay(transactions.value, yesterday))
const yesterdayGroup = computed(() => groupTransactionsByDay(yesterdayTransactions.value)[0] ?? null)
const yesterdayTotals = computed(() => ({
  expense: sumAmounts('EXPENSE'),
  income: sumAmounts('INCOME'),
}))

const budgetProgress = computed(() => {
  const budgetCents = budget.value.monthlyBudgetCents
  if (budgetCents == null || budgetCents <= 0) return null
  const used = monthTotals.value.expense
  const ratio = Math.min(used / budgetCents, 1)
  return {
    label:
      monthlyBudgetYuan.value == null
        ? ''
        : `本月预算 ¥${monthlyBudgetYuan.value.toFixed(0)} · 已用 ${((used / budgetCents) * 100).toFixed(0)}%`,
    ratio,
    over: used > budgetCents,
  }
})

async function openBudgetEditor(): Promise<void> {
  const current = monthlyBudgetYuan.value?.toFixed(2) ?? '6500.00'
  const input = window.prompt('设置月度消费预算（元）', current)
  if (input == null) return
  const trimmed = input.trim()
  if (!trimmed) {
    await settingsStore.setMonthlyBudgetYuan(null)
    return
  }
  const yuan = Number(trimmed)
  if (!Number.isFinite(yuan) || yuan <= 0) {
    window.alert('请输入有效金额')
    return
  }
  await settingsStore.setMonthlyBudgetYuan(yuan)
}

let monthScrollTick = 0

function updateVisibleMonth(): void {
  const container = scrollContainer
  if (!container) return
  const stickyTop = container.getBoundingClientRect().top + 48
  let current = monthKeys.value[0] ?? ''
  for (const monthKey of monthKeys.value) {
    const element = container.querySelector<HTMLElement>(`[data-month="${monthKey}"]`)
    if (!element) continue
    if (element.getBoundingClientRect().bottom > stickyTop) {
      current = monthKey
      break
    }
    current = monthKey
  }
  visibleMonthKey.value = current
}

function handleListScroll(): void {
  if (monthScrollTick) return
  monthScrollTick = window.requestAnimationFrame(() => {
    monthScrollTick = 0
    updateVisibleMonth()
  })
}

function registerScrollListener(): void {
  scrollContainer = listContainer.value?.closest<HTMLElement>('.app-main') ?? null
  scrollContainer?.addEventListener('scroll', handleListScroll, { passive: true })
  updateVisibleMonth()
}

function unregisterScrollListener(): void {
  scrollContainer?.removeEventListener('scroll', handleListScroll)
  if (monthScrollTick) {
    window.cancelAnimationFrame(monthScrollTick)
    monthScrollTick = 0
  }
}

watch(selectedAccountId, () => {
  resetVisibleGroups()
})

onMounted(() => {
  void settingsStore.initialize()
  window.addEventListener('aetherflow:open-yesterday-review', handleOpenYesterdayReview as EventListener)
})

onActivated(() => {
  registerScrollListener()
  nextTick(() => updateVisibleMonth())
})

onDeactivated(() => {
  unregisterScrollListener()
})

onBeforeUnmount(() => {
  unregisterScrollListener()
  window.removeEventListener('aetherflow:open-yesterday-review', handleOpenYesterdayReview as EventListener)
})

const accountFilter = computed({
  get: () => selectedAccountId.value,
  set: store.setAccountFilter,
})

const displayAmount = (amount: number) => store.displayAmount(amount)

async function saveDetail(draft: TransactionDraft): Promise<void> {
  try {
    await detailStore.save(draft)
  } catch {
    // 错误信息由详情 Store 统一展示。
  }
}

async function deleteDetail(): Promise<void> {
  try {
    await detailStore.remove()
  } catch {
    // 错误信息由详情 Store 统一展示。
  }
}

function openFullEditor(transaction: TransactionView): void {
  detailStore.close()
  editorStore.openEdit(transaction)
}

function handleTransactionClick(transaction: TransactionView): void {
  if (selectionActive.value) selectionStore.toggle(transaction.id)
  else detailStore.open(transaction)
}

async function deleteSelected(): Promise<void> {
  if (selectedCount.value === 0) return
  if (!window.confirm(`确定删除已选的 ${selectedCount.value} 笔流水吗？删除后无法恢复。`)) return
  try {
    await selectionStore.deleteSelected()
  } catch {
    // 错误信息由选择状态统一展示。
  }
}

function openYesterdayDetail(transaction: TransactionView): void {
  yesterdaySheetOpen.value = false
  detailStore.open(transaction)
}

async function handleMonthPicked(monthKey: string): Promise<void> {
  monthPickerOpen.value = false
  const target = monthKeys.value.includes(monthKey) ? monthKey : monthKeys.value[0]
  if (!target) return
  visibleMonthKey.value = target
  ensureMonthVisible(target)
  await nextTick()
  const container = scrollContainer
  if (!container) return
  if (target === currentMonthKey) {
    container.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  const dayGroup = container.querySelector<HTMLElement>(`[data-month="${target}"]`)
  if (!dayGroup) return
  const targetTop =
    dayGroup.getBoundingClientRect().top -
    container.getBoundingClientRect().top +
    container.scrollTop
  container.scrollTo({ top: Math.max(0, targetTop - 50), behavior: 'smooth' })
}

function addYesterdayMissing(): void {
  yesterdaySheetOpen.value = false
  editorStore.openCreate()
}

function sumAmounts(flowType: 'EXPENSE' | 'INCOME'): number {
  return yesterdayTransactions.value
    .filter((transaction) => transaction.flowType === flowType)
    .reduce((total, transaction) => total + transaction.amount, 0)
}
</script>

<template>
  <div ref="listContainer" class="transaction-index">
    <TransactionMonthHeader
      v-if="showMonthHeader"
      :expense="privacyMode ? '****' : `¥${listMonthTotals.expense}`"
      :income="privacyMode ? '****' : `¥${listMonthTotals.income}`"
      :month-label="listMonthLabel"
      @open-picker="monthPickerOpen = true"
    />

    <TransactionBalanceCard
      :balance-negative="monthTotals.balance < 0"
      :month-balance="displayAmount(Math.abs(monthTotals.balance))"
      :month-expense="displayAmount(monthTotals.expense)"
      :month-income="displayAmount(monthTotals.income)"
      :privacy-mode="privacyMode"
      :today-expense="displayAmount(todayTotals.expense)"
      @toggle-privacy="store.togglePrivacy"
    />

    <button class="budget-strip" type="button" @click="openBudgetEditor">
      <template v-if="budgetProgress">
        <span>{{ budgetProgress.label }}</span>
        <i :class="{ over: budgetProgress.over }" :style="{ width: `${budgetProgress.ratio * 100}%` }" />
      </template>
      <template v-else>
        <span>设置预算，合理规划支出</span>
        <em>去设置</em>
      </template>
    </button>

    <TransactionAccountFilter v-model="accountFilter" :accounts="accounts" />

    <p v-if="error || selectionError" class="form-error">
      {{ error || selectionError }}
    </p>
    <div v-if="loading" class="loading-state"><span />正在打开本地账本…</div>
    <TransactionEmptyState
      v-else-if="groupedTransactions.length === 0"
      @create="editorStore.openCreate"
    />
    <TransactionDaySection
      v-for="group in visibleGroups"
      v-else
      :key="group.dateKey"
      :data-month="group.dateKey.slice(0, 7)"
      :display-amount="displayAmount"
      :group="group"
      :privacy-mode="privacyMode"
      :selected-id-set="selectedIdSet"
      :selection-mode="selectionActive"
      @select="handleTransactionClick"
    />
    <div v-if="hasMoreGroups" ref="loadMoreSentinel" class="load-more-sentinel" aria-hidden="true" />

    <TransactionDetailSheet
      v-if="selectedTransaction"
      :accounts="accounts"
      :categories="categories"
      :saving="savingDetail"
      :error="detailError"
      :transaction="selectedTransaction"
      @close="detailStore.close"
      @delete="deleteDetail"
      @edit="openFullEditor"
      @save="saveDetail"
    />

    <YesterdayReviewSheet
      :date-label="yesterdayLabel"
      :display-amount="displayAmount"
      :group="yesterdayGroup"
      :open="yesterdaySheetOpen"
      :privacy-mode="privacyMode"
      @add-missing="addYesterdayMissing"
      @close="yesterdaySheetOpen = false"
      @select="openYesterdayDetail"
    />

    <TransactionMonthPicker
      :open="monthPickerOpen"
      :initial-month="listMonthKey || resolveVisibleMonth(Date.now(), Date.now())"
      :months="monthKeys"
      @close="monthPickerOpen = false"
      @confirm="handleMonthPicked"
    />

    <TransactionSelectionBar
      v-if="selectionActive"
      :all-selected="allSelected"
      :count="selectedCount"
      :deleting="selectionDeleting"
      @cancel="selectionStore.cancel"
      @delete="deleteSelected"
      @toggle-all="selectionStore.toggleAll"
    />
  </div>
</template>

<style scoped>
.loading-state {
  display: grid;
  place-items: center;
  gap: 10px;
  min-height: 260px;
  margin-top: 18px;
  border: 1px solid var(--line);
  border-radius: 24px;
  background: var(--surface);
  color: var(--muted);
  font-size: 0.76rem;
}

.loading-state span {
  width: 20px;
  height: 20px;
  border: 2px solid var(--primary-soft);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.form-error {
  margin: 12px 0;
  color: var(--danger);
  font-size: 0.72rem;
  font-weight: 650;
}

.load-more-sentinel {
  height: 1px;
}

.budget-strip {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  overflow: hidden;
  width: 100%;
  min-height: 42px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  color: var(--muted-strong);
  text-align: left;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}

.budget-strip em {
  color: var(--primary);
  font-style: normal;
}

.budget-strip i {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  background: var(--primary);
}

.budget-strip i.over {
  background: var(--danger);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
