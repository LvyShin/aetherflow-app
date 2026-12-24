import { App } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import { ref } from 'vue'
import { AutoAccounting, type PaymentOutcome, type RawPaymentEvent } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { deviceReviewOutcome, runDeviceReview } from './automatic_review'
import { resolveChannelFromPackage } from './channel_packages'
import { expandPaymentEvents } from './payment_event_expand'
import { parsePaymentText, toAutoAccountingDraft } from './payment_parser'

let paymentListener: PluginListenerHandle | null = null
let resumeListener: PluginListenerHandle | null = null
let started = false
let processing = false
let requested = false
export const accountingError = ref('')

export async function startNativeIntegrations(): Promise<void> {
  if (started || getPlatformName() !== 'android') return
  started = true
  // 本地提醒由设置仓库单独调度，提醒权限或定时器故障不应阻塞支付接收。
  try {
    paymentListener = await AutoAccounting.addListener('paymentAvailable', () => {
      void processPendingPayments()
    })
    resumeListener = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void runDeviceReview()
        void processPendingPayments()
      }
    })
    void runDeviceReview()
    await processPendingPayments()
  } catch {
    accountingError.value = '无法启动支付事件监听，请重新打开应用'
    await stopNativeIntegrations()
  }
}

/** 同一时间只有一个消费者，读取期间到达的事件会触发下一轮。 */
export async function processPendingPayments(): Promise<void> {
  requested = true
  if (processing) return
  processing = true
  try {
    while (requested) {
      requested = false
      const { events } = await AutoAccounting.getPendingEvents()
      accountingError.value = ''
      for (const event of events) {
        const outcome = await handlePaymentEvent(event).catch(() => 'failed' as const)
        // 写入失败保留原始事件，下次恢复时用相同的 externalId 重试。
        await AutoAccounting.finishEvent({ eventId: event.eventId, outcome })
        if (outcome === 'failed') accountingError.value = '有事件处理失败，已保留待重试'
      }
    }
  } catch {
    accountingError.value = '支付队列读取或确认失败，请重试'
  } finally {
    processing = false
  }
}

export async function stopNativeIntegrations(): Promise<void> {
  if (paymentListener) {
    await paymentListener.remove()
    paymentListener = null
  }
  if (resumeListener) {
    await resumeListener.remove()
    resumeListener = null
  }
  started = false
}

export async function handlePaymentEvent(event: RawPaymentEvent): Promise<PaymentOutcome> {
  const settingsStore = useSettingsStore()
  await settingsStore.initialize()
  if (settingsStore.error) return 'failed'
  if (!settingsStore.autoAccounting.enabled) return 'disabled'

  const channel = resolveChannelFromPackage(event.packageName, event.channel)
  if (!channel) return 'unsupported'
  if (!settingsStore.autoAccounting.channels[channel]) return 'channelDisabled'

  const parts = expandPaymentEvents(event)
  if (parts.length === 1) return handleSinglePaymentEvent(parts[0], channel)

  const outcomes: PaymentOutcome[] = []
  for (const part of parts) outcomes.push(await handleSinglePaymentEvent(part, channel))
  if (outcomes.includes('failed')) return 'failed'
  if (outcomes.includes('inserted')) return 'inserted'
  if (outcomes.every((outcome) => outcome === 'duplicate')) return 'duplicate'
  if (outcomes.includes('unparsed')) return 'unparsed'
  return outcomes[0] ?? 'unparsed'
}

async function handleSinglePaymentEvent(
  event: RawPaymentEvent,
  channel: NonNullable<ReturnType<typeof resolveChannelFromPackage>>,
): Promise<PaymentOutcome> {
  const settingsStore = useSettingsStore()
  const parsed = parsePaymentText(event.title, event.text, event.postedAt)
  if (!parsed) return 'unparsed'

  const draft = await toAutoAccountingDraft(channel, parsed, event.eventId)
  const transactionStore = useTransactionStore()
  await transactionStore.initialize()
  const reviewed = await deviceReviewOutcome(event.eventId)
  if (!settingsStore.autoAccounting.enabled) return 'disabled'
  if (!settingsStore.autoAccounting.channels[channel]) return 'channelDisabled'
  if (reviewed) return reviewed
  const result = await transactionStore.importTransactions(
    [draft],
    `auto:${channel}:${Date.now()}`,
  )
  if (result.inserted === 0) return result.duplicates > 0 ? 'duplicate' : 'failed'
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('aetherflow-toast', {
        detail: `已自动记账 ¥${(parsed.amountCents / 100).toFixed(2)} · ${parsed.merchant}`,
      }),
    )
  }
  return 'inserted'
}
