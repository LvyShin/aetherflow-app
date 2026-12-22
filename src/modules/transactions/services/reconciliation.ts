import type { TransactionDraft } from '../models/transaction'

export type ReconciliationDraft = TransactionDraft & { externalId: string; sourceRow?: number }

export interface ReconciliationBatch {
  id: string
  channel: 'sms' | 'wechat' | 'alipay'
  start: number
  end: number
  drafts: ReconciliationDraft[]
  ignored: number
  unparsed: number
  filtered: number
  outside: number
  duplicates: number
  earliestAt: number | null
  latestAt: number | null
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

/** 按本地日历退两天，不以固定小时数计算跨月、跨年和夏令时边界。 */
export function reviewStart(end: number): number {
  const date = new Date(end)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - 2).getTime()
}

export function isReviewExpired(batch: ReconciliationBatch, now = Date.now()): boolean {
  return batch.start !== reviewStart(now) || batch.start !== reviewStart(batch.end) || batch.end > now
}

export const REVIEW_WINDOW_MS = 30 * 60_000

function sameSource(item: LedgerEvidence, channel: ReconciliationBatch['channel']): boolean {
  if (item.channel) return item.channel === channel
  if (item.sourceTag.includes('短信')) return channel === 'sms'
  if (item.sourceTag.startsWith('微信')) return channel === 'wechat'
  if (item.sourceTag.startsWith('支付宝')) return channel === 'alipay'
  // 银行卡是资金账户，不能据此推断存在短信凭证。
  return channel !== 'sms' && item.accountId === `account:${channel}`
}

function looksSimilar(draft: ReconciliationDraft, item: LedgerEvidence): boolean {
  const receipt = draft.paymentReceipt
  // 单号只在同一渠道内可比；跨渠道即使单号相同也不能直接认定已入账。
  if (receipt?.reference && item.reference && item.channel === receipt.channel
    && item.reference !== receipt.reference) return false
  if (Math.abs(draft.transactedAt - item.transactedAt) <= REVIEW_WINDOW_MS) return true
  // 手记可能只填日期（本地零点），也可能晚于实际付款；有明确回执的不同交易不扩大到全天。
  return !item.externalId && !item.channel
    && new Date(draft.transactedAt).toDateString() === new Date(item.transactedAt).toDateString()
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
  for (const item of evidence) {
    // 同一流水可关联多种回执，保留所有精确索引，近似比较优先使用本渠道的单号。
    if (!ledger.has(item.id) || item.channel === batch.channel) ledger.set(item.id, item)
    for (const id of [item.externalId, item.fingerprint]) {
      if (id && (!fingerprints.has(id) || !item.deleted)) fingerprints.set(id, item)
    }
    if (item.reference && item.channel === batch.channel) {
      const key = `${item.reference}:${item.flowType}:${item.amount}`
      if (!references.has(key) || !item.deleted) references.set(key, item)
    }
  }

  // 先锁定全部确切凭证，避免较早遍历的同额草稿复用已经匹配的账本流水。
  const matched = new Set<string>()
  const exactMatches = batch.drafts.map((draft) => {
    const ref = draft.paymentReceipt?.reference
    const key = `${draft.flowType}:${draft.amount}`
    const exact = fingerprints.get(draft.externalId)
      ?? (ref ? references.get(`${ref}:${key}`) : undefined)
    if (exact) matched.add(exact.id)
    return exact
  })
  const unmatched = [...ledger.values()].filter(item => !item.deleted && !matched.has(item.id)
    && item.transactedAt >= batch.start - REVIEW_WINDOW_MS && item.transactedAt <= batch.end + REVIEW_WINDOW_MS)
  const ledgerGroups = byAmount(unmatched)
  const draftGroups = byAmount(batch.drafts)
  const rows = batch.drafts.map((draft, index): ReviewRow => {
    const exact = exactMatches[index]
    if (exact) {
      return { draft, status: exact.deleted ? 'deleted' : 'known', matches: [exact], similarInBatch: false }
    }
    const key = `${draft.flowType}:${draft.amount}`
    const matches = (ledgerGroups.get(key) ?? []).filter((item) => looksSimilar(draft, item))
      .sort((a, b) => Math.abs(a.transactedAt - draft.transactedAt) - Math.abs(b.transactedAt - draft.transactedAt))
    const similarInBatch = (draftGroups.get(key) ?? []).some(other => other !== draft
      && Math.abs(draft.transactedAt - other.transactedAt) <= REVIEW_WINDOW_MS
      && (!draft.paymentReceipt?.reference || !other.paymentReceipt?.reference
        || draft.paymentReceipt.reference === other.paymentReceipt.reference))
    return { draft, status: matches.length || similarInBatch ? 'possible' : 'missing', matches, similarInBatch }
  })
  // 近似候选不抵消反向差异；多笔同额时，时间最近也不能证明一一对应。
  const ledgerOnly = unmatched.filter(item => item.transactedAt >= batch.start
    && item.transactedAt <= batch.end && sameSource(item, batch.channel))
  return { batch, rows, ledgerOnly }
}

/** 确认时以数据库重新核查；预览期间新增、修改或删除的同额流水必须重新审核。 */
export function confirmedDrafts(
  previous: ReconciliationReview, current: ReconciliationReview, selected: string[],
): ReconciliationDraft[] {
  if (previous.batch.id !== current.batch.id || previous.batch.end !== current.batch.end
    || previous.batch.start !== current.batch.start || isReviewExpired(current.batch)) {
    throw new Error('预览已过期，请重新核对后再补录')
  }
  const requested = new Set(selected)
  const accepted: ReconciliationDraft[] = []
  const before = new Map(previous.rows.map((row) => [row.draft.externalId, row]))
  for (const row of current.rows) {
    const id = row.draft.externalId
    if (!requested.has(id)) continue
    const old = before.get(id)
    if (!old || row.status === 'known' || row.status === 'deleted'
      || !(row.draft.transactedAt >= current.batch.start && row.draft.transactedAt <= current.batch.end)
      || old.status !== row.status || old.similarInBatch !== row.similarInBatch || old.matches.length !== row.matches.length
      || old.matches.some((match, i) => match.id !== row.matches[i]?.id || match.version !== row.matches[i]?.version)) {
      throw new Error('账本已有变化，请重新核对后再补录')
    }
    accepted.push(row.draft)
  }
  if (!accepted.length || accepted.length !== requested.size) throw new Error('请选择有效的补录记录')
  return accepted
}
