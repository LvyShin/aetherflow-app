import type { TransactionDraft } from '../models/transaction'

export type ReconciliationDraft = TransactionDraft & { externalId: string }

export interface ReconciliationBatch {
  id: string
  channel: 'sms' | 'wechat' | 'alipay'
  start: number
  end: number
  drafts: ReconciliationDraft[]
  ignored: number
  truncated: boolean
}

export interface LedgerEvidence {
  id: string
  version: number
  amount: number
  flowType: string
  transactedAt: number
  accountId: string
  merchant: string
  sourceTag: string
  externalId: string | null
  deleted: number
  fingerprint: string | null
  reference: string | null
  channel: string | null
}

export interface ReviewRow {
  draft: ReconciliationDraft
  status: 'known' | 'deleted' | 'possible' | 'missing'
  matches: LedgerEvidence[]
  similarInBatch: boolean
}

export interface ReconciliationReview {
  batch: ReconciliationBatch
  rows: ReviewRow[]
  ledgerOnly: LedgerEvidence[]
}

// 人工记账可能晚于实际付款；同额只提示核对，不能当作同一笔的确证。
export const REVIEW_WINDOW_MS = 30 * 60_000

function looksSimilar(left: ReconciliationDraft, right: ReconciliationDraft | LedgerEvidence): boolean {
  return Math.abs(left.transactedAt - right.transactedAt) <= REVIEW_WINDOW_MS
    || new Date(left.transactedAt).toDateString() === new Date(right.transactedAt).toDateString()
}

function byAmount<T extends { flowType: string; amount: number }>(rows: T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = `${row.flowType}:${row.amount}`
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return groups
}

export function comparePayments(batch: ReconciliationBatch, evidence: LedgerEvidence[]): ReconciliationReview {
  const ledger = new Map<string, LedgerEvidence>()
  const fingerprints = new Map<string, LedgerEvidence>()
  const references = new Map<string, LedgerEvidence>()
  const relevant = new Set<string>()
  for (const item of evidence) {
    ledger.set(item.id, item)
    if (item.externalId) fingerprints.set(item.externalId, item)
    if (item.fingerprint) fingerprints.set(item.fingerprint, item)
    if (item.reference && item.channel === batch.channel) {
      references.set(`${item.reference}:${item.flowType}:${item.amount}`, item)
    }
    const sameSource = batch.channel === 'sms'
      ? /短信/.test(item.sourceTag) || ['account:card', 'account:bank'].includes(item.accountId)
      : item.accountId === `account:${batch.channel}` || item.sourceTag.startsWith(batch.channel === 'wechat' ? '微信' : '支付宝')
    if (!item.deleted && item.transactedAt >= batch.start && item.transactedAt <= batch.end
      && (sameSource || item.channel === batch.channel)) relevant.add(item.id)
  }

  const active = [...ledger.values()].filter((item) => !item.deleted)
  const ledgerGroups = byAmount(active)
  const draftGroups = byAmount(batch.drafts)
  const rows = batch.drafts.map((draft): ReviewRow => {
    const ref = draft.paymentReceipt?.reference
    const key = `${draft.flowType}:${draft.amount}`
    const exact = fingerprints.get(draft.externalId)
      ?? (ref ? references.get(`${ref}:${key}`) : undefined)
    if (exact) {
      relevant.delete(exact.id)
      return { draft, status: exact.deleted ? 'deleted' : 'known', matches: [exact], similarInBatch: false }
    }
    const matches = (ledgerGroups.get(key) ?? []).filter((item) => looksSimilar(draft, item))
      .sort((a, b) => Math.abs(a.transactedAt - draft.transactedAt) - Math.abs(b.transactedAt - draft.transactedAt))
    const similarInBatch = (draftGroups.get(key) ?? []).some((other) => other !== draft && looksSimilar(draft, other))
    return { draft, status: matches.length || similarInBatch ? 'possible' : 'missing', matches, similarInBatch }
  })
  // 一条外部凭证最多解释一条账本流水，剩余同额流水仍需反向检查。
  for (const row of rows) {
    if (row.status !== 'possible') continue
    const nearest = row.matches.find((item) => relevant.has(item.id))
    if (nearest) relevant.delete(nearest.id)
  }
  return { batch, rows, ledgerOnly: active.filter((item) => relevant.has(item.id)) }
}

/** 确认时以数据库重新核查；预览期间新增、修改或删除的同额流水必须重新审核。 */
export function confirmedDrafts(
  previous: ReconciliationReview, current: ReconciliationReview, selected: string[],
): ReconciliationDraft[] {
  const requested = new Set(selected)
  const accepted: ReconciliationDraft[] = []
  const before = new Map(previous.rows.map((row) => [row.draft.externalId, row]))
  for (const row of current.rows) {
    const id = row.draft.externalId
    if (!requested.has(id)) continue
    const old = before.get(id)
    if (!old || row.status === 'known' || row.status === 'deleted'
      || old.status !== row.status || old.matches.length !== row.matches.length
      || old.matches.some((match, i) => match.id !== row.matches[i]?.id || match.version !== row.matches[i]?.version)) {
      throw new Error('账本已有变化，请重新核对后再补录')
    }
    accepted.push(row.draft)
  }
  if (!accepted.length || accepted.length !== requested.size) throw new Error('请选择有效的补录记录')
  return accepted
}
