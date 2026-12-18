import type { PluginListenerHandle } from '@capacitor/core'
import { AutoAccounting, type RawPaymentEvent } from '../../../plugins/auto_accounting'
import { isNativePlatform } from '../../../shared/platform/native_runtime'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { resolveChannelFromPackage } from './channel_packages'
import { parsePaymentText, toAutoAccountingDraft } from './payment_parser'
import { syncLocalNotifications } from './local_notification_scheduler'

let paymentListener: PluginListenerHandle | null = null
let started = false

export async function startNativeIntegrations(): Promise<void> {
  if (started) return
  started = true

  const settingsStore = useSettingsStore()
  await settingsStore.initialize()
  await syncLocalNotifications(settingsStore.notifications)

  if (!isNativePlatform()) return

  paymentListener = await AutoAccounting.addListener(
    'paymentDetected',
    (event) => {
      void handlePaymentEvent(event)
    },
  )
}

export async function stopNativeIntegrations(): Promise<void> {
  if (paymentListener) {
    await paymentListener.remove()
    paymentListener = null
  }
  started = false
}

export async function handlePaymentEvent(event: RawPaymentEvent): Promise<boolean> {
  const settingsStore = useSettingsStore()
  await settingsStore.initialize()

  if (!settingsStore.autoAccounting.enabled) return false

  const channel = resolveChannelFromPackage(event.packageName, event.channel)
  if (!channel) return false
  if (!settingsStore.autoAccounting.channels[channel]) return false

  const parsed = parsePaymentText(event.title, event.text, event.postedAt)
  if (!parsed) return false

  const draft = await toAutoAccountingDraft(channel, parsed, event.eventId)
  const transactionStore = useTransactionStore()
  await transactionStore.initialize()
  const result = await transactionStore.importTransactions(
    [draft],
    `auto:${channel}:${Date.now()}`,
  )
  return result.inserted > 0
}

export async function getAutoAccountingPermissionState(): Promise<{
  notificationAccess: boolean
  smsPermission: boolean
  native: boolean
}> {
  if (!isNativePlatform()) {
    return { notificationAccess: false, smsPermission: false, native: false }
  }
  const [notificationAccess, smsPermission] = await Promise.all([
    AutoAccounting.checkNotificationAccess(),
    AutoAccounting.checkSmsPermission(),
  ])
  return {
    notificationAccess: notificationAccess.granted,
    smsPermission: smsPermission.granted,
    native: true,
  }
}

export async function openNotificationAccessSettings(): Promise<void> {
  await AutoAccounting.openNotificationAccessSettings()
}

export async function requestSmsPermission(): Promise<boolean> {
  const result = await AutoAccounting.requestSmsPermission()
  return result.granted
}
