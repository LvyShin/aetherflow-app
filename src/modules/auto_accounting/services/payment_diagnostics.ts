import type { PaymentSample } from '../../../plugins/auto_accounting'
import { AUTO_ACCOUNTING_CHANNELS } from '../../settings/constants/default_settings'
import { parsePaymentText } from './payment_parser'

/** 只校验原生筛选、收支方向和金额，禁止走支付事件消费流程。 */
export function checkPaymentSamples(samples: PaymentSample[]): string[] {
  return AUTO_ACCOUNTING_CHANNELS.filter(({ id }) => {
    const rows = samples.filter(sample => sample.channel === id)
    return !rows.some(row => row.expected !== 0) || rows.some(row => {
      if (!row.accepted) return row.expected !== 0
      const parsed = parsePaymentText(row.title, row.text, Date.now())
      if (!parsed) return row.expected !== 0
      const actual = parsed.flowType === 'EXPENSE' ? -parsed.amountCents : parsed.amountCents
      return actual !== row.expected
    })
  }).map(({ label }) => label)
}
