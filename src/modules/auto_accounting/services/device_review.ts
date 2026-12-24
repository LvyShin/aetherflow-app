import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { DevicePayments, RawPaymentEvent } from '../../../plugins/auto_accounting'
import { parseYuanTextToCents } from '../../../shared/utils/money'
import type { AutoAccountingChannel } from '../../settings/models/settings'
import { REVIEW_WINDOW_MS, reviewStart, type ReconciliationDraft } from '../../transactions/services/reconciliation'
import { resolveChannelFromPackage } from './channel_packages'
import { expandPaymentEvents } from './payment_event_expand'
import { parsePaymentText, toAutoAccountingDraft, type ParsedPayment } from './payment_parser'

export interface DeviceCandidate {
  channel: AutoAccountingChannel
  draft: ReconciliationDraft
  trusted: boolean
  eventId: string
}

// 金额只取数字本身。短信规范化后，中文逗号会变成 ASCII 逗号，不能算进金额。
const YUAN = '[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?'

// 历史补录比实时解析更保守：确认来源、完成动作和唯一的人民币交易金额。
function trustedReceipt(event: RawPaymentEvent, parsed: ParsedPayment): boolean {
  const text = parsed.remark
  if (/退款|退回|退还|冲正|撤销|取消|提醒还款|预约|预告|可能|预计|尚未|未扣|待扣|拟扣|将扣|如需|可用券|点击|链接|https?:|示例|测试|演示|模拟|积分|外币|外汇|折合|合计|累计|共计|多笔|[2-9]笔/.test(text)) return false
  if (/忽略|无需理会|假如|(?:如|若|如果)(?:您|你)?(?:已|成功)|(?:即将|计划|拟|将|待|未|可)(?:为您)?(?:消费|支出|扣费|转入|转出|存入|汇入|收款)|赠送|立减|优惠|返现|奖励|抽奖|领取|[?？]/.test(text)) return false
  const sms = event.channel === 'sms'
  if (sms && !/^(?:\+?86)?(?:955(?:55|88|33|99|66|80|59|08|11|61|28|77|58|68|95)|96\d{3})$/.test(event.title.trim())) return false
  if (!sms && event.channel === 'wechat' && !/^(微信支付(?:助手)?|微信收款助手|收款助手|微信转账|微信)$/.test(event.title.trim())) return false
  // 不将余额、可用额度当作第二笔交易；其余多金额和方向冲突一律交给人工。
  const body = text.replace(new RegExp(`(?:余额|结余|可用额度)[:\\s]*(?:人民币|¥)?${YUAN}元?`, 'g'), '')
  const amounts = [...body.matchAll(new RegExp(`(?:人民币|¥|CNY|RMB)\\s*${YUAN}(?:元)?|${YUAN}元`, 'gi'))]
  if (amounts.length !== 1) return false
  const value = amounts[0][0].replace(/人民币|¥|CNY|RMB|元|\s|[+-]/gi, '')
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)
    || parseYuanTextToCents(value) !== parsed.amountCents) return false
  const peerCollected = /(?:对方|收款人|好友)已(?:收款|收钱|领取|到账)|(?:转账|转给).{0,36}已被.{0,24}(?:接收|领取|收款)/.test(body)
  const expense = /已支付|已付款|已扣款|已扣费|支付成功|付款成功|扣款成功|成功支付|成功付款/.test(body)
    || (sms && /(?:尾号\d{4}|银行卡|信用卡|储蓄卡|借记卡|账户|【[^】]+银行】).{0,48}(?:消费|支出|扣款|转出|转账完成|付款完成)/.test(body))
    || (sms && /完成(?:微信支付|财付通|支付宝)?交易人民币\s*-/.test(body))
    || (!sms && (peerCollected || /转账(?:已?成功|已?完成)|转账-转给/.test(body)))
  const income = !peerCollected && (/收款到账|收款成功|已到账|已入账|已收款|成功收款/.test(body)
    || (sms && /(?:尾号\d{4}|银行卡|储蓄卡|借记卡|账户|【[^】]+银行】).{0,36}(?:收入|存入|汇入|转入)/.test(body))
    || (sms && /向您.{0,20}(?:账户|尾号|卡).{0,36}完成.{0,20}交易/.test(body) && !/人民币\s*-/.test(body))
    || (!sms && /你已收款|已存入零钱|收到转账/.test(body)))
  return parsed.flowType === 'EXPENSE' ? expense && !income : income && !expense
}

