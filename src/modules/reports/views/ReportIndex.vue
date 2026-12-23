<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { reportYear } from '../../../router/modules/reports'
import AppIcon from '../../../shared/components/AppIcon.vue'
import TransactionDetailSheet from '../../transactions/components/detail/TransactionDetailSheet.vue'
import type { TransactionDraft, TransactionView } from '../../transactions/models/transaction'
import { useTransactionDetailStore } from '../../transactions/stores/use_transaction_detail_store'
import { useTransactionEditorStore } from '../../transactions/stores/use_transaction_editor_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import ReportCategoryDonut from '../components/ReportCategoryDonut.vue'
import ReportCategoryDrilldown from '../components/ReportCategoryDrilldown.vue'
import ReportCategoryRank from '../components/ReportCategoryRank.vue'
import ReportPeriodBar from '../components/ReportPeriodBar.vue'
import ReportSummaryCard from '../components/ReportSummaryCard.vue'
import ReportTrendChart from '../components/ReportTrendChart.vue'
import ReportYearCompare from '../components/ReportYearCompare.vue'
import { useReportWorkspace } from '../composables/use_report_workspace'

defineOptions({ name: 'ReportIndex' })

const store = useTransactionStore()
const route = useRoute()
const router = useRouter()
const yearDetail = computed(() => reportYear(route.query.year) !== null)
const detailStore = useTransactionDetailStore()
const editorStore = useTransactionEditorStore()
const { transactions, accounts, categories, loading, error } = storeToRefs(store)
const {
  selectedTransaction,
  saving: savingDetail,
  error: detailError,
} = storeToRefs(detailStore)

const {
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
} = useReportWorkspace(transactions)

watch(() => route.fullPath, () => {
  if (route.name !== 'Reports') return
  const year = reportYear(route.query.year) ?? reportYear(route.query.compare)
  if (year !== null) {
    setMode(yearDetail.value ? 'YEAR' : 'COMPARE', new Date(year, 0, 1))
    setFocus(route.query.focus === 'INCOME' ? 'INCOME' : 'EXPENSE')
  } else {
    setMode('MONTH', new Date())
  }
}, { immediate: true })

async function openYear(year: number): Promise<void> {
  // 将对比范围留在上一条历史记录中，系统返回键与页头返回行为一致。
  const query = { compare: period.value.key, focus: focus.value }
  await router.replace({ name: 'Reports', query })
  await router.push({ name: 'Reports', query: { ...query, year } })
}

const focusTotal = computed(() =>
  focus.value === 'EXPENSE' ? snapshot.value.summary.expense : snapshot.value.summary.income,
)

const previousLabel = computed(() => snapshot.value.previousPeriod?.label ?? '上期')
const displayAmount = (amount: number) => store.displayAmount(amount)

onMounted(() => {
  void store.initialize()
})

async function saveDetail(draft: TransactionDraft): Promise<void> {
  try {
    await detailStore.save(draft)
  } catch {
    // 错误由详情 Store 展示。
  }
}

async function deleteDetail(): Promise<void> {
  try {
    await detailStore.remove()
  } catch {
    // 错误由详情 Store 展示。
  }
}

function openFullEditor(transaction: TransactionView): void {
  detailStore.close()
  editorStore.openEdit(transaction)
}

function openDrilldownTransaction(transaction: TransactionView): void {
  closeCategory()
  detailStore.open(transaction)
}
</script>

<template>
  <div class="report-page">
    <nav v-if="!yearDetail" class="special-books" aria-label="专项账本">
      <RouterLink :to="{ name: 'GiftReport' }">
        <AppIcon name="gift" />人情随礼<span>›</span>
      </RouterLink>
      <RouterLink :to="{ name: 'LoanReport' }">
        <AppIcon name="loan" />个人借贷<span>›</span>
      </RouterLink>
    </nav>
    <ReportPeriodBar
      :year-detail="yearDetail"
      :focus="focus"
      :label="period.label"
      :mode="mode"
      @step="stepPeriod"
      @update:focus="setFocus"
      @update:mode="setMode"
    />

    <p v-if="error" class="form-error">{{ error }}</p>
    <div v-if="loading" class="loading-state"><span />正在汇总本地账本…</div>

    <template v-else>
      <ReportSummaryCard
        v-if="mode !== 'COMPARE'"
        :focus="focus"
        :previous-label="previousLabel"
        :summary="snapshot.summary"
      />

      <ReportYearCompare
        v-if="mode === 'COMPARE'"
        :focus="focus"
        :items="snapshot.yearCompare"
        @select="openYear"
      />

      <template v-else>
        <ReportTrendChart
          :accent="focus === 'INCOME' ? 'income' : 'expense'"
          :points="snapshot.trend"
        />
        <ReportCategoryDonut :items="snapshot.categories" :total="focusTotal" />
        <ReportCategoryRank :items="snapshot.categories" @select="openCategory" />
      </template>

    </template>

    <ReportCategoryDrilldown
      :category="selectedCategory"
      :display-amount="displayAmount"
      :open="Boolean(selectedCategoryId && selectedCategory)"
      :transactions="drilldownTransactions"
      @close="closeCategory"
      @select="openDrilldownTransaction"
    />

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
  </div>
</template>

<style scoped>
.report-page {
  display: grid;
  gap: 14px;
  padding-bottom: 12px;
  margin-top: 4px;
}

.special-books {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.special-books a {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 13px;
  border: 1px solid var(--line);
  border-radius: 15px;
  background: var(--surface);
  color: var(--text);
  font-size: .8rem;
  font-weight: 700;
  text-decoration: none;
}
.special-books svg { color: var(--primary); }
.special-books a:first-child svg { color: var(--danger); }
.special-books span { margin-left: auto; color: var(--muted); font-size: 1rem; }

.loading-state {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 36px 12px;
  color: var(--muted);
  font-size: 0.72rem;
}

.loading-state span {
  width: 28px;
  height: 28px;
  border: 2px solid var(--line);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.form-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(231, 79, 89, 0.08);
  color: var(--danger);
  font-size: 0.68rem;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
