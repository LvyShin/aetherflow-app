import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import type { BillImportPreview } from '../../bill_import/models/bill_import'
import { toTransactionDraft } from '../../bill_import/services/commit_mapper'
import { createBillFingerprint } from '../../bill_import/services/fingerprint'
import type { ReconciliationBatch, ReconciliationDraft } from '../../transactions/services/reconciliation'
import { parsePaymentText, toAutoAccountingDraft } from './payment_parser'

function newBatch(channel: ReconciliationBatch['channel'], end: number): ReconciliationBatch {
  const start = new Date(end)
  start.setDate(start.getDate() - 2)
  start.setHours(0, 0, 0, 0)
  return {
    channel, start: start.getTime(), end, drafts: [], ignored: 0, truncated: false,
    id: `review:${channel}:${crypto.randomUUID()}`,
  }
}

function collect(batch: ReconciliationBatch, drafts: Array<ReconciliationDraft | null>): ReconciliationBatch {
  const seen = new Set<string>()
  for (const draft of drafts) {
    if (!draft || seen.has(draft.externalId)) {
      batch.ignored++
      continue
    }
    seen.add(draft.externalId)
    batch.drafts.push(draft)
  }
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
    if (event.channel !== 'sms' || event.packageName !== 'android.telephony.sms' || !event.eventId
      || !(event.postedAt >= batch.start && event.postedAt <= batch.end)) return null
    const parsed = parsePaymentText(event.title, event.text, event.postedAt)
    if (!parsed) return null
    const draft = await toAutoAccountingDraft('sms', parsed, event.eventId)
    if (!draft.externalId) return null
    return {
      ...draft, externalId: draft.externalId, sourceTag: '银行短信对账补录',
      remark: draft.remark.replace('短信自动记账', '银行短信对账补录'),
    }
  })))
}

export async function prepareBillReview(preview: BillImportPreview, end = Date.now()): Promise<ReconciliationBatch> {
  const channel = preview.channel === 'WECHAT' ? 'wechat' : 'alipay'
  const batch = newBatch(channel, end)
  batch.ignored = preview.issues.length + preview.skippedRows
  return collect(batch, await Promise.all(preview.rows.map(async (row) => {
    if (!(row.transactedAt >= batch.start && row.transactedAt <= batch.end)) return null
    const reference = row.rawTransactionId.trim()
    return {
      ...toTransactionDraft(row, batch.id),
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