export async function prepareDeviceReview(input: DevicePayments, channels: AutoAccountingChannel[]) {
  const start = reviewStart(input.end)
  const candidates: DeviceCandidate[] = []
  const unparsed: string[] = []
  for (const raw of input.events) {
    const channel = resolveChannelFromPackage(raw.packageName, raw.channel)
    if (!channel || raw.channel !== channel || !channels.includes(channel)
      || !raw.eventId?.trim() || !Number.isSafeInteger(raw.postedAt)
      || !(raw.postedAt >= start && raw.postedAt <= input.end)) continue
    const parts = expandPaymentEvents(raw)
    if (parts.length === 1 && !parsePaymentText(parts[0].title, parts[0].text, parts[0].postedAt)) {
      unparsed.push(raw.eventId)
      continue
    }
    for (const event of parts) {
      const parsed = parsePaymentText(event.title, event.text, event.postedAt)
      if (!parsed) {
        unparsed.push(event.eventId)
        continue
      }
      const draft = await toAutoAccountingDraft(channel, parsed, event.eventId)
      if (!draft.externalId) continue
      const sourceTag = draft.sourceTag.replace(/自动记账|记账$/, '对账补录')
      candidates.push({
        eventId: event.eventId, channel, trusted: trustedReceipt(event, parsed),
        draft: { ...draft, externalId: draft.externalId, sourceTag, remark: draft.remark.replace(draft.sourceTag, sourceTag) },
      })
    }
  }
  return { candidates, unparsed }
}

function amountKey(row: { flowType: string; amount: number }): string {
  return `${row.flowType}:${row.amount}`
}

interface Evidence {
  amount: number
  flowType: string
  deleted: number
  fingerprint: string | null
  externalId: string | null
  channel: string | null
  reference: string | null
}

/** 手动对账会排除已匹配和已删除的近似项。无人确认时，它们同样必须阻止跨来源重记。 */
export function classifyDevicePayments(candidates: DeviceCandidate[], end: number) {
  const fingerprints = candidates.map(({ draft }) => draft.externalId)
  const references = candidates.map(({ draft }) => draft.paymentReceipt?.reference).filter(Boolean)
  const evidence = SharedSqliteSession.getInstance().getDatabase().query<Evidence>(
    `WITH ids AS (SELECT value FROM json_each(?)), relevant AS (
       SELECT id FROM transactions WHERE transacted_at BETWEEN ? AND ?
       UNION SELECT id FROM transactions WHERE external_id IN (SELECT value FROM ids)
       UNION SELECT transaction_id FROM payment_receipts WHERE fingerprint IN (SELECT value FROM ids)
       UNION SELECT transaction_id FROM payment_receipts WHERE reference_hash IN (SELECT value FROM json_each(?))
     )
     SELECT t.amount, t.flow_type AS flowType, t.external_id AS externalId, t.is_deleted AS deleted,
            r.channel, r.fingerprint, r.reference_hash AS reference
       FROM transactions t LEFT JOIN payment_receipts r ON r.transaction_id = t.id
      WHERE t.id IN (SELECT id FROM relevant)`,
    [JSON.stringify(fingerprints), reviewStart(end) - REVIEW_WINDOW_MS, end + REVIEW_WINDOW_MS, JSON.stringify(references)],
  )
  const exact = new Map<string, Evidence>()
  // 同渠道、同额但有不同单号的交易可独立入账。缺单号、跨渠道或含已删除记录时仍需人工辨认。
  const amountChannels = new Map<string, string | null>()
  const counts = new Map<string, number>()
  function addAmount(key: string, channel: string | null) {
    const previous = amountChannels.get(key)
    amountChannels.set(key, previous === undefined || previous === channel ? channel : null)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const orders = new Set<string>()
  for (const item of evidence) {
    addAmount(amountKey(item), item.reference && !item.deleted ? item.channel : null)
    if (item.externalId) exact.set(item.externalId, item)
    if (item.fingerprint) exact.set(item.fingerprint, item)
    if (item.reference) {
      orders.add(item.reference)
      exact.set(`${item.channel}:${item.reference}:${amountKey(item)}`, item)
    }
  }
  // 先统计整批再决定，不允许遍历到的第一条同额回执抢先入账。
  const seen = new Set<string>()
  const conflicts = new Set<string>()
  for (const { eventId, draft, channel } of candidates) {
    addAmount(amountKey(draft), draft.paymentReceipt?.reference ? channel : null)
    for (const key of [eventId, draft.paymentReceipt?.reference]) {
      if (!key) continue
      if (seen.has(key)) conflicts.add(key)
      seen.add(key)
    }
  }
  const pending: DeviceCandidate[] = []
  const accepted: DeviceCandidate[] = []
  const recorded = new Set<string>()
  let known = 0
  let deleted = 0
  let duplicates = 0
  for (const candidate of candidates) {
    const { channel, draft, trusted, eventId } = candidate
    const ref = draft.paymentReceipt?.reference
    const amount = amountKey(draft)
    const item = exact.get(draft.externalId) ?? exact.get(`${channel}:${ref}:${amount}`)
    if (recorded.has(draft.externalId)) duplicates++
    else if (item?.deleted) deleted++
    else if (item) known++
    else if (!trusted || conflicts.has(eventId)
      || ((counts.get(amount) ?? 0) > 1 && amountChannels.get(amount) !== channel)
      || (ref && (conflicts.has(ref) || orders.has(ref)))) pending.push(candidate)
    else accepted.push(candidate)
    recorded.add(draft.externalId)
  }
  return { accepted, pending, known, deleted, duplicates }
}
