import type { TransactionView } from '../../transactions/models/transaction'
import { bookKind, type BookKind } from '../../transactions/services/personal_ledger'

export interface PersonalItem {
  transaction: TransactionView
  kind: BookKind
  year: number
  payments: TransactionView[]
  paid: number
  remaining: number
}

export function personalItems(transactions: TransactionView[], loans: boolean): PersonalItem[] {
  const payments = new Map<string, TransactionView[]>()
  if (loans) {
    for (const row of transactions) {
      if (!row.loanId) continue
      const list = payments.get(row.loanId) ?? []
      list.push(row)
      payments.set(row.loanId, list)
    }
  }
  const items: PersonalItem[] = []
  for (const transaction of transactions) {
    const kind = bookKind(transaction)
    if (!kind || loans !== (kind === 'lend' || kind === 'borrow')) continue
    const linked = payments.get(transaction.id) ?? []
    const paid = linked.reduce((sum, row) => sum + row.amount, 0)
    items.push({
      kind, transaction, year: new Date(transaction.transactedAt).getFullYear(),
      payments: linked.sort((a, b) => a.transactedAt - b.transactedAt),
      paid, remaining: loans ? transaction.amount - paid : 0,
    })
  }
  return items.sort((a, b) => b.transaction.transactedAt - a.transaction.transactedAt)
}

export interface PersonalFilter {
  year: number | null
  person: string
  state: 'all' | 'open' | 'settled'
}

// 按本金发生年份统计借贷，跨年的还款始终计入原借款；不能先按当前报表月份截断流水。
export function personalSummary(items: PersonalItem[], filter: PersonalFilter) {
  const groups = new Map<number, { year: number; items: PersonalItem[]; total: number; paid: number }>()
  let total = 0
  let paid = 0
  let count = 0
  const people = new Set<string>()
  for (const item of items) {
    if (filter.year !== null && item.year !== filter.year) continue
    if (filter.person && item.transaction.merchant !== filter.person) continue
    if (filter.state === 'open' && !item.remaining) continue
    if (filter.state === 'settled' && item.remaining) continue
    const group = groups.get(item.year) ?? { year: item.year, items: [], total: 0, paid: 0 }
    group.items.push(item)
    group.total += item.transaction.amount
    group.paid += item.paid
    groups.set(item.year, group)
    total += item.transaction.amount
    paid += item.paid
    count++
    people.add(item.transaction.merchant)
  }
  return { years: [...groups.values()], total, paid, remaining: total - paid, count, people: people.size }
}
