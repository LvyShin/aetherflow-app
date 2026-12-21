import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import { yuanToCents } from '../../../shared/utils/money'
import { ACCOUNT_SCHEMA_SQL } from '../../accounts/database/schema'
import type { AccountEntity } from '../../accounts/models/account'
import { CATEGORY_SCHEMA_SQL } from '../../categories/database/schema'
import type { CategoryEntity } from '../../categories/models/category'
import { guessBillCategory } from '../../categories/services/category_guesser'
import { TransactionSeedService } from '../database/seed_service'
import {
  TRANSACTION_IMPORT_SCHEMA_SQL,
  TRANSACTION_SCHEMA_SQL,
} from '../database/schema'
import type {
  TransactionDraft,
  TransactionImportResult,
  TransactionView,
} from '../models/transaction'
import { normalizeTransactionDraft } from '../services/transaction_validator'
import {
  comparePayments, confirmedDrafts, REVIEW_WINDOW_MS,
  type LedgerEvidence, type ReconciliationBatch, type ReconciliationReview,
} from '../services/reconciliation'
import { findPaymentMatch, recordPaymentReceipt } from './payment_receipts'
import { checkLoanEdit, checkRepayment, isGiftTransaction } from './loan_links'
import type { TransactionRepository } from './transaction_repository'
import { mapTransactionRow, type TransactionRow } from './transaction_row_mapper'

const TRANSACTION_SELECT_SQL = `
  SELECT
    t.id,
    t.account_id,
    t.category_id,
    t.amount,
    t.flow_type,
    t.transacted_at,
    t.merchant,
    t.remark,
    t.source_tag,
    t.is_vehicle_expense,
    t.vehicle_id,
    t.external_id,
    t.import_batch_id,
    t.loan_id,
    t.gift_returned,
    t.created_at,
    t.updated_at,
    t.version,
    a.name AS account_name,
    COALESCE(p.name, c.name) AS category_name,
    c.icon AS category_icon,
    COALESCE(p.id, c.id) AS primary_category_id,
    COALESCE(p.name, c.name) AS primary_category_name,
    CASE WHEN c.parent_id IS NOT NULL THEN c.name ELSE '' END AS subcategory_name
  FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories p ON p.id = c.parent_id
`

export class SqliteTransactionRepository implements TransactionRepository {
  private readonly session: SharedSqliteSession

  constructor(locateWasm?: () => string) {
    this.session = SharedSqliteSession.getInstance(locateWasm)
    this.session.registerBootstrapper((database) => this.bootstrap(database))
  }

  async initialize(): Promise<void> {
    await this.session.initialize()
  }

