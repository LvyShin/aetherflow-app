import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AccountEntity } from '../../accounts/models/account'
import type { CategoryEntity } from '../../categories/models/category'
import type {
  TransactionDraft,
  TransactionImportResult,
  TransactionView,
} from '../models/transaction'
import { SqliteTransactionRepository } from '../repositories/sqlite_transaction_repository'
import type { ReconciliationBatch, ReconciliationReview } from '../services/reconciliation'
import { formatCents } from '../../../shared/utils/money'
import { useLocalDay } from '../../../shared/composables/use_local_day'
import {
  calculateTransactionTotals,
  groupTransactionsByDay,
} from '../services/transaction_aggregator'

const repository = new SqliteTransactionRepository()

export const useTransactionStore = defineStore('transactions', () => {
  const transactions = ref<TransactionView[]>([])
  const accounts = ref<AccountEntity[]>([])
  const categories = ref<CategoryEntity[]>([])
  const selectedAccountId = ref('ALL')
  const privacyMode = ref(false)
  const loading = ref(false)
  const error = ref('')
  let initialized = false
  let initializing: Promise<void> | undefined

  const { today } = useLocalDay()

  const filteredTransactions = computed(() => {
    if (selectedAccountId.value === 'ALL') return transactions.value
    return transactions.value.filter((transaction) => transaction.accountId === selectedAccountId.value)
  })

  const groupedTransactions = computed(() =>
    groupTransactionsByDay(filteredTransactions.value, new Date(today.value)),
  )
  const todayTotals = computed(() => {
    const start = new Date(today.value)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    return calculateTransactionTotals(transactions.value, start, end)
  })
  const monthTotals = computed(() => {
    const date = new Date(today.value)
    const start = new Date(date.getFullYear(), date.getMonth(), 1)
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 1)
    return calculateTransactionTotals(transactions.value, start, end)
  })

  async function initialize(): Promise<void> {
    // 冷启动时账单、车主和自动对账可能同时请求初始化，均等待同一份 SQLite 快照就绪。
    if (initializing) return initializing
    if (initialized || loading.value) return
    initializing = loadLedger()
    try {
      await initializing
    } finally {
      initializing = undefined
    }
  }

  async function loadLedger(): Promise<void> {
    loading.value = true
    error.value = ''
    try {
      await repository.initialize()
      const [loadedTransactions, loadedAccounts, loadedCategories] = await Promise.all([
        repository.listTransactions(),
        repository.listAccounts(),
        repository.listCategories(),
      ])
      transactions.value = loadedTransactions
      accounts.value = loadedAccounts
      categories.value = loadedCategories
      initialized = true
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '本地账本初始化失败'
    } finally {
      loading.value = false
    }
  }

  async function refreshTransactions(): Promise<void> {
    transactions.value = await repository.listTransactions()
  }

  async function reloadCategories(): Promise<void> {
    await ensureReady()
    categories.value = await repository.listCategories()
  }

  async function createTransaction(draft: TransactionDraft, loanId?: string): Promise<string> {
    const id = await repository.createTransaction(draft, loanId)
    await refreshTransactions()
    return id
  }

  async function setRepaymentLoan(id: string, loanId: string | null): Promise<void> {
    await repository.setRepaymentLoan(id, loanId)
    await refreshTransactions()
  }

  async function setGiftReturned(id: string, returned: boolean): Promise<void> {
    await repository.setGiftReturned(id, returned)
    await refreshTransactions()
  }

  async function updateTransaction(id: string, draft: TransactionDraft): Promise<void> {
    await repository.updateTransaction(id, draft)
    await refreshTransactions()
  }

  async function importTransactions(
    drafts: TransactionDraft[],
    batchId: string,
  ): Promise<TransactionImportResult> {
    const result = await repository.importTransactions(drafts, batchId)
    await refreshTransactions()
    return result
  }

  async function reviewPayments(batch: ReconciliationBatch): Promise<ReconciliationReview> {
    await ensureReady()
    return repository.reviewPayments(batch)
  }

  async function commitReview(review: ReconciliationReview, selected: string[]): Promise<TransactionImportResult> {
    await ensureReady()
    const result = await repository.commitReview(review, selected)
    await refreshTransactions()
    return result
  }

  async function deleteTransaction(id: string): Promise<void> {
    await repository.deleteTransaction(id)
    await refreshTransactions()
  }

  async function deleteTransactions(ids: string[]): Promise<number> {
    const deleted = await repository.deleteTransactions(ids)
    await refreshTransactions()
    return deleted
  }

  function setAccountFilter(accountId: string): void {
    selectedAccountId.value = accountId
  }

  function togglePrivacy(): void {
    privacyMode.value = !privacyMode.value
  }

  function displayAmount(amountCents: number): string {
    if (privacyMode.value) return '****'
    return formatCents(amountCents)
  }

  async function exportBackup(): Promise<Uint8Array> {
    await ensureReady()
    return repository.exportSnapshot()
  }

  async function restoreBackup(snapshot: Uint8Array): Promise<void> {
    loading.value = true
    error.value = ''
    try {
      await repository.restoreSnapshot(snapshot)
      initialized = true
      const [loadedTransactions, loadedAccounts, loadedCategories] = await Promise.all([
        repository.listTransactions(),
        repository.listAccounts(),
        repository.listCategories(),
      ])
      transactions.value = loadedTransactions
      accounts.value = loadedAccounts
      categories.value = loadedCategories
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '备份恢复失败'
      throw reason instanceof Error ? reason : new Error(error.value)
    } finally {
      loading.value = false
    }
  }

  async function exportLedgerJson(): Promise<string> {
    await ensureReady()
    return repository.exportLedgerJson()
  }

  async function ensureReady(): Promise<void> {
    if (!initialized) await initialize()
    if (!initialized) throw new Error(error.value || '本地账本尚未就绪')
  }

  return {
    transactions,
    accounts,
    categories,
    selectedAccountId,
    privacyMode,
    loading,
    error,
    filteredTransactions,
    groupedTransactions,
    todayTotals,
    monthTotals,
    initialize,
    createTransaction,
    setRepaymentLoan,
    setGiftReturned,
    updateTransaction,
    importTransactions,
    reviewPayments,
    commitReview,
    deleteTransaction,
    deleteTransactions,
    reloadCategories,
    setAccountFilter,
    togglePrivacy,
    displayAmount,
    exportBackup,
    restoreBackup,
    exportLedgerJson,
  }
})
