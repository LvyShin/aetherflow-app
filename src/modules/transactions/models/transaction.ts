import type { CategoryFlowType } from '../../categories/models/category'

export type FlowType = CategoryFlowType | 'TRANSFER'

export interface TransactionEntity {
  id: string
  accountId: string
  categoryId: string
  /** 金额，单位：分 */
  amount: number
  flowType: FlowType
  transactedAt: number
  merchant: string
  remark: string
  sourceTag: string
  isVehicleExpense: boolean
  vehicleId: string | null
  externalId: string | null
  importBatchId: string | null
  createdAt: number
  updatedAt: number
  version: number
}

export interface TransactionView extends TransactionEntity {
  /** 仅在该流水是还款时指向对应的借款本金流水。 */
  loanId?: string | null
  /** 随礼原单的还礼标记，不代表额外收支。 */
  giftReturned?: boolean
  accountName: string
  categoryName: string
  categoryIcon: string
  primaryCategoryId: string
  primaryCategoryName: string
  subcategoryName: string
}

export interface TransactionDraft {
  accountId: string
  categoryId: string
  /** 金额，单位：分 */
  amount: number
  flowType: CategoryFlowType
  transactedAt: number
  merchant: string
  remark: string
  sourceTag: string
  isVehicleExpense?: boolean
  vehicleId?: string | null
  externalId?: string | null
  importBatchId?: string | null
  /** 仅用于新增随礼，后续通过独立操作切换。 */
  giftReturned?: boolean
  /** 仅用于自动入账时关联同一交易的多个来源。 */
  paymentReceipt?: PaymentReceipt
}

export interface PaymentReceipt {
  channel: string
  related: string[]
  merchant: string
  reference: string
}

export interface TransactionTotals {
  /** 支出合计，单位：分 */
  expense: number
  /** 收入合计，单位：分 */
  income: number
  /** 结余，单位：分 */
  balance: number
}

export interface TransactionGroup {
  dateKey: string
  dateLabel: string
  /** 当日支出合计，单位：分 */
  expense: number
  /** 当日收入合计，单位：分 */
  income: number
  items: TransactionView[]
}

export interface TransactionImportResult {
  inserted: number
  duplicates: number
  batchId: string
}
