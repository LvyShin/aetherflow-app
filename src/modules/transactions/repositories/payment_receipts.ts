import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import type { PaymentReceipt, TransactionDraft } from '../models/transaction'

const MATCH_WINDOW_MS = 90_000

interface ReceiptRow {
  id: string
  channel: string
  related: string
  merchant: string
  reference_hash: string
}

function matchesSource(row: ReceiptRow, receipt: PaymentReceipt): boolean {
  if (row.reference_hash && row.reference_hash === receipt.reference) return true
  if (row.merchant && receipt.merchant) return row.merchant === receipt.merchant
  return row.related.split(',').includes(receipt.channel) || receipt.related.includes(row.channel)
}

/** 同金额、同方向且时间相近仍不够，必须有单号、商户或渠道关联证据。 */
export function findPaymentMatch(db: SqliteDatabase, draft: TransactionDraft, reviewed = false): string | undefined {
  const receipt = draft.paymentReceipt
  if (!receipt || !draft.externalId) return
  const existing = db.scalar<string>(
    'SELECT transaction_id AS value FROM payment_receipts WHERE fingerprint = ?',
    [draft.externalId],
  )
  if (existing) return existing
  if (receipt.reference) {
    const byOrder = db.scalar<string>(
      `SELECT t.id AS value FROM payment_receipts r JOIN transactions t ON t.id = r.transaction_id
        WHERE r.reference_hash = ? AND r.channel = ? AND t.amount = ? AND t.flow_type = ? LIMIT 1`,
      [receipt.reference, receipt.channel, draft.amount, draft.flowType],
    )
    if (byOrder) return byOrder
  }
  // 用户已逐笔确认近似记录是不同交易；此时只按指纹或同渠道单号去重。
  if (reviewed) return

  const rows = db.query<ReceiptRow>(
    `SELECT t.id, r.channel, r.related, r.merchant, r.reference_hash
       FROM transactions t JOIN payment_receipts r ON r.transaction_id = t.id
      WHERE t.is_deleted = 0 AND t.flow_type = ? AND t.amount = ?
        AND t.transacted_at BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM payment_receipts p
                        WHERE p.transaction_id = t.id AND p.channel = ?)
      ORDER BY ABS(t.transacted_at - ?)`,
    [draft.flowType, draft.amount, draft.transactedAt - MATCH_WINDOW_MS,
      draft.transactedAt + MATCH_WINDOW_MS, receipt.channel, draft.transactedAt],
  )
  return rows.find((row) => matchesSource(row, receipt))?.id
}

export function recordPaymentReceipt(db: SqliteDatabase, id: string, draft: TransactionDraft): void {
  const receipt = draft.paymentReceipt
  if (!receipt || !draft.externalId) return
  db.run(
    `INSERT OR IGNORE INTO payment_receipts
       (fingerprint, transaction_id, channel, related, merchant, reference_hash)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [draft.externalId, id, receipt.channel, receipt.related.join(','), receipt.merchant, receipt.reference],
  )
}
