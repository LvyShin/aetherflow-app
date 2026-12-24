import { computed, reactive, ref, watch, type Ref } from 'vue'
import type { AccountEntity } from '../../accounts/models/account'
import type { CategoryEntity } from '../../categories/models/category'
import { getChildCategories, getPrimaryCategories } from '../../categories/utils/category_tree'
import { centsToYuan, normalizeCents, yuanToCents } from '../../../shared/utils/money'
import type { TransactionDraft, TransactionView } from '../models/transaction'
import { expenseLink } from '../../vehicle/services/vehicle_expense'

export type DetailEditingField = 'amount' | 'merchant' | 'remark' | 'category' | 'account' | null

interface DetailFormOptions {
  transaction: Ref<TransactionView>
  accounts: Ref<AccountEntity[]>
  categories: Ref<CategoryEntity[]>
}

export function useTransactionDetailForm(options: DetailFormOptions) {
  const editingField = ref<DetailEditingField>(null)
  const amountYuan = ref(0)
  const syncToVehicle = ref(false)
  const draft = reactive<TransactionDraft>({
    accountId: '',
    categoryId: '',
    amount: 0,
    flowType: 'EXPENSE',
    transactedAt: 0,
    merchant: '',
    remark: '',
    sourceTag: '',
  })

  const primaryCategories = computed(() =>
    getPrimaryCategories(options.categories.value, draft.flowType),
  )
  const selectedCategory = computed(() =>
    options.categories.value.find((category) => category.id === draft.categoryId),
  )
  const selectedPrimaryId = computed(() =>
    selectedCategory.value?.parentId ?? selectedCategory.value?.id ?? '',
  )
  const subcategories = computed(() =>
    selectedPrimaryId.value ? getChildCategories(options.categories.value, selectedPrimaryId.value) : [],
  )
  const dateText = computed(() => formatDateTime(options.transaction.value.transactedAt))
  const sign = computed(() => (options.transaction.value.flowType === 'INCOME' ? '+' : '-'))

  watch(
    () => options.transaction.value,
    (transaction) => {
      Object.assign(draft, toDraft(transaction))
      amountYuan.value = centsToYuan(transaction.amount)
      syncToVehicle.value = transaction.isVehicleExpense
      editingField.value = null
    },
    { immediate: true },
  )

  function selectPrimary(primaryId: string): void {
    draft.categoryId =
      getChildCategories(options.categories.value, primaryId)[0]?.id ?? primaryId
  }

  function buildDraft(): TransactionDraft {
    const account = options.accounts.value.find((candidate) => candidate.id === draft.accountId)
    // 金额编辑框绑定的是元；其它字段编辑时仍使用草稿中的分。
    const amount =
      editingField.value === 'amount'
        ? Math.max(1, normalizeCents(yuanToCents(amountYuan.value)))
        : Math.max(1, normalizeCents(Number(draft.amount)))
    draft.amount = amount
    return {
      ...draft,
      ...expenseLink(
        selectedPrimaryId.value,
        draft.vehicleId ?? null,
        options.transaction.value,
        syncToVehicle.value,
        draft.categoryId,
        selectedCategory.value?.name ?? '',
      ),
      amount,
      sourceTag: account?.name ?? draft.sourceTag,
    }
  }

  return {
    editingField,
    draft,
    amountYuan,
    syncToVehicle,
    primaryCategories,
    subcategories,
    selectedPrimaryId,
    selectedCategory,
    dateText,
    sign,
    selectPrimary,
    buildDraft,
  }
}

function toDraft(transaction: TransactionView): TransactionDraft {
  return {
    accountId: transaction.accountId,
    categoryId: transaction.categoryId,
    amount: transaction.amount,
    flowType: transaction.flowType === 'INCOME' ? 'INCOME' : 'EXPENSE',
    transactedAt: transaction.transactedAt,
    merchant: transaction.merchant,
    remark: transaction.remark,
    sourceTag: transaction.sourceTag,
    isVehicleExpense: transaction.isVehicleExpense,
    vehicleId: transaction.vehicleId,
  }
}

function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
