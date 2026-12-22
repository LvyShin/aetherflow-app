import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import type { BillImportPreview } from '../../bill_import/models/bill_import'
import { toTransactionDraft } from '../../bill_import/services/commit_mapper'
import { createBillFingerprint } from '../../bill_import/services/fingerprint'
import { reviewStart, type ReconciliationBatch, type ReconciliationDraft } from '../../transactions/services/reconciliation'
import { parsePaymentText, toAutoAccountingDraft } from './payment_parser'

function newBatch(channel: ReconciliationBatch['channel'], end: number): ReconciliationBatch {
  const start = reviewStart(end)
  if (!Number.isFinite(start)) throw new Error('对账时间无效，请重新核对')
  return {
    channel, start, end, drafts: [], ignored: 0, truncated: false,
    unparsed: 0, filtered: 0, outside: 0, duplicates: 0, earliestAt: null, latestAt: null,
    id: `review:${channel}:${crypto.randomUUID()}`,
  }
}

function collect(batch: ReconciliationBatch, drafts: Array<ReconciliationDraft | null>): ReconciliationBatch {
  const seen = new Set<string>()
  const orders = new Set<string>()
  for (const draft of drafts) {
    if (!draft) continue
    if (!(draft.transactedAt >= batch.start && draft.transactedAt <= batch.end)) {
      batch.outside++
      continue
    }
    // 与提交时的去重依据一致，不能只凭同额、时间或商户去掉一笔。
    const reference = draft.paymentReceipt?.reference
    const order = reference && `${reference}:${draft.flowType}:${draft.amount}`
    if (seen.has(draft.externalId) || (order && orders.has(order))) {
      batch.duplicates++
      continue
    }
    seen.add(draft.externalId)
    if (order) orders.add(order)
    batch.drafts.push(draft)
  }
  batch.ignored = batch.filtered + batch.unparsed + batch.outside + batch.duplicates
  batch.drafts.sort((a, b) => b.transactedAt - a.transactedAt)
  return batch
}

/** 只把解析后的草稿交给预览，短信原文不进入响应式状态和账本。 */
export async function prepareSmsReview(input: {
  events: RawPaymentEvent[]; end: number; truncated: boolean
}): Promise<ReconciliationBatch> {
  const batch = newBatch('sms', input.end)
  batch.truncated = input.truncated
  return collect(batch, await Promise.all(input.events.map(async (event) => {
    if (event.channel !== 'sms' || event.packageName !== 'android.telephony.sms'
      || !event.eventId?.trim() || !Number.isFinite(event.postedAt)) {
      batch.filtered++
      return null
    }
    if (event.postedAt < batch.start || event.postedAt > batch.end) {
      batch.outside++
      return null
    }
    batch.earliestAt = Math.min(batch.earliestAt ?? event.postedAt, event.postedAt)
    batch.latestAt = Math.max(batch.latestAt ?? event.postedAt, event.postedAt)
    const parsed = parsePaymentText(event.title, event.text, event.postedAt)
    if (!parsed) {
      batch.unparsed++
      return null
    }
    const draft = await toAutoAccountingDraft('sms', parsed, event.eventId)
    if (!draft.externalId) {
      batch.unparsed++
      return null
    }
    return {
      ...draft, externalId: draft.externalId, sourceTag: '短信对账补录',
      remark: draft.remark.replace(draft.sourceTag, '短信对账补录'),
    }
  })))
}

export async function prepareBillReview(preview: BillImportPreview, end = Date.now()): Promise<ReconciliationBatch> {
  const channel = preview.channel === 'WECHAT' ? 'wechat' : 'alipay'
  const batch = newBatch(channel, end)
  batch.earliestAt = preview.earliestAt
  batch.latestAt = preview.latestAt
  batch.filtered = preview.skippedRows
  // 账单解析器将重复行和格式异常都放在 issues 中。
  batch.duplicates = preview.issues.filter(issue => issue.message.includes('重复流水')).length
  batch.unparsed = preview.issues.length - batch.duplicates
  return collect(batch, await Promise.all(preview.rows.map(async (row) => {
    if (!(row.transactedAt >= batch.start && row.transactedAt <= batch.end)) {
      batch.outside++
      return null
    }
    const reference = row.rawTransactionId.trim()
    return {
      ...toTransactionDraft(row, batch.id),
      sourceRow: row.sourceRow,
      externalId: row.externalId,
      sourceTag: channel === 'wechat' ? '微信账单对账补录' : '支付宝账单对账补录',
      remark: '',
      paymentReceipt: {
        channel, merchant: row.merchant, related: [],
        reference: /^[a-zA-Z0-9_-]{6,64}$/.test(reference) ? await createBillFingerprint([reference]) : '',
      },
    }
  })))
}