  async listAccounts(): Promise<AccountEntity[]> {
    const rows = this.getDatabase().query<{
      id: string
      name: string
      type: AccountEntity['type']
      sort_order: number
    }>(
      `SELECT id, name, type, sort_order
       FROM accounts
       WHERE is_deleted = 0
       ORDER BY sort_order, name`,
    )
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      sortOrder: row.sort_order,
    }))
  }

  async listCategories(): Promise<CategoryEntity[]> {
    const rows = this.getDatabase().query<{
      id: string
      parent_id: string | null
      name: string
      flow_type: 'EXPENSE' | 'INCOME'
      icon: string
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
      icon: row.icon,
      sortOrder: row.sort_order,
    }))
  }

  async listTransactions(): Promise<TransactionView[]> {
    const rows = this.getDatabase().query<TransactionRow>(`
      ${TRANSACTION_SELECT_SQL}
      WHERE t.is_deleted = 0
      ORDER BY t.transacted_at DESC, t.created_at DESC
    `)
    return rows.map(mapTransactionRow)
  }

  async createTransaction(draft: TransactionDraft, loanId?: string): Promise<string> {
    const transaction = normalizeTransactionDraft(draft)
    if (loanId) checkRepayment(this.getDatabase(), loanId, transaction)
    if (transaction.giftReturned && !isGiftTransaction(this.getDatabase(), transaction)) {
      throw new Error('仅随礼流水可标记还礼')
    }
    const now = Date.now()
    const id = crypto.randomUUID()
    this.getDatabase().run(
      `INSERT INTO transactions (
        id, account_id, category_id, amount, flow_type, transacted_at,
        merchant, remark, source_tag, is_vehicle_expense, vehicle_id,
        external_id, import_batch_id, loan_id, gift_returned, created_at, updated_at, version, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      [
        id,
        transaction.accountId,
        transaction.categoryId,
        transaction.amount,
        transaction.flowType,
        transaction.transactedAt,
        transaction.merchant,
        transaction.remark,
        transaction.sourceTag,
        transaction.isVehicleExpense ? 1 : 0,
        transaction.vehicleId ?? null,
        transaction.externalId ?? null,
        transaction.importBatchId ?? null,
        loanId || null,
        transaction.giftReturned ? 1 : 0,
        now,
        now,
      ],
    )
    await this.persist()
    return id
  }

  async setRepaymentLoan(id: string, loanId: string | null): Promise<void> {
    const db = this.getDatabase()
    if (loanId !== null) checkRepayment(db, loanId, id)
    db.run(
      `UPDATE transactions SET loan_id = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`, [loanId, Date.now(), id],
    )
    await this.persist()
  }

  async setGiftReturned(id: string, returned: boolean): Promise<void> {
    const db = this.getDatabase()
    if (!isGiftTransaction(db, id)) throw new Error('仅随礼流水可标记还礼')
    db.run(
      `UPDATE transactions SET gift_returned = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`, [returned ? 1 : 0, Date.now(), id],
    )
    await this.persist()
  }

  async importTransactions(
    drafts: TransactionDraft[],
    batchId: string,
  ): Promise<TransactionImportResult> {
    return this.writeTransactions(drafts, batchId)
  }

  reviewPayments(batch: ReconciliationBatch): ReconciliationReview {
    // 编辑可能将流水移出三天窗口。指纹与同渠道单号必须全库复核，包含已删除流水。
    // 使用 JSON 数组绑定，避免大账单超过 SQLite 参数上限。
    const fingerprints = batch.drafts.map(draft => draft.externalId)
    const references = batch.drafts.map(draft => draft.paymentReceipt?.reference).filter(Boolean)
    const evidence = this.getDatabase().query<LedgerEvidence>(
      `WITH fingerprints AS (SELECT value FROM json_each(?)),
            candidates AS (
              SELECT id FROM transactions WHERE transacted_at BETWEEN ? AND ?
              UNION SELECT id FROM transactions WHERE external_id IN (SELECT value FROM fingerprints)
              UNION SELECT transaction_id FROM payment_receipts WHERE fingerprint IN (SELECT value FROM fingerprints)
              UNION SELECT transaction_id FROM payment_receipts
                     WHERE channel = ? AND reference_hash IN (SELECT value FROM json_each(?))
            )
       SELECT t.id, t.version, t.amount, t.flow_type AS flowType, t.transacted_at AS transactedAt,
              t.account_id AS accountId, COALESCE(t.merchant, '') AS merchant,
              COALESCE(t.source_tag, '') AS sourceTag,
              t.external_id AS externalId, t.is_deleted AS deleted,
              r.fingerprint, r.reference_hash AS reference, r.channel
         FROM transactions t LEFT JOIN payment_receipts r ON r.transaction_id = t.id
        WHERE t.id IN (SELECT id FROM candidates)
        ORDER BY t.transacted_at DESC, t.id, r.channel`,
      [JSON.stringify(fingerprints), batch.start - REVIEW_WINDOW_MS, batch.end + REVIEW_WINDOW_MS,
        batch.channel, JSON.stringify(references)],
    )
    return comparePayments(batch, evidence)
  }

  commitReview(review: ReconciliationReview, selected: string[]): Promise<TransactionImportResult> {
    // 复核到 SQLite 写事务之间不能 await，避免与实时通知交错入账。
    const drafts = confirmedDrafts(review, this.reviewPayments(review.batch), selected)
    return this.writeTransactions(drafts, review.batch.id, true)
  }

  private async writeTransactions(
    drafts: TransactionDraft[], batchId: string, reviewed = false,
  ): Promise<TransactionImportResult> {
    if (drafts.length === 0) return { inserted: 0, duplicates: 0, batchId }
    const normalized = drafts.map(normalizeTransactionDraft)
    const externalIds = normalized
      .map((transaction) => transaction.externalId)
      .filter((externalId): externalId is string => Boolean(externalId))
    const existing = this.findExistingExternalIds(externalIds)
    const seen = new Set<string>()
    let inserted = 0

    this.getDatabase().transaction(() => {
      for (const transaction of normalized) {
        const externalId = transaction.externalId ?? null
        if (externalId && (existing.has(externalId) || seen.has(externalId))) continue
        if (externalId) seen.add(externalId)
        const match = findPaymentMatch(this.getDatabase(), transaction, reviewed)
        if (match) {
          recordPaymentReceipt(this.getDatabase(), match, transaction)
          continue
        }
        const transactionId = crypto.randomUUID()
        const now = Date.now()
        this.getDatabase().run(
          `INSERT INTO transactions (
            id, account_id, category_id, amount, flow_type, transacted_at,
            merchant, remark, source_tag, is_vehicle_expense, vehicle_id,
            external_id, import_batch_id, created_at, updated_at, version, is_deleted
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
          [
            transactionId,
            transaction.accountId,
            transaction.categoryId,
            transaction.amount,
            transaction.flowType,
            transaction.transactedAt,
            transaction.merchant,
            transaction.remark,
            transaction.sourceTag,
            transaction.isVehicleExpense ? 1 : 0,
            transaction.vehicleId ?? null,
            externalId,
            transaction.importBatchId ?? batchId,
            now,
            now,
          ],
        )
        recordPaymentReceipt(this.getDatabase(), transactionId, transaction)
        inserted += 1
      }
    })
    await this.persist()
    return { inserted, duplicates: normalized.length - inserted, batchId }
  }

  async updateTransaction(id: string, draft: TransactionDraft): Promise<void> {
    const transaction = normalizeTransactionDraft(draft)
    checkLoanEdit(this.getDatabase(), id, transaction)
    // 普通编辑保留原标签；改为非随礼或收送方向变化时清除。
    const giftFlow = isGiftTransaction(this.getDatabase(), transaction) ? transaction.flowType : null
    this.getDatabase().run(
      `UPDATE transactions
       SET account_id = ?, category_id = ?, amount = ?, flow_type = ?,
           transacted_at = ?, merchant = ?, remark = ?, source_tag = ?,
           gift_returned = CASE WHEN flow_type = ? THEN gift_returned ELSE 0 END,
           is_vehicle_expense = ?, vehicle_id = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [
        transaction.accountId,
        transaction.categoryId,
        transaction.amount,
        transaction.flowType,
        transaction.transactedAt,
        transaction.merchant,
        transaction.remark,
        transaction.sourceTag,
        giftFlow,
        transaction.isVehicleExpense ? 1 : 0,
        transaction.vehicleId ?? null,
        Date.now(),
        id,
      ],
    )
    await this.persist()
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.deleteTransactions([id])
  }

  async deleteTransactions(ids: string[]): Promise<number> {
    const uniqueIds = [...new Set(ids)].filter(Boolean)
    if (uniqueIds.length === 0) return 0
    const placeholders = uniqueIds.map(() => '?').join(', ')
    const linked = this.getDatabase().query<{ id: string }>(
      `SELECT id FROM transactions WHERE is_deleted = 0 AND loan_id IN (${placeholders})`, uniqueIds,
    )
    const deleting = new Set(uniqueIds)
    if (linked.some((row) => !deleting.has(row.id))) {
      throw new Error('该借款仍有还款记录，请先在个人借贷中解除关联或同时删除相关流水')
    }
    const before = this.getDatabase().scalar<number>(
      `SELECT COUNT(*) AS value FROM transactions
       WHERE is_deleted = 0 AND id IN (${placeholders})`,
      uniqueIds,
    ) ?? 0
    this.getDatabase().run(
      `UPDATE transactions
       SET is_deleted = 1, updated_at = ?, version = version + 1
       WHERE is_deleted = 0 AND id IN (${placeholders})`,
      [Date.now(), ...uniqueIds],
    )
    await this.persist()
    return before
  }

  async exportSnapshot(): Promise<Uint8Array> {
    return this.session.exportSnapshot()
  }

  async restoreSnapshot(snapshot: Uint8Array): Promise<void> {
    await this.session.replaceSnapshot(snapshot)
  }

  async exportLedgerJson(): Promise<string> {
    const accounts = await this.listAccounts()
    const categories = await this.listCategories()
    const transactions = await this.listTransactions()
    const settings = this.getDatabase().query<{
      setting_key: string
      setting_value: string
      updated_at: number
    }>(`SELECT setting_key, setting_value, updated_at FROM user_settings ORDER BY setting_key`)

    return JSON.stringify(
      {
        format: 'aetherflow-ledger',
        version: 1,
        amountUnit: 'cents',
        exportedAt: new Date().toISOString(),
        accounts,
        categories,
        transactions,
        settings: settings.map((row) => ({
          key: row.setting_key,
          value: row.setting_value,
          updatedAt: row.updated_at,
        })),
      },
      null,
      2,
    )
  }

  private bootstrap(database: SqliteDatabase): boolean {
    database.execute(ACCOUNT_SCHEMA_SQL)
    database.execute(CATEGORY_SCHEMA_SQL)
    database.execute(TRANSACTION_SCHEMA_SQL)
    const migrated = this.ensureTransactionColumns(database)
    database.execute(TRANSACTION_IMPORT_SCHEMA_SQL)
    const seeded = new TransactionSeedService(database).seed()
    const cleanedLegacyDemo = this.cleanupLegacyDemoTransactions(database)
    const reclassifiedImports = this.reclassifyImportedTransactions(database)
    const migratedAmountCents = this.migrateAmountsToCents(database)
    return migrated || seeded || cleanedLegacyDemo || reclassifiedImports || migratedAmountCents
  }

  private getDatabase(): SqliteDatabase {
    return this.session.getDatabase()
  }

  private ensureTransactionColumns(database: SqliteDatabase): boolean {
    const columns = database.query<{ name: string }>('PRAGMA table_info(transactions)')
    const names = new Set(columns.map((column) => column.name))
    if (!names.has('external_id')) {
      database.execute('ALTER TABLE transactions ADD COLUMN external_id TEXT')
    }
    if (!names.has('import_batch_id')) {
      database.execute('ALTER TABLE transactions ADD COLUMN import_batch_id TEXT')
    }
    if (!names.has('loan_id')) {
      database.execute('ALTER TABLE transactions ADD COLUMN loan_id TEXT REFERENCES transactions(id)')
    }
    if (!names.has('gift_returned')) {
      database.execute('ALTER TABLE transactions ADD COLUMN gift_returned INTEGER NOT NULL DEFAULT 0 CHECK (gift_returned IN (0, 1))')
    }
    return ['external_id', 'import_batch_id', 'loan_id', 'gift_returned'].some((name) => !names.has(name))
  }

  private cleanupLegacyDemoTransactions(database: SqliteDatabase): boolean {
    const completed = database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = 'legacy_demo_cleanup_v1'`,
    )
    if (completed) return false
    database.run(
      `UPDATE transactions
       SET is_deleted = 1, updated_at = ?, version = version + 1
       WHERE is_deleted = 0 AND id LIKE 'seed-%'`,
      [Date.now()],
    )
    database.run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES ('legacy_demo_cleanup_v1', 'true', ?)`,
      [Date.now()],
    )
    return true
  }

  private migrateAmountsToCents(database: SqliteDatabase): boolean {
    const completed = database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = 'amount_cents_v1'`,
    )
    if (completed) return false

    const rows = database.query<{ id: string; amount: number }>(
      `SELECT id, amount FROM transactions`,
    )
    const now = Date.now()
    for (const row of rows) {
      const cents = yuanToCents(row.amount)
      database.run(`UPDATE transactions SET amount = ? WHERE id = ?`, [cents, row.id])
    }
    database.run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES ('amount_cents_v1', 'true', ?)`,
      [now],
    )
    return true
  }

  private reclassifyImportedTransactions(database: SqliteDatabase): boolean {
    const completed = database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = 'import_category_rules_v2'`,
    )
    if (completed) return false
    const rows = database.query<{
      id: string
      merchant: string | null
      flow_type: 'EXPENSE' | 'INCOME'
    }>(
      `SELECT id, merchant, flow_type
       FROM transactions
       WHERE is_deleted = 0
         AND version = 1
         AND source_tag IN ('微信账单导入', '支付宝账单导入')`,
    )
    const now = Date.now()
    for (const row of rows) {
      const category = guessBillCategory(row.merchant ?? '', row.flow_type)
      database.run(
        `UPDATE transactions
         SET category_id = ?, updated_at = ?, version = version + 1
         WHERE id = ?`,
        [category.categoryId, now, row.id],
      )
    }
    database.run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES ('import_category_rules_v2', 'true', ?)`,
      [now],
    )
    return true
  }

  private findExistingExternalIds(externalIds: string[]): Set<string> {
    if (externalIds.length === 0) return new Set()
    const uniqueIds = [...new Set(externalIds)]
    const placeholders = uniqueIds.map(() => '?').join(', ')
    const rows = this.getDatabase().query<{ external_id: string }>(
      `SELECT external_id
       FROM transactions
       WHERE is_deleted = 0 AND external_id IN (${placeholders})`,
      uniqueIds,
    )
    return new Set(rows.map((row) => row.external_id))
  }

  private async persist(): Promise<void> {
    await this.session.persist()
  }
}
