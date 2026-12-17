import type { CategoryFlowType } from '../../categories/models/category'
import type { TransactionView } from '../../transactions/models/transaction'

export type ReportPeriodMode = 'WEEK' | 'MONTH' | 'YEAR' | 'COMPARE'
export type ReportFlowFocus = CategoryFlowType

export interface ReportPeriodRange {
  mode: ReportPeriodMode
  key: string
  label: string
  start: Date
  end: Date
}

export interface ReportSummary {
  expense: number
  income: number
  balance: number
  dailyAverage: number
  dayCount: number
  transactionCount: number
  previousExpense: number
  previousIncome: number
  expenseDelta: number
  incomeDelta: number
  expenseDeltaRatio: number | null
  incomeDeltaRatio: number | null
}

export interface ReportTrendPoint {
  key: string
  label: string
  amount: number
  timestamp: number
}

export interface ReportCategoryRankItem {
  categoryId: string
  categoryName: string
  categoryIcon: string
  amount: number
  ratio: number
  count: number
}

export interface ReportYearCompareItem {
  year: number
  expense: number
  income: number
  balance: number
}

export interface ReportSnapshot {
  period: ReportPeriodRange
  previousPeriod: ReportPeriodRange | null
  focus: ReportFlowFocus
  summary: ReportSummary
  trend: ReportTrendPoint[]
  categories: ReportCategoryRankItem[]
  yearCompare: ReportYearCompareItem[]
  focusedTransactions: TransactionView[]
}
