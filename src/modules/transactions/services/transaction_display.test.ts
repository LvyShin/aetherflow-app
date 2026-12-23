import { describe, expect, it } from 'vitest'
import { transactionRemarkText } from './transaction_display'

describe('transaction_display', () => {
  it('有补充说明时返回备注，空备注或仅来源标签时不展示', () => {
    expect(transactionRemarkText({
      merchant: '街角咖啡', remark: '少糖', sourceTag: '支付宝',
      primaryCategoryName: '餐饮', subcategoryName: '咖啡奶茶', categoryName: '咖啡奶茶',
    })).toBe('少糖')
    expect(transactionRemarkText({
      merchant: '街角咖啡', remark: '', sourceTag: '支付宝',
      primaryCategoryName: '餐饮', subcategoryName: '咖啡奶茶', categoryName: '咖啡奶茶',
    })).toBe('')
    expect(transactionRemarkText({
      merchant: '午间简餐', remark: '早午晚餐', sourceTag: '微信支付',
      primaryCategoryName: '餐饮', subcategoryName: '早午晚餐', categoryName: '早午晚餐',
    })).toBe('')
    expect(transactionRemarkText({
      merchant: '微信', remark: '微信通知记账', sourceTag: '微信通知记账',
      primaryCategoryName: '住房', subcategoryName: '房租物业', categoryName: '房租物业',
    })).toBe('')
    expect(transactionRemarkText({
      merchant: '微信', remark: '微信通知记账 · 转给收款人', sourceTag: '微信通知记账',
      primaryCategoryName: '住房', subcategoryName: '房租物业', categoryName: '房租物业',
    })).toBe('转给收款人')
  })
})
