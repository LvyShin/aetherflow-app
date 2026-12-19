import { parseYuanTextToCents } from '../../../shared/utils/money'
import { createBillFingerprint } from '../../bill_import/services/fingerprint'
import { guessBillCategory } from '../../categories/services/category_guesser'
import type { CategoryFlowType } from '../../categories/models/category'
import type { TransactionDraft } from '../../transactions/models/transaction'
import type { AutoAccountingChannel } from '../../settings/models/settings'
import {
  accountIdForChannel,
  relatedChannels,
  sourceTagForChannel,
} from './channel_packages'

export interface ParsedPayment {
  amountCents: number
  flowType: CategoryFlowType
  merchant: string
  transactedAt: number
  remark: string
  reference: string
  merchantName: string
}

// 先排除未发生的交易、验证码和营销信息，再判断方向，最后提取交易金额。
const INVALID = [
  /消费券|消费红包|优惠红包|抵扣券|券包|已放入卡包|存入卡包|待使用|领取权益|可抵扣|限时领取/,
  /(?:转账|红包).{0,36}(?:已退还|已退回|已原路退回)|(?:已退还|已退回).{0,16}(?:转账|红包)/,
  /验证码|校验码|动态码|动态密码|取件码|付款码(?!支付成功)|安全码|短信密码|授权码/,
  /失败|未成功|未完成|未付款|未支付|未收款|待(?:付款|支付|收款|领取|确认|入账|到账|处理)|处理中|退款中|退款申请|申请退款|退款审核|预计.{0,12}到账|已取消|已关闭|已撤销|将于|即将/,
  /请.{0,8}(?:付款|支付|转账|收款|领取)|需支付|预约扣款|余额不足|支付有礼|满\s*\d+\s*减|最高可|可领|点击领取|最低还款|应还款|还款提醒|笔交易汇总|累计消费|消费汇总|今日共|本月共/,
  /美元|美金|港元|港币|日元|欧元|英镑|USD|HKD|EUR|JPY/i,
]
const INCOME = /收款成功|成功收款|已收款|收款到账|收款金额|收钱到账|实收|已收钱|收到.{0,24}(?:转账|付款|红包|汇款|款项)|向[你您]转账|给[你您]转账|转账给[你您]|转入|汇入|收入|存入|工资发放|到账|入账/
const EXPENSE = /已支付|支付成功|成功支付|已付款|付款成功|成功付款|付款金额|支付金额|支付凭证|实付|实际支付|扣款|扣收|扣划|扣费|代扣|支出|消费|转出|汇出|转账|提现|取款|取现|刷卡|购货|还款成功|扣除|发出红包|红包已被领取|(?:向|给|在).{1,30}(?:支付|付款)/
const REFUND = /退款成功|退款到账|已退款|退款已|已退回|已退还|退货入账|退款金额|原路退回|退款[:\s¥\d]/
const AMOUNT = /(?:人民币|RMB|CNY)?\s*[+-]?\s*¥?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(?:元|人民币|CNY|RMB)?/gi
const NON_TRANSACTION = /余额|结余|可用|额度|手续费|服务费|优惠|已省|立减|减免|补贴|运费|配送费|原价|原订单|原支付|积分|尾号|卡号|订单号|单号|流水号|编号|交易号|账号|手机号码|上限|限额/
const LABEL = /(?:实付|实际支付|实收|实际收款|交易金额|付款金额|支付金额|转账金额|扣款金额|消费金额|收款金额|退款金额|到账金额|入账金额|支出金额|收入金额)(?:为|共计|合计|金额)?[:\s]*$/
const ACTION_END = /(?:支付|付款|收款|消费|收入|支出|扣款|扣收|扣划|代扣|扣费|转账|转入|转出|入账|到账|存入|汇入|汇出|提现|取现|取款|刷卡|退款|退回|退还|收钱|红包|交易|金额|还款|扣除|收到)(?:成功|了|共计|合计|共|为|金额|一笔|一笔款项|一笔转账)?[:\s]*$/

const MERCHANT_PATTERNS = [
  /(?:商户(?:名称)?|交易对方|收款方|收款人|付款方|商家|交易商户)\s*:\s*([^\s,。;]{2,32})/,
  /(?:向|给|在)([\u4e00-\u9fa5A-Za-z0-9()·\- ]{1,24}?)(?:成功|完成)?(?:支付|付款|消费|转账)/,
  /(?:元|¥\d+(?:\.\d{1,2})?)\s*给([^\s,。;]{2,24})/,
  /(?:财付通|微信支付|支付宝|银联)[-*－]([^\s,。;]{2,24})/,
]

