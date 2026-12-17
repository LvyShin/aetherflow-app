import type { CategoryDraft, CategoryEntity, CategoryUpdateDraft } from '../models/category'

export function validateCategoryDraft(
  draft: CategoryDraft,
  categories: CategoryEntity[],
): void {
  const name = draft.name.trim()
  if (!name) throw new Error('分类名称不能为空')
  if (name.length > 20) throw new Error('分类名称最多 20 个字')
  const icon = draft.icon.trim() || '🏷️'
  if (icon.length > 8) throw new Error('图标过长')

  const parentId = draft.parentId ?? null
  if (parentId) {
    const parent = categories.find((item) => item.id === parentId && !item.parentId)
    if (!parent) throw new Error('一级分类不存在')
    if (parent.flowType !== draft.flowType) throw new Error('子分类收支类型必须与父分类一致')
  }

  const duplicate = categories.find(
    (item) =>
      item.flowType === draft.flowType &&
      item.parentId === parentId &&
      item.name === name,
  )
  if (duplicate) throw new Error(parentId ? '已存在同名子分类' : '已存在同名一级分类')

  draft.name = name
  draft.icon = icon
}

export function validateCategoryUpdate(
  id: string,
  draft: CategoryUpdateDraft,
  categories: CategoryEntity[],
): void {
  const current = categories.find((item) => item.id === id)
  if (!current) throw new Error('分类不存在')

  const name = draft.name.trim()
  if (!name) throw new Error('分类名称不能为空')
  if (name.length > 20) throw new Error('分类名称最多 20 个字')
  const icon = draft.icon.trim() || current.icon || '🏷️'

  const duplicate = categories.find(
    (item) =>
      item.id !== id &&
      item.flowType === current.flowType &&
      item.parentId === current.parentId &&
      item.name === name,
  )
  if (duplicate) throw new Error(current.parentId ? '已存在同名子分类' : '已存在同名一级分类')

  draft.name = name
  draft.icon = icon
}

export function assertCanDeleteCategory(
  category: CategoryEntity,
  categories: CategoryEntity[],
  usageCount: number,
): void {
  if (usageCount > 0) {
    throw new Error(`该分类或其子分类仍有 ${usageCount} 笔流水，请先改分类后再删除`)
  }
  if (!category.parentId) {
    const children = categories.filter((item) => item.parentId === category.id)
    if (children.length > 0) {
      // 有子分类但未占用流水时允许级联软删，由仓储处理
      return
    }
  }
}
