import { describe, expect, it } from 'vitest'
import type { PaymentSample } from '../../../plugins/auto_accounting'
import { AUTO_ACCOUNTING_CHANNELS } from '../../settings/constants/default_settings'
import { checkPaymentSamples } from './payment_diagnostics'

describe('解析样例自检', () => {
  const samples: PaymentSample[] = AUTO_ACCOUNTING_CHANNELS.map(({ id, label }) => ({
    channel: id, title: id === 'sms' ? '95588' : label,
    text: '支付成功，支付金额：12元', expected: -1200, accepted: true,
  }))

  it('验证各来源支出、短信收入和过滤结果', () => {
    expect(checkPaymentSamples([
      ...samples,
      { ...samples[0], title: '10612345678', text: '【支付平台】收款到账56.78元', expected: 5678 },
      { ...samples[1], title: '微信2', text: '微信支付：已支付30.03元', expected: -3003 },
      { ...samples[1], title: '微信', text: '微信支付：扫二维码付款8.01元', expected: -801 },
      { ...samples[1], title: '工作群', text: '已支付50元', accepted: false, expected: 0 },
    ])).toEqual([])
  })

  it('缺样例、筛选漏掉、方向颠倒、金额不同或误记均不能报告通过', () => {
    expect(checkPaymentSamples([
      ...samples.slice(5),
      { ...samples[1], accepted: false },
      { ...samples[2], expected: 1200 },
      { ...samples[3], expected: -1201 },
      { ...samples[4], expected: 0 },
    ])).toEqual(['短信', '微信', '支付宝', '云闪付', '京东'])
  })
})
