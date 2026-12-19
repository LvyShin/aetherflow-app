import { computed, ref, type Ref } from 'vue'
import type { TransactionView } from '../../transactions/models/transaction'
import type { ReportFlowFocus, ReportPeriodMode } from '../models/report'
import {
  buildReportSnapshot,
  filterTransactionsByCategory,
} from '../services/report_aggregator'
import { buildReportPeriod, shiftReportPeriod } from '../services/report_period'

export function useReportWorkspace(transactions: Ref<TransactionView[]>) {
  const mode = ref<ReportPeriodMode>('MONTH')
  const focus = ref<ReportFlowFocus>('EXPENSE')
  const period = ref(buildReportPeriod('MONTH'))
  const selectedCategoryId = ref<string | null>(null)

  const snapshot = computed(() =>
    buildReportSnapshot(transactions.value, period.value, focus.value),
  )

  const drilldownTransactions = computed(() => {
    if (!selectedCategoryId.value) return []
    return filterTransactionsByCategory(snapshot.value.focusedTransactions, selectedCategoryId.value)
  })

  const selectedCategory = computed(() =>
    snapshot.value.categories.find((item) => item.categoryId === selectedCategoryId.value) ?? null,
  )

  function setMode(nextMode: ReportPeriodMode, anchor = period.value.start): void {
    mode.value = nextMode
    period.value = buildReportPeriod(nextMode, anchor)
    selectedCategoryId.value = null
  }

  function setFocus(nextFocus: ReportFlowFocus): void {
    focus.value = nextFocus
    selectedCategoryId.value = null
  }

  function stepPeriod(step: number): void {
    period.value = shiftReportPeriod(period.value, step)
    selectedCategoryId.value = null
  }

  function openCategory(categoryId: string): void {
    selectedCategoryId.value = categoryId
  }

  function closeCategory(): void {
    selectedCategoryId.value = null
  }

  return {
    mode,
    focus,
    period,
    selectedCategoryId,
    snapshot,
    drilldownTransactions,
    selectedCategory,
    setMode,
    setFocus,
    stepPeriod,
    openCategory,
    closeCategory,
  }
}