export function parsePaymentText(
  title: string,
  text: string,
  postedAt: number,
): ParsedPayment | null {
  const combined = `${title}\n${text}`.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '').replace(/帐/g, '账').trim()
  if (!combined || INVALID.some((pattern) => pattern.test(combined))) return null
  if (title.includes('卡包') && !/支付成功|付款成功|扣款成功|实付金额|收款成功/.test(text)) return null
  if (/优惠券|代金券|立减金|应付金额|满减|折扣券/.test(combined) && !/实付|实际支付|实收/.test(combined)) return null
  const flowType = detectFlowType(combined)
  if (!flowType) return null

  const amountCents = extractAmountCents(combined)
  if (!amountCents) return null

  const merchantName = extractMerchant(combined)
  const bank = combined.match(/【([^】]{2,12}(?:银行|农信|信用社))】/)?.[1]
  const merchant = merchantName || bank || (/^\+?\d+$/.test(title) ? '银行卡交易' : title.trim()) || '自动记账'
  return {
    amountCents,
    flowType,
    merchant: merchant.slice(0, 64),
    transactedAt: postedAt > 0 ? postedAt : Date.now(),
    remark: combined,
    merchantName,
    reference: combined.match(/(?:交易单号|交易号|支付单号|订单号|流水号)\s*:?\s*([a-zA-Z0-9_-]{6,64})/)?.[1] ?? '',
  }
}

export async function toAutoAccountingDraft(
  channel: AutoAccountingChannel,
  parsed: ParsedPayment,
  eventId: string,
): Promise<TransactionDraft> {
  const guess = guessBillCategory(`${parsed.merchant} ${parsed.remark}`, parsed.flowType)
  const channels = relatedChannels(parsed.remark)
  const cardTail = parsed.remark.match(/(?:尾号|卡号末四位|末四位|卡尾号为|卡号\*+)\s*(\d{4})(?!\d)/)?.[1]
  const externalId = await createBillFingerprint([
    'auto',
    channel,
    parsed.reference ? `ref:${parsed.reference}` : eventId,
    parsed.amountCents,
    parsed.flowType,
  ])

  return {
    accountId: accountIdForChannel(channel, parsed.remark),
    categoryId: guess.categoryId,
    amount: parsed.amountCents,
    flowType: parsed.flowType,
    transactedAt: parsed.transactedAt,
    merchant: parsed.merchant,
    // 账本不保存整条短信、余额、卡号或会话原文。
    remark: [sourceTagForChannel(channel), cardTail ? `尾号${cardTail}` : ''].filter(Boolean).join(' · '),
    sourceTag: sourceTagForChannel(channel),
    externalId,
    paymentReceipt: {
      channel,
      related: channels.filter((item) => item !== channel),
      merchant: parsed.merchantName,
      reference: parsed.reference ? await createBillFingerprint([parsed.reference]) : '',
    },
  }
}

function extractAmountCents(text: string): number | null {
  // 按金额前的字段名评分，不把时间、卡尾号、原价、余额等当成交易金额。
  let best = 0
  const candidates = new Set<number>()
  for (const match of text.matchAll(AMOUNT)) {
    const start = match.index!
    const end = start + match[0].length
    const before = text.slice(Math.max(0, start - 80), start)
    const after = text.slice(end)
    if (/[.\d]$|\d,$/.test(before) || /^(?:\d|[.,]\d|[:年月日时分秒笔折积分期%万亿])/.test(after)) continue
    const field = before.split(/[,;。\n!]/).pop() ?? ''
    const label = LABEL.test(before)
    const action = ACTION_END.test(before)
    if (!label && NON_TRANSACTION.test(field) && !action) continue
    if (/(?:余额|额度|手续费|优惠|尾号|订单号|流水号|原支付|可用金额|服务费|原价|配送费|应付|原交易)(?:人民币|金额|为|还有|剩余)?[:\s]*$/.test(before)) continue
    const currency = /人民币|¥|元|RMB|CNY/i.test(match[0])
    if (!currency && (!(action || label) || (!match[1].includes('.') && !label))) continue
    const actual = /(?:实付|实际支付|实收|退款)(?:金额)?[:\s]*$/.test(before)
    const score = actual ? 5 : label ? 4 : action ? 3 : 2
    if (score < best) continue
    const cents = parseYuanTextToCents(match[1])
    if (!cents || !Number.isSafeInteger(cents)) continue
    if (score > best) candidates.clear()
    best = score
    candidates.add(cents)
  }
  return candidates.size === 1 ? [...candidates][0] : null
}

function detectFlowType(text: string): CategoryFlowType | null {
  if (REFUND.test(text)) return 'INCOME'
  if (/(?:对方|收款人|好友)已(?:收款|收钱|领取)|已向.{1,24}转账|转账支出|消费入账|转账已被接收/.test(text)) return 'EXPENSE'
  if (INCOME.test(text) || /(?:你|您)领取了.{0,12}红包/.test(text)) return 'INCOME'
  if (EXPENSE.test(text)) return 'EXPENSE'
  if (/(?:收款|收钱)[:\s]*[¥\d]/.test(text)) return 'INCOME'
  if (/(?:付款|支付)[:\s]*(?:人民币|¥|\d)/.test(text)) return 'EXPENSE'
  return null
}

function extractMerchant(combined: string): string {
  for (const pattern of MERCHANT_PATTERNS) {
    const match = combined.match(pattern)
    if (match?.[1]) {
      return match[1].replace(/\s+/g, ' ').trim()
    }
  }
  return ''
}
