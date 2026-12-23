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
  /(?:转账|红包).{0,64}(?:已退还|已退回|原路退回)|(?:已退还|已退回).{0,16}(?:转账|红包)/s,
  /验证码|校验码|动态码|动态密码|动态口令|取件码|提货码|付款码(?!支付成功)|安全码|短信密码|授权码|\bOTP\b/i,
  /失败|未(?:成功|完成|付款|支付|收款|领取|接收|到账|入账)|待(?:付|支付|收|领取|接收|确认|入账|到账|处理|还款)|待.{0,8}(?:收款|领取|确认|接收|支付)/,
  /(?:处理|退款|转账|支付|付款|入账|审核)中(?!国|心)|退款申请|申请退款|退款审核|已取消|已关闭|撤销|预授权|冻结/,
  /正在|将于|即将|(?:将|预计|预约).{0,12}(?:支付|实付|付款|转账|扣款|扣费|收入|支出|到账|入账)|请.{0,8}(?:付款|支付|转账|收款|领取|接收|收下)|需支付|余额不足|最低还款|应还|还款提醒/,
  /支付有礼|满\s*\d+\s*元?\s*(?:减|享)|最高可|可领|点击领取|即享|元享|点击参加|返现活动|立享|元(?:即|可)?(?:送|返|立减|抽奖)/,
  /汇总|(?:累计|今日|昨日|本周|本月|共计?|合计)(?:收入|支出|收款|付款|消费|交易|转账)|(?:今日|昨日|本周|本月)共|(?:共计?|合计)有?\s*\d+\s*笔|(?:收款|付款|消费|交易)总额|\d+条(?:交易|收款|付款|支付)通知/,
  /美元|美金|港元|港币|日元|欧元|英镑|USD|HKD|EUR|JPY/i,
]

const WECHAT_SOURCE = /^(?:微信支付|微信收款|微信转账|微信红包|微信商家助手|收款助手|支付助手|零钱通)/
const WECHAT_RECEIPT = /^(?:支付成功|付款成功|转账成功|转账完成|收到转账|收款到账|退款成功|已支付|支付凭证|\[(?:微信)?转账\]|(?:对方已收款|对方已收钱|你已收款|已存入零钱|转账-转给)(?=[:,。!\s¥\d]|人民币|成功|$)|(?:扫二维码|扫码|二维码)付款(?=成功|人民币|[:\s¥\d]))/
const RECEIPT_TITLE = /^(?:支付|付款|收款|到账|转账|退款|扣款|交易|订单|消费|动账|资金|扫码付款|扫二维码付款|二维码付款|已支付|收到转账)/
const APP_TITLE = /^(?:支付宝|财付通|云闪付|银联|京东|淘宝|天猫|美团|抖音|卡包)/
const NUMERIC_SENDER = /^\+?\d[\d -]*$/
const BANK_TITLE = /银行|农信|信用社|农商行|农合行|^(?:招行|工行|建行|中行|农行|交行|邮储|短信)$/
const RECEIPT = /(?:交易|付款|支付|转账)凭证/
const INCOME = /收款成功|成功收款|已收款|收款到账|收款金额|收钱到账|实收|已收钱|收到.{0,24}(?:转账|付款|红包|汇款|款项)|转入|汇入|收入|存入|存现|来账|工资发放|工资代发|代发工资|(?:到账|入账)(?!时间|日期)/
const EXPENSE = /已支付|支付成功|成功支付|已付款|付款成功|成功付款|付款金额|支付金额|支付凭证|付款凭证|实付|实际支付|扣款|扣收|扣划|扣费|代扣|支出|消费|转出|汇出|提现|取款|取现|支取|刷卡|购货|还款成功|扣除|发出红包|红包已被领取|(?:向|给|在).{1,30}(?:支付|付款)/
const REFUND = /退款成功|退款(?:已)?到账|已退款|收到退款|退款已退|已退回|已退还|退货入账|原路退回/
const AMOUNT = /(?:人民币|RMB|CNY)? ?[+-]? ?¥? ?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?) ?(?:元|人民币|CNY|RMB)?/gi
const NON_TRANSACTION = /余额|结余|可用|额度|手续费|服务费|优惠|已省|节省|立减|减免|补贴|运费|配送费|原价|原订单|原支付|积分|尾号|卡号|订单号|单号|流水号|编号|交易号|账号|手机号码|上限|限额/
const LABEL = /(?:实付|实际支付|实收|实际收款|交易金额|付款金额|支付金额|转账金额|扣款金额|消费金额|收款金额|退款金额|到账金额|入账金额|支出金额|收入金额)(?:为|共计|合计|金额)?[:\s]*$/
const ACTION_END = /(?:支付|付款|收款|消费|收入|支出|扣款|扣收|扣划|代扣|扣费|转账|转入|转出|入账|到账|来账|存入|存现|汇入|汇出|提现|取现|取款|支取|刷卡|退款|退回|退还|收钱|红包|交易|还款|扣除|收到|工资发放|工资代发|代发工资)(?:已?成功|已?完成|凭证|了|共计|合计|共|为|金额|一笔|一笔款项|一笔转账)?[:\s]*$/
const TRANSFER_TARGET = /(?:转给|转账给|(?:扫二维码|扫码|二维码)付款\s*[-:]?\s*给)\s*([^\s,。;:¥]{1,24}?)(?=的?[\s,。;:¥\d]|$)/

