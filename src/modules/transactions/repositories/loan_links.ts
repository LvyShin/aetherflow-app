import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import type { TransactionDraft } from '../models/transaction'
import { bookKind, localDay, repaymentError, type LedgerRow } from '../services/personal_ledger'

function draftRow(db: SqliteDatabase, draft: TransactionDraft): LedgerRow {
  const primaryCategoryId = db.scalar<string>(
    'SELECT COALESCE(parent_id, id) AS value FROM categories WHERE id = ?', [draft.categoryId],
  )
  if (!primaryCategoryId) throw new Error('请选择有效分类')
  return { ...draft, primaryCategoryId, loanId: null }
}

function readRow(db: SqliteDatabase, id: string): LedgerRow {
  const [row] = db.query<LedgerRow>(
    `SELECT t.loan_id AS loanId, t.amount, t.transacted_at AS transactedAt, t.flow_type AS flowType,
            t.category_id AS categoryId, COALESCE(c.parent_id, c.id) AS primaryCategoryId
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.id = ? AND t.is_deleted = 0`, [id],
  )
  if (!row) throw new Error('流水已不存在，请刷新后重试')
  return row
}

export function isGiftTransaction(db: SqliteDatabase, transaction: TransactionDraft | string): boolean {
  const kind = bookKind(typeof transaction === 'string' ? readRow(db, transaction) : draftRow(db, transaction))
  return kind === 'giftIn' || kind === 'giftOut'
}

// 在写入前同步读取最新余额，避免两个窗口使用同一个旧余额重复核销。
export function checkRepayment(db: SqliteDatabase, loanId: string, payment: TransactionDraft | string, editId = ''): void {
  const loan = readRow(db, loanId)
  const row = typeof payment === 'string' ? readRow(db, payment) : draftRow(db, payment)
  const paid = db.scalar<number>(
    `SELECT COALESCE(SUM(amount), 0) AS value FROM transactions
     WHERE loan_id = ? AND is_deleted = 0 AND id <> ?`, [loanId, editId],
  ) ?? 0
  const error = repaymentError(loan, row, loan.amount - paid)
  if (error) throw new Error(error)
}

export function checkLoanEdit(db: SqliteDatabase, id: string, draft: TransactionDraft): void {
  const loanId = db.scalar<string>('SELECT loan_id AS value FROM transactions WHERE id = ? AND is_deleted = 0', [id])
  if (loanId) {
    checkRepayment(db, loanId, draft, id)
    return
  }
  const [paid] = db.query<{ first: number; total: number }>(
    `SELECT MIN(transacted_at) AS first, SUM(amount) AS total FROM transactions
     WHERE loan_id = ? AND is_deleted = 0 GROUP BY loan_id`, [id],
  )
  if (!paid) return
  const loan = draftRow(db, draft)
  if (bookKind(loan) !== bookKind(readRow(db, id))) throw new Error('请先解除还款关联，再修改借款分类或方向')
  if (loan.amount < paid.total) throw new Error('借款本金不能少于已还金额')
  if (localDay(loan.transactedAt) > localDay(paid.first)) throw new Error('借款日期不能晚于首次还款日期')
}
