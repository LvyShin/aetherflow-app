import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { SqliteTransactionRepository } from '../../transactions/repositories/sqlite_transaction_repository'
import { SqliteCategoryRepository } from './sqlite_category_repository'

describe('SqliteCategoryRepository', () => {
  beforeEach(() => {
    SharedSqliteSession.resetForTests()
  })

  it('creates primary/sub categories, reorders, and blocks delete when used', async () => {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const transactionRepository = new SqliteTransactionRepository(() => wasmPath)
    const categoryRepository = new SqliteCategoryRepository(() => wasmPath)
    await transactionRepository.initialize()
    await categoryRepository.initialize()

    const primaryId = await categoryRepository.createCategory({
      name: '宠物乐园',
      icon: '🐱',
      flowType: 'EXPENSE',
    })
    const childId = await categoryRepository.createCategory({
      name: '猫粮',
      icon: '🐱',
      flowType: 'EXPENSE',
      parentId: primaryId,
    })

    let categories = await categoryRepository.listCategories()
    const primaries = categories.filter(
      (item) => item.flowType === 'EXPENSE' && item.parentId === null,
    )
    const primaryIds = primaries.map((item) => item.id)
    const reordered = [primaryId, ...primaryIds.filter((id) => id !== primaryId)]
    await categoryRepository.reorderCategories(reordered, 'EXPENSE', null)

    categories = await categoryRepository.listCategories()
    expect(categories.find((item) => item.id === primaryId)?.sortOrder).toBe(0)
    expect(categories.find((item) => item.id === childId)?.name).toBe('猫粮')

    await transactionRepository.createTransaction({
      accountId: 'account:wechat',
      categoryId: childId,
      amount: 9900,
      flowType: 'EXPENSE',
      transactedAt: Date.now(),
      merchant: '宠物店',
      remark: '',
      sourceTag: '手动记账',
    })

    await expect(categoryRepository.deleteCategory(primaryId)).rejects.toThrow('仍有')
  })
})
