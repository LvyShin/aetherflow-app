import { parseYuanTextToCents } from '../../../shared/utils/money'
import { createBillFingerprint } from '../../bill_import/services/fingerprint'
import { guessBillCategory } from '../../categories/services/category_guesser'
import type { CategoryFlowType } from '../../categories/models/category'
import type { TransactionDraft } from '../../transactions/models/transaction'
import type { AutoAccountingChannel } from '../../settings/models/settings'
import {
  accountIdForChannel,
  sourceTagForChannel,
} from './channel_packages'

export interface ParsedPayment {
  amountCents: number
  flowType: CategoryFlowType
  merchant: string
  transactedAt: number
  remark: string
}

const INCOME_HINTS = [
  '收入',
  '入账',
  '到账',
  '收款',
  '转入',
  '退款',
  '红包',
  '收到',
  '已存入',
]

const EXPENSE_HINTS = [
  '支出',
  '消费',
  '支付',
  '付款',
  '扣款',
  '转出',
  '已支付',
  '成功支付',
  '代付',
]

const AMOUNT_PATTERNS = [
  /(?:人民币|RMB|CNY)?\s*[￥¥]?\s*([0-9]+(?:\.[0-9]{1,2})?)\s*元/,
  /(?:金额|消费|支付|支出|收入|到账|入账)[^\d￥¥-]*[￥¥-]?\s*([0-9]+(?:\.[0-9]{1,2})?)/,
  /[￥¥]\s*([0-9]+(?:\.[0-9]{1,2})?)/,
  /([0-9]+(?:\.[0-9]{1,2})?)\s*元/,
]

const MERCHANT_PATTERNS = [
  /(?:向|给|在|于)([\u4e00-\u9fa5A-Za-z0-9（）()·\-\s]{2,24})(?:支付|付款|消费|转账)/,
  /商户[：:]\s*([^\s，,。；;]{2,24})/,
  /(?:尾号\d{4}的?)?([\u4e00-\u9fa5A-Za-z0-9（）()]{2,16})(?:成功|完成)?(?:支付|消费|付款)/,
]

export function parsePaymentText(
  title: string,
  text: string,
  postedAt: number,
): ParsedPayment | null {
  const combined = `${title}\n${text}`.trim()
  if (!combined) return null

  const amountCents = extractAmountCents(combined)
  if (amountCents == null || amountCents <= 0) return null

  const flowType = detectFlowType(combined)
  const merchant = extractMerchant(title, text) || title.trim() || '自动记账'
  return {
    amountCents,
    flowType,
    merchant: merchant.slice(0, 64),
    transactedAt: postedAt > 0 ? postedAt : Date.now(),
    remark: combined.slice(0, 200),
  }
}

export async function toAutoAccountingDraft(
  channel: AutoAccountingChannel,
  parsed: ParsedPayment,
  eventId: string,
): Promise<TransactionDraft> {
  const guess = guessBillCategory(`${parsed.merchant} ${parsed.remark}`, parsed.flowType)
  const externalId = await createBillFingerprint([
    'auto',
    channel,
    eventId,
    parsed.amountCents,
    parsed.flowType,
    parsed.merchant,
    Math.floor(parsed.transactedAt / 60_000),
  ])

  return {
    accountId: accountIdForChannel(channel),
    categoryId: guess.categoryId,
    amount: parsed.amountCents,
    flowType: parsed.flowType,
    transactedAt: parsed.transactedAt,
    merchant: parsed.merchant,
    remark: parsed.remark,
    sourceTag: sourceTagForChannel(channel),
    externalId,
  }
}

function extractAmountCents(text: string): number | null {
  for (const pattern of AMOUNT_PATTERNS) {
    const match = text.match(pattern)
    if (!match?.[1]) continue
    const cents = parseYuanTextToCents(match[1])
    if (cents != null && cents > 0) return cents
  }
  return null
}

function detectFlowType(text: string): CategoryFlowType {
  const normalized = text.toLowerCase()
  const incomeHit = INCOME_HINTS.some((hint) => normalized.includes(hint.toLowerCase()))
  const expenseHit = EXPENSE_HINTS.some((hint) => normalized.includes(hint.toLowerCase()))
  if (incomeHit && !expenseHit) return 'INCOME'
  if (expenseHit) return 'EXPENSE'
  if (incomeHit) return 'INCOME'
  return 'EXPENSE'
}

function extractMerchant(title: string, text: string): string {
  const combined = `${title} ${text}`
  for (const pattern of MERCHANT_PATTERNS) {
    const match = combined.match(pattern)
    if (match?.[1]) {
      return match[1].replace(/\s+/g, ' ').trim()
    }
  }
  const cleanedTitle = title
    .replace(/微信支付|支付宝|云闪付|京东|美团|通知|交易提醒/g, '')
    .trim()
  return cleanedTitle
}