const MERCHANT_PATTERNS = [
  /(?:商户(?:名称)?|交易对方|收款方|收款人|付款方|商家|交易商户)\s*:\s*([^\s,。;]{2,32})/,
  TRANSFER_TARGET,
  /(?:向|给|在)([\u4e00-\u9fa5A-Za-z0-9()·\- ]{1,24}?)(?:成功|完成)?(?:扫二维码|扫码)?(?:支付|付款|消费|转账)/,
  /(?:元|¥\d+(?:\.\d{1,2})?)\s*给([^\s,。;]{2,24})/,
  /(?:财付通|微信支付|支付宝|银联)[-*－]([^\s,。;]{2,24})/,
]

export function parsePaymentText(
  title: string,
  text: string,
  postedAt: number,
): ParsedPayment | null {
  const normalizedTitle = normalizeText(title)
  // 来源编号不是商户名；旧队列也统一使用「微信」作为无商户时的回退名称。
  const sender = stripPrefix(normalizedTitle) === '微信' ? '微信' : normalizedTitle
  const body = normalizeText(text)
  const combined = `${sender}\n${body}`.trim()
  if (!combined || INVALID.some((pattern) => pattern.test(combined))) return null
  if (title.includes('卡包') && !/支付成功|付款成功|扣款成功|实付金额|收款成功/.test(text)) return null
  if (/优惠券|代金券|立减金|应付金额|满减|折扣券/.test(combined) && !/实付|实际支付|实收/.test(combined)) return null
  // 普通手机号码发来的聊天内容不能仅凭复制的交易文案入账。
  if (/^(?:\+?86)?1[3-9]\d{9}$/.test(sender.replace(/[ -]/g, ''))) return null
  const bankMessage = NUMERIC_SENDER.test(sender) || BANK_TITLE.test(sender)
  const content = bankMessage ? body : transactionContent(sender, body)
  if (!content) return null
  const flowType = detectFlowType(content, bankMessage)
  if (!flowType) return null

  const amountCents = extractAmountCents(content)
  if (!amountCents) return null

  const merchantName = extractMerchant(combined)
  const bank = combined.match(/【([^】]{2,12}(?:银行|农信|信用社))】/)?.[1]
  const merchant = merchantName || bank || (NUMERIC_SENDER.test(sender) ? '短信交易' : sender) || '自动记账'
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
    // 账本不保存整条短信、余额、卡号或会话原文。商户名已在标题时，备注只补对方或卡尾号。
    remark: [
      sourceTagForChannel(channel),
      parsed.merchantName && parsed.merchantName !== parsed.merchant ? parsed.merchantName : '',
      cardTail ? `尾号${cardTail}` : '',
    ].filter(Boolean).join(' · '),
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

function normalizeText(value: string): string {
  return value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[ \t]+/g, ' ').replace(/帐/g, '账').trim()
}

function stripPrefix(value: string): string {
  return value
    .replace(/^(?:(?:\[|【|\()(?:\d+条(?:新?消息)?|(?:应用分身|分身|双开|多开)\d*)(?:\]|】|\))\s*)+/, '')
    .replace(/^(微信|支付宝)[ ·-]*(?:\d+\s*)?(?:\(|【|\[)?(?:(?:微信)?(?:分身|双开|多开|应用分身)\d*|\d+)(?:\)|】|\])?/, '$1')
    .replace(/^(?:\[|【)(微信支付助手|微信支付|微信转账|微信收款助手|支付宝)(?:\]|】)/, '$1:')
}

// 通用微信标题下可能是普通会话，只接受开头的支付来源或明确的系统回执。
// 来源名本身不是交易动作，尤其不能把「微信支付」和下一行的任意金额拼在一起。
function transactionContent(sender: string, body: string): string | null {
  const title = stripPrefix(sender)
  const text = stripPrefix(body)
  if (!title || title === '微信') {
    if (!WECHAT_SOURCE.test(text) && !WECHAT_RECEIPT.test(text)) return null
  } else if (!WECHAT_SOURCE.test(title) && !APP_TITLE.test(title) && !RECEIPT_TITLE.test(title)) {
    return null
  }
  const content = !title || title === '微信' ? text : `${title}\n${text}`
  return content.replace(/^(?:微信支付(?:助手)?|微信转账|支付宝|京东支付|抖音支付)(?=[:\s]|$)[:\s]*/gm, '').trim()
}

