import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import { CATEGORY_SCHEMA_SQL } from '../database/schema'
import type {
  CategoryDraft,
  CategoryEntity,
  CategoryFlowType,
  CategoryUpdateDraft,
} from '../models/category'
import type { CategoryRepository } from './category_repository'

export class SqliteCategoryRepository implements CategoryRepository {
  private readonly session: SharedSqliteSession

  constructor(locateWasm?: () => string) {
    this.session = SharedSqliteSession.getInstance(locateWasm)
    this.session.registerBootstrapper((database) => this.bootstrap(database))
  }

  async initialize(): Promise<void> {
    await this.session.initialize()
  }

  async listCategories(): Promise<CategoryEntity[]> {
    const rows = this.getDatabase().query<{
      id: string
      parent_id: string | null
      name: string
      flow_type: CategoryFlowType
      icon: string | null
      sort_order: number
    }>(
      `SELECT id, parent_id, name, flow_type, icon, sort_order
       FROM categories
       WHERE is_deleted = 0
       ORDER BY flow_type, parent_id IS NOT NULL, sort_order, name`,
    )
    return rows.map((row) => ({
      id: row.id,
      parentId: row.parent_id,
      name: row.name,
      flowType: row.flow_type,
      icon: row.icon ?? '🏷️',
      sortOrder: row.sort_order,
    }))
  }

  async createCategory(draft: CategoryDraft): Promise<string> {
    const parentId = draft.parentId ?? null
    const siblings = (await this.listCategories()).filter(
      (item) => item.flowType === draft.flowType && item.parentId === parentId,
    )
    const sortOrder = siblings.length === 0
      ? 0
      : Math.max(...siblings.map((item) => item.sortOrder)) + 1
    const id = parentId
      ? `category:custom:${crypto.randomUUID()}`
      : `category:custom:${draft.flowType.toLowerCase()}:${crypto.randomUUID()}`
    const now = Date.now()
    this.getDatabase().run(
      `INSERT INTO categories (
        id, parent_id, name, flow_type, icon, sort_order,
        created_at, updated_at, version, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      [
        id,
        parentId,
        draft.name.trim(),
        draft.flowType,
        draft.icon.trim() || '🏷️',
        sortOrder,
        now,
        now,
      ],
    )
    await this.persist()
    return id
  }

  async updateCategory(id: string, draft: CategoryUpdateDraft): Promise<void> {
    this.getDatabase().run(
      `UPDATE categories
       SET name = ?, icon = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [draft.name.trim(), draft.icon.trim() || '🏷️', Date.now(), id],
    )
    // 一级分类改图标时同步子分类展示图标
    this.getDatabase().run(
      `UPDATE categories
       SET icon = ?, updated_at = ?, version = version + 1
       WHERE parent_id = ? AND is_deleted = 0`,
      [draft.icon.trim() || '🏷️', Date.now(), id],
    )
    await this.persist()
  }

  async deleteCategory(id: string): Promise<void> {
    const now = Date.now()
    const usage = await this.countTransactionsUsing([id, ...this.listChildIds(id)])
    if (usage > 0) {
      throw new Error(`该分类或其子分类仍有 ${usage} 笔流水，请先改分类后再删除`)
    }
    this.getDatabase().transaction(() => {
      this.getDatabase().run(
        `UPDATE categories
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE id = ? AND is_deleted = 0`,
        [now, id],
      )
      this.getDatabase().run(
        `UPDATE categories
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE parent_id = ? AND is_deleted = 0`,
        [now, id],
      )
    })
    await this.persist()
  }

  async reorderCategories(
    orderedIds: string[],
    flowType: CategoryFlowType,
    parentId: string | null,
  ): Promise<void> {
    if (orderedIds.length === 0) return
    const now = Date.now()
    this.getDatabase().transaction(() => {
      orderedIds.forEach((id, index) => {
        this.getDatabase().run(
          `UPDATE categories
           SET sort_order = ?, updated_at = ?, version = version + 1
           WHERE id = ?
             AND flow_type = ?
             AND is_deleted = 0
             AND (
               (? IS NULL AND parent_id IS NULL)
               OR parent_id = ?
             )`,
          [index, now, id, flowType, parentId, parentId],
        )
      })
    })
    await this.persist()
  }

  async countTransactionsUsing(categoryIds: string[]): Promise<number> {
    if (categoryIds.length === 0) return 0
    const placeholders = categoryIds.map(() => '?').join(', ')
    return (
      this.getDatabase().scalar<number>(
        `SELECT COUNT(*) AS value
         FROM transactions
         WHERE is_deleted = 0 AND category_id IN (${placeholders})`,
        categoryIds,
      ) ?? 0
    )
  }

  private listChildIds(parentId: string): string[] {
    return this.getDatabase()
      .query<{ id: string }>(
        `SELECT id FROM categories WHERE parent_id = ? AND is_deleted = 0`,
        [parentId],
      )
      .map((row) => row.id)
  }

  private bootstrap(database: SqliteDatabase): boolean {
    database.execute(`
      CREATE TABLE IF NOT EXISTS user_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `)
    database.execute(CATEGORY_SCHEMA_SQL)
    return false
  }

  private getDatabase(): SqliteDatabase {
    return this.session.getDatabase()
  }

  private async persist(): Promise<void> {
    await this.session.persist()
  }
}
