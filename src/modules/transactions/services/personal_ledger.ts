import { buildCategoryId } from '../../categories/constants/default_categories'
import type { TransactionView } from '../models/transaction'

export const entryTypes = {
  giftOut: { label: '送礼', flowType: 'EXPENSE', categoryId: buildCategoryId('EXPENSE', 'social', '1') },
  giftIn: { label: '收礼', flowType: 'INCOME', categoryId: buildCategoryId('INCOME', 'red-packet-in', '1') },
  lend: { label: '借出', flowType: 'EXPENSE', categoryId: buildCategoryId('EXPENSE', 'lent', '0') },
  borrow: { label: '借入', flowType: 'INCOME', categoryId: buildCategoryId('INCOME', 'borrow-in', '0') },
  collect: { label: '收回', flowType: 'INCOME', categoryId: buildCategoryId('INCOME', 'receipt', '2') },
  repay: { label: '归还', flowType: 'EXPENSE', categoryId: buildCategoryId('EXPENSE', 'repayment', '2') },
} as const

export type PersonalEntry = keyof typeof entryTypes
export type BookKind = Exclude<PersonalEntry, 'collect' | 'repay'>
export type LedgerRow = Pick<TransactionView, 'primaryCategoryId' | 'categoryId' | 'flowType' | 'amount' | 'transactedAt' | 'loanId'>

const gifts = buildCategoryId('EXPENSE', 'social')
const lent = buildCategoryId('EXPENSE', 'lent')
const borrowed = buildCategoryId('INCOME', 'borrow-in')
const creditCash = buildCategoryId('INCOME', 'borrow-in', '1')

// 使用稳定分类标识，不按人名或备注猜测借款，也不把普通红包、信用卡套现算入专项账。
export function bookKind(row: LedgerRow): BookKind | null {
  if (row.loanId) return null
  if (row.flowType === 'EXPENSE') {
    if (row.primaryCategoryId === gifts) return 'giftOut'
    if (row.primaryCategoryId === lent) return 'lend'
  }
  if (row.flowType === 'INCOME') {
    if (row.categoryId === entryTypes.giftIn.categoryId) return 'giftIn'
    if (row.primaryCategoryId === borrowed && row.categoryId !== creditCash) return 'borrow'
  }
  return null
}

export function localDay(time: number): string {
  const date = new Date(time)
  return new Date(time - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function repaymentError(loan: LedgerRow, payment: LedgerRow, remaining: number): string {
  const kind = bookKind(loan)
  if (kind !== 'lend' && kind !== 'borrow') return '请选择有效的个人借款'
  if (payment.loanId || bookKind(payment)) return '不能重复关联还款或将随礼、借款作为还款'
  if (payment.flowType !== (kind === 'lend' ? 'INCOME' : 'EXPENSE')) return '还款方向与借款不匹配'
  if (localDay(payment.transactedAt) < localDay(loan.transactedAt)) return '还款日期不能早于借款日期'
  if (payment.amount <= 0 || payment.amount > remaining) return '还款金额须大于零且不超过剩余本金'
  return ''
}