function extractAmountCents(text: string): number | null {
  // 按金额前的字段名评分，不把时间、卡尾号、原价、余额等当成交易金额。
  let best = 0
  const candidates = new Set<number>()
  const receipt = RECEIPT.test(text)
  for (const match of text.matchAll(AMOUNT)) {
    const start = match.index!
    const end = start + match[0].length
    const before = text.slice(Math.max(0, start - 80), start)
    const after = text.slice(end)
    if (/[.\d]$|\d,$/.test(before) || /^(?:\d|[.,]\d|[:年月日时分秒笔折积分期%万亿])/.test(after)) continue
    const field = before.split(/[,;。\n!]/).pop() ?? ''
    const label = LABEL.test(before)
    // 部分银行在动作和金额之间补充渠道、用途，例如「支出（快捷支付）人民币…」。
    const action = ACTION_END.test(before.replace(/\([^()\n]{1,20}\)\s*$/, ''))
      || /(?:^|[\s,;。!])金额(?:为)?[:\s]*$|完成了?一笔$/.test(before)
    if (!label && NON_TRANSACTION.test(field) && !action) continue
    if (/(?:余额|额度|手续费|优惠|尾号|订单号|流水号|原支付|可用金额|服务费|原价|配送费|应付|原交易)(?:人民币|金额|为|还有|剩余|成功)?[:\s]*$/.test(before)) continue
    const currency = /人民币|¥|元|RMB|CNY/i.test(match[0])
    if (!currency && (!(action || label) || (!match[1].includes('.') && !label))) continue
    // 无字段名的金额只接受明确回执的独立金额行、转给某人的金额或紧邻完成动作的金额。
    const amountLine = !field.trim() && /^(?:$|[,;。\n!])/.test(after)
    const linked = TRANSFER_TARGET.test(field)
      || /^(?:已到账|已入账|已被接收|的?转账(?:已|成功|完成)|的?(?:消费|支出|收入|转入|转出)(?:交易|成功|[,。;]|$))/.test(after)
    if (!action && !label && !linked && !(amountLine && receipt)) continue
    const actual = /(?:实付|实际支付|实收|退款)(?:金额)?[:\s]*$/.test(before)
    const score = actual ? 5 : label ? 4 : action ? 3 : 2
    if (score < best) continue
    const cents = parseYuanTextToCents(match[1])
    // 明示实付为零或金额不合法时，不回退到优惠前的交易金额。
    if (!cents || !Number.isSafeInteger(cents)) {
      if (actual) return null
      continue
    }
    if (score > best) candidates.clear()
    best = score
    candidates.add(cents)
  }
  return candidates.size === 1 ? [...candidates][0] : null
}

function detectFlowType(text: string, bankMessage: boolean): CategoryFlowType | null {
  if (REFUND.test(text)) return 'INCOME'
  // 对方收款和信用卡消费入账都是本人的支出，优先于通用的「已收款、入账」。
  if (/(?:对方|收款人|好友)已(?:收款|收钱|领取|到账)|(?:转账|转给).{0,36}已被.{0,24}(?:接收|领取|收款)|(?:消费|支出|扣款|转出)已?入账/.test(text)) return 'EXPENSE'
  if (/(?:[你您](?:已|成功)?|已)向(?![你您]).{1,24}转账|[你您]已?转账?给.{1,24}已收款/.test(text)) return 'EXPENSE'
  if (INCOME.test(text) || /(?:你|您)领取了.{0,12}红包/.test(text)) return 'INCOME'
  // 银行入账常写「向您尾号账户完成交易」，不能按聊天里的「向你转账」直接丢弃。
  if (bankMessage && /向您.{0,20}(?:账户|尾号|卡).{0,36}完成.{0,20}交易/.test(text) && !/人民币\s*-/.test(text)) {
    return 'INCOME'
  }
  // 单独的「转账」「转账金额」以及别人发来的待收转账都不表示已完成。
  if (!bankMessage && /(?:向|转账给|转给)[你您]|给[你您]转账/.test(text)) return null
  if (/转账(?:已?成功|已?完成|支出)|(?:成功|已|已完成)(?:转账|转给)/.test(text)) return 'EXPENSE'
  if (bankMessage && /完成(?:微信支付|财付通|支付宝)?交易/.test(text) && /人民币\s*-/.test(text)) return 'EXPENSE'
  if (/(?:扫二维码|扫码|二维码)付款给|已(?:扫二维码|扫码|二维码)付款/.test(text)) return 'EXPENSE'
  if (/转账-转给/.test(text)) return 'EXPENSE'
  if (RECEIPT.test(text) && /(?:扫二维码|扫码|二维码)付款|转给|转账给|收款方|收款人|支付方式|付款方式|转账凭证|微信支付交易凭证/.test(text)) return 'EXPENSE'
  if (bankMessage && /快捷支付|转账[:\s]*(?:人民币|RMB|CNY|¥|\d)/i.test(text)) return 'EXPENSE'
  if (EXPENSE.test(text)) return 'EXPENSE'
  if (/(?:收款|收钱)[:\s]*[¥\d]/.test(text)) return 'INCOME'
  if (/(?:付款|支付(?!宝))[:\s]*(?:人民币|RMB|CNY|¥|\d)/i.test(text)) return 'EXPENSE'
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
