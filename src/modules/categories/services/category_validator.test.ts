import { describe, expect, it } from 'vitest'
import type { CategoryEntity } from '../models/category'
import {
  assertCanDeleteCategory,
  validateCategoryDraft,
  validateCategoryUpdate,
} from './category_validator'

const categories: CategoryEntity[] = [
  {
    id: 'category:expense:food',
    parentId: null,
    name: '餐饮',
    flowType: 'EXPENSE',
    icon: '🍔',
    sortOrder: 0,
  },
  {
    id: 'category:expense:food:0',
    parentId: 'category:expense:food',
    name: '早午晚餐',
    flowType: 'EXPENSE',
    icon: '🍔',
    sortOrder: 0,
  },
]

describe('category_validator', () => {
  it('rejects duplicate primary names', () => {
    expect(() =>
      validateCategoryDraft(
        { name: '餐饮', icon: '🍜', flowType: 'EXPENSE' },
        categories,
      ),
    ).toThrow('已存在同名一级分类')
  })

  it('normalizes draft and accepts new subcategory', () => {
    const draft = {
      name: ' 夜宵外卖 ',
      icon: '',
      flowType: 'EXPENSE' as const,
      parentId: 'category:expense:food',
    }
    validateCategoryDraft(draft, categories)
    expect(draft.name).toBe('夜宵外卖')
    expect(draft.icon).toBe('🏷️')
  })

  it('rejects update to an existing sibling name', () => {
    expect(() =>
      validateCategoryUpdate(
        'category:expense:food:0',
        { name: '餐饮', icon: '🍔' },
        [
          ...categories,
          {
            id: 'category:expense:food:1',
            parentId: 'category:expense:food',
            name: '水果零食',
            flowType: 'EXPENSE',
            icon: '🍔',
            sortOrder: 1,
          },
        ],
      ),
    ).not.toThrow()

    expect(() =>
      validateCategoryUpdate(
        'category:expense:food:1',
        { name: '早午晚餐', icon: '🍔' },
        [
          ...categories,
          {
            id: 'category:expense:food:1',
            parentId: 'category:expense:food',
            name: '水果零食',
            flowType: 'EXPENSE',
            icon: '🍔',
            sortOrder: 1,
          },
        ],
      ),
    ).toThrow('已存在同名子分类')
  })

  it('blocks delete when transactions still use the category', () => {
    expect(() =>
      assertCanDeleteCategory(categories[0]!, categories, 3),
    ).toThrow('仍有 3 笔流水')
  })
})
