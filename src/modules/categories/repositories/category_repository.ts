import type {
  CategoryDraft,
  CategoryEntity,
  CategoryFlowType,
  CategoryUpdateDraft,
} from '../models/category'

export interface CategoryRepository {
  initialize(): Promise<void>
  listCategories(): Promise<CategoryEntity[]>
  createCategory(draft: CategoryDraft): Promise<string>
  updateCategory(id: string, draft: CategoryUpdateDraft): Promise<void>
  deleteCategory(id: string): Promise<void>
  reorderCategories(orderedIds: string[], flowType: CategoryFlowType, parentId: string | null): Promise<void>
  countTransactionsUsing(categoryIds: string[]): Promise<number>
}
