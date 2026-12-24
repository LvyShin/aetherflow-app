import type { RawPaymentEvent } from '../../../plugins/auto_accounting'
import { parsePaymentText } from './payment_parser'

/** 折叠通知里可能叠了多笔成交；整段解析失败时按行拆开，避免后一笔被前一笔金额挡住。 */
export function expandPaymentEvents(event: RawPaymentEvent): RawPaymentEvent[] {
  if (parsePaymentText(event.title, event.text, event.postedAt)) return [event]
  const lines = event.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const receipts = lines.flatMap((text, index) => (
    parsePaymentText(event.title, text, event.postedAt)
      ? [{ ...event, text, eventId: `${event.eventId}:${index}` }]
      : []
  ))
  return receipts.length ? receipts : [event]
}
