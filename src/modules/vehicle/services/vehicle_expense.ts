import { buildCategoryId } from '../../categories/constants/default_categories'
import type { CategoryEntity } from '../../categories/models/category'
import type { TransactionDraft, TransactionView } from '../../transactions/models/transaction'
import { yuanToCents } from '../../../shared/utils/money'

export const transportId = buildCategoryId('EXPENSE', 'transport')
/** 默认交通子分类「公共交通」的持久化 ID，下标来自 default_categories。 */
export const publicTransitId = `${transportId}:2`

const aliases = new Map([
  ['保险', '车辆保险'], ['车险', '车辆保险'], ['高速通行', '高速通行费'],
  ['车辆维保', '维修保养'], ['维保费', '维修保养'], ['保养维修', '维修保养'],
])
const order = [
  '燃油费', '停车费', '车辆保险', '装饰美容', '高速通行费', '维修保养',
  '违章罚款', '车辆改装', '其他', '充电费',
]

export function expenseLabel(name: string): string {
  return aliases.get(name) ?? (name || '其他')
}

export function expenseOptions(categories: CategoryEntity[]) {
  const options = new Map<string, string>()
  for (const category of categories) {
    if (category.parentId !== transportId || category.flowType !== 'EXPENSE') continue
    if (isPublicTransitCategory(category.id, category.name)) continue
    const label = expenseLabel(category.name)
    if (!options.has(label) || label === category.name) options.set(label, category.id)
  }
  const rank = (label: string) => order.includes(label) ? order.indexOf(label) : order.length
  return [...options].map(([label, id]) => ({ label, id })).sort((a, b) => rank(a.label) - rank(b.label))
}

export function isPublicTransitCategory(categoryId: string, name = ''): boolean {
  return categoryId === publicTransitId || name === '公共交通'
}

export function isPublicTransitExpense(
  row: Pick<TransactionView, 'categoryId' | 'subcategoryName'>,
): boolean {
  return isPublicTransitCategory(row.categoryId, row.subcategoryName)
}

export function isTransportExpense(row: Pick<TransactionView, 'flowType' | 'primaryCategoryId'>): boolean {
  return row.flowType === 'EXPENSE' && row.primaryCategoryId === transportId
}

/** 可同步到车主模式的交通支出：交通分类且不是公共交通。 */
export function isVehicleSyncableExpense(
  row: Pick<TransactionView, 'flowType' | 'primaryCategoryId' | 'categoryId' | 'subcategoryName'>,
): boolean {
  return isTransportExpense(row) && !isPublicTransitExpense(row)
}

export function canSyncToVehicle(primaryId: string, categoryId: string, subcategoryName = ''): boolean {
  return primaryId === transportId && !isPublicTransitCategory(categoryId, subcategoryName)
}

/** 交通账单需显式绑定后才计入车主支出；公共交通与非交通分类均不关联车主。 */
export function expenseLink(
  primaryId: string,
  vehicleId: string | null,
  previous?: TransactionView | null,
  syncToVehicle = previous?.isVehicleExpense ?? false,
  categoryId = previous?.categoryId ?? '',
  subcategoryName = previous?.subcategoryName ?? '',
) {
  const linked = canSyncToVehicle(primaryId, categoryId, subcategoryName) && syncToVehicle
  return { isVehicleExpense: linked, vehicleId: linked ? vehicleId : null }
}

export function vehicleBindDraft(
  row: TransactionView,
  vehicleId: string | null,
  syncToVehicle: boolean,
): TransactionDraft {
  return {
    accountId: row.accountId,
    categoryId: row.categoryId,
    amount: row.amount,
    flowType: 'EXPENSE',
    transactedAt: row.transactedAt,
    merchant: row.merchant,
    remark: row.remark,
    sourceTag: row.sourceTag,
    giftReturned: row.giftReturned,
    ...expenseLink(row.primaryCategoryId, vehicleId, row, syncToVehicle, row.categoryId, row.subcategoryName),
  }
}

export function expenseDay(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function buildExpenseDraft(input: {
  categoryId: string
  label: string
  accountId: string
  vehicleId: string | null
  amount: string
  day: string
  remark: string
}, previous?: TransactionView | null): TransactionDraft {
  if (!input.categoryId || !input.label) throw new Error('请先在分类管理中添加交通子分类')
  if (isPublicTransitCategory(input.categoryId, input.label)) throw new Error('公共交通不计入车主费用')
  if (!input.accountId) throw new Error('请选择支付账户')
  const amount = yuanToCents(input.amount)
  if (!/^\d+(?:\.\d{1,2})?$/.test(input.amount) || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('请输入大于 0、最多两位小数的金额')
  }
  // 只调整日期，保留原交易的本地时分秒，避免破坏对账时间窗口。
  const date = new Date(previous?.transactedAt ?? Date.now())
  const [year, month, day] = input.day.split('-').map(Number)
  date.setFullYear(year, month - 1, day)
  if (!Number.isFinite(date.getTime()) || expenseDay(date.getTime()) !== input.day) throw new Error('请选择有效日期')
  return {
    amount, transactedAt: date.getTime(), categoryId: input.categoryId, accountId: input.accountId,
    flowType: 'EXPENSE', vehicleId: input.vehicleId, isVehicleExpense: true,
    merchant: previous && (previous.sourceTag !== '车主记账' || previous.merchant !== expenseLabel(previous.subcategoryName))
      ? previous.merchant : input.label,
    remark: input.remark, sourceTag: previous?.sourceTag ?? '车主记账',
  }
}
