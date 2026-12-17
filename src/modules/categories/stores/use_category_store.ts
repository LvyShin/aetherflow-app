import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type {
  CategoryDraft,
  CategoryEntity,
  CategoryFlowType,
  CategoryUpdateDraft,
} from '../models/category'
import { SqliteCategoryRepository } from '../repositories/sqlite_category_repository'
import {
  assertCanDeleteCategory,
  validateCategoryDraft,
  validateCategoryUpdate,
} from '../services/category_validator'
import { getChildCategories, getPrimaryCategories } from '../utils/category_tree'

const repository = new SqliteCategoryRepository()

export const useCategoryStore = defineStore('categories', () => {
  const transactionStore = useTransactionStore()
  const categories = ref<CategoryEntity[]>([])
  const loading = ref(false)
  const error = ref('')
  let initialized = false

  const expensePrimaries = computed(() => getPrimaryCategories(categories.value, 'EXPENSE'))
  const incomePrimaries = computed(() => getPrimaryCategories(categories.value, 'INCOME'))

  async function initialize(): Promise<void> {
    if (initialized || loading.value) return
    loading.value = true
    error.value = ''
    try {
      await transactionStore.initialize()
      await repository.initialize()
      categories.value = await repository.listCategories()
      initialized = true
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '分类模块初始化失败'
    } finally {
      loading.value = false
    }
  }

  async function refresh(): Promise<void> {
    categories.value = await repository.listCategories()
    await transactionStore.reloadCategories()
  }

  function childrenOf(parentId: string): CategoryEntity[] {
    return getChildCategories(categories.value, parentId)
  }

  async function createCategory(draft: CategoryDraft): Promise<string> {
    const nextDraft = { ...draft }
    validateCategoryDraft(nextDraft, categories.value)
    const id = await repository.createCategory(nextDraft)
    await refresh()
    return id
  }

  async function updateCategory(id: string, draft: CategoryUpdateDraft): Promise<void> {
    const nextDraft = { ...draft }
    validateCategoryUpdate(id, nextDraft, categories.value)
    await repository.updateCategory(id, nextDraft)
    await refresh()
  }

  async function deleteCategory(id: string): Promise<void> {
    const category = categories.value.find((item) => item.id === id)
    if (!category) throw new Error('分类不存在')
    const relatedIds = [
      id,
      ...categories.value.filter((item) => item.parentId === id).map((item) => item.id),
    ]
    const usage = await repository.countTransactionsUsing(relatedIds)
    assertCanDeleteCategory(category, categories.value, usage)
    await repository.deleteCategory(id)
    await refresh()
  }

  async function reorderPrimaries(
    flowType: CategoryFlowType,
    orderedIds: string[],
  ): Promise<void> {
    await repository.reorderCategories(orderedIds, flowType, null)
    await refresh()
  }

  async function reorderChildren(parentId: string, orderedIds: string[]): Promise<void> {
    const parent = categories.value.find((item) => item.id === parentId)
    if (!parent) throw new Error('一级分类不存在')
    await repository.reorderCategories(orderedIds, parent.flowType, parentId)
    await refresh()
  }

  return {
    categories,
    expensePrimaries,
    incomePrimaries,
    loading,
    error,
    initialize,
    refresh,
    childrenOf,
    createCategory,
    updateCategory,
    deleteCategory,
    reorderPrimaries,
    reorderChildren,
  }
})
