import type { TransactionView } from '../models/transaction'

/** 列表只补充真正的备注内容，来源标签本身不重复展示。 */
export function transactionRemarkText(
  transaction: Pick<TransactionView, 'merchant' | 'remark' | 'sourceTag' | 'subcategoryName' | 'primaryCategoryName' | 'categoryName'>,
): string {
  const merchant = transaction.merchant.trim()
  const sourceTag = transaction.sourceTag.trim()
  const categoryNames = [
    transaction.subcategoryName,
    transaction.primaryCategoryName,
    transaction.categoryName,
  ].map((value) => value.trim()).filter(Boolean)
  let remark = transaction.remark.trim()
  if (!remark || remark === sourceTag || remark === merchant || remark === '手动记账' || remark === 'manual') {
    return ''
  }
  if (sourceTag && remark.startsWith(`${sourceTag} · `)) {
    remark = remark.slice(sourceTag.length + 3).trim()
  }
  if (!remark || remark === merchant || categoryNames.includes(remark)) return ''
  return remark
}
