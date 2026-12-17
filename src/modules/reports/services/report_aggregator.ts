import type { TransactionView } from '../../transactions/models/transaction'
import type {
  ReportCategoryRankItem,
  ReportFlowFocus,
  ReportPeriodRange,
  ReportSnapshot,
  ReportSummary,
  ReportTrendPoint,
  ReportYearCompareItem,
} from '../models/report'
import { previousReportPeriod } from './report_period'

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function buildReportSnapshot(
  transactions: TransactionView[],
  period: ReportPeriodRange,
  focus: ReportFlowFocus,
  compareYears = 5,
): ReportSnapshot {
  const previousPeriod = period.mode === 'COMPARE' ? null : previousReportPeriod(period)
  const currentRows = filterByPeriod(transactions, period.start, period.end)
  const previousRows = previousPeriod
    ? filterByPeriod(transactions, previousPeriod.start, previousPeriod.end)
    : []

  const summary = buildSummary(currentRows, previousRows, period)
  const trend = buildTrend(currentRows, period, focus)
  const categories = buildCategoryRanking(currentRows, focus)
  const yearCompare =
    period.mode === 'COMPARE'
      ? buildYearCompare(transactions, period.start.getFullYear(), compareYears)
      : []

  return {
    period,
    previousPeriod,
    focus,
    summary,
    trend,
    categories,
    yearCompare,
    focusedTransactions: currentRows
      .filter((row) => row.flowType === focus)
      .sort((left, right) => right.transactedAt - left.transactedAt),
  }
}

export function filterTransactionsByCategory(
  transactions: TransactionView[],
  categoryId: string,
): TransactionView[] {
  return transactions.filter(
    (transaction) =>
      transaction.categoryId === categoryId || transaction.primaryCategoryId === categoryId,
  )
}

function buildSummary(
  currentRows: TransactionView[],
  previousRows: TransactionView[],
  period: ReportPeriodRange,
): ReportSummary {
  const expense = sumByFlow(currentRows, 'EXPENSE')
  const income = sumByFlow(currentRows, 'INCOME')
  const previousExpense = sumByFlow(previousRows, 'EXPENSE')
  const previousIncome = sumByFlow(previousRows, 'INCOME')
  const dayCount = Math.max(1, Math.round((period.end.getTime() - period.start.getTime()) / MS_PER_DAY))
  const balance = income - expense

  return {
    expense,
    income,
    balance,
    dailyAverage: Math.round(expense / dayCount),
    dayCount,
    transactionCount: currentRows.length,
    previousExpense,
    previousIncome,
    expenseDelta: expense - previousExpense,
    incomeDelta: income - previousIncome,
    expenseDeltaRatio: ratioDelta(expense, previousExpense),
    incomeDeltaRatio: ratioDelta(income, previousIncome),
  }
}

function buildTrend(
  rows: TransactionView[],
  period: ReportPeriodRange,
  focus: ReportFlowFocus,
): ReportTrendPoint[] {
  if (period.mode === 'YEAR' || period.mode === 'COMPARE') {
    return Array.from({ length: 12 }, (_, index) => {
      const start = new Date(period.start.getFullYear(), index, 1)
      const end = new Date(period.start.getFullYear(), index + 1, 1)
      const amount = sumByFlow(
        rows.filter(
          (row) => row.transactedAt >= start.getTime() && row.transactedAt < end.getTime(),
        ),
        focus,
      )
      return {
        key: `${period.start.getFullYear()}-${String(index + 1).padStart(2, '0')}`,
        label: `${index + 1}月`,
        amount,
        timestamp: start.getTime(),
      }
    })
  }

  if (period.mode === 'WEEK') {
    return Array.from({ length: 7 }, (_, index) => {
      const start = new Date(period.start)
      start.setDate(period.start.getDate() + index)
      const end = new Date(start)
      end.setDate(start.getDate() + 1)
      const amount = sumByFlow(
        rows.filter(
          (row) => row.transactedAt >= start.getTime() && row.transactedAt < end.getTime(),
        ),
        focus,
      )
      return {
        key: formatDateKey(start),
        label: `周${'一二三四五六日'[index]}`,
        amount,
        timestamp: start.getTime(),
      }
    })
  }

  const dayCount = Math.round((period.end.getTime() - period.start.getTime()) / MS_PER_DAY)
  return Array.from({ length: dayCount }, (_, index) => {
    const start = new Date(period.start)
    start.setDate(period.start.getDate() + index)
    const end = new Date(start)
    end.setDate(start.getDate() + 1)
    const amount = sumByFlow(
      rows.filter(
        (row) => row.transactedAt >= start.getTime() && row.transactedAt < end.getTime(),
      ),
      focus,
    )
    return {
      key: formatDateKey(start),
      label: `${start.getDate()}`,
      amount,
      timestamp: start.getTime(),
    }
  })
}

function buildCategoryRanking(
  rows: TransactionView[],
  focus: ReportFlowFocus,
): ReportCategoryRankItem[] {
  const focused = rows.filter((row) => row.flowType === focus)
  const total = focused.reduce((sum, row) => sum + row.amount, 0)
  const buckets = new Map<string, ReportCategoryRankItem>()

  for (const row of focused) {
    const categoryId = row.primaryCategoryId || row.categoryId
    const current = buckets.get(categoryId) ?? {
      categoryId,
      categoryName: row.primaryCategoryName || row.categoryName,
      categoryIcon: row.categoryIcon,
      amount: 0,
      ratio: 0,
      count: 0,
    }
    current.amount += row.amount
    current.count += 1
    buckets.set(categoryId, current)
  }

  return [...buckets.values()]
    .map((item) => ({
      ...item,
      ratio: total > 0 ? item.amount / total : 0,
    }))
    .sort((left, right) => right.amount - left.amount)
}

function buildYearCompare(
  transactions: TransactionView[],
  endYear: number,
  yearCount: number,
): ReportYearCompareItem[] {
  const startYear = endYear - yearCount + 1
  return Array.from({ length: yearCount }, (_, index) => {
    const year = startYear + index
    const start = new Date(year, 0, 1)
    const end = new Date(year + 1, 0, 1)
    const rows = filterByPeriod(transactions, start, end)
    const expense = sumByFlow(rows, 'EXPENSE')
    const income = sumByFlow(rows, 'INCOME')
    return {
      year,
      expense,
      income,
      balance: income - expense,
    }
  })
}

function filterByPeriod(
  transactions: TransactionView[],
  start: Date,
  end: Date,
): TransactionView[] {
  const startTime = start.getTime()
  const endTime = end.getTime()
  return transactions.filter(
    (transaction) =>
      transaction.transactedAt >= startTime && transaction.transactedAt < endTime,
  )
}

function sumByFlow(
  rows: TransactionView[],
  flowType: ReportFlowFocus,
): number {
  return rows
    .filter((row) => row.flowType === flowType)
    .reduce((total, row) => total + row.amount, 0)
}

function ratioDelta(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return (current - previous) / previous
}

function formatDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
