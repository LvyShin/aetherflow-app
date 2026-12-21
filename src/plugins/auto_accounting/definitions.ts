import type { AutoAccountingChannel } from '../../modules/settings/models/settings'

export type AutoAccountingNativeChannel = AutoAccountingChannel | 'unknown'

export interface RawPaymentEvent {
  channel: AutoAccountingNativeChannel
  packageName: string
  title: string
  text: string
  postedAt: number
  eventId: string
}

export interface PermissionStatusResult {
  granted: boolean
}

export interface PendingPaymentEventsResult {
  events: RawPaymentEvent[]
}

export interface ReviewConsent {
  enabled: boolean
  sms: boolean
}

export interface DevicePayments extends PendingPaymentEventsResult {
  end: number
  truncated: boolean
  smsUnavailable: boolean
  notificationsUnavailable: boolean
  notificationTrayUnavailable?: boolean
}

export type PaymentOutcome =
  | 'inserted'
  | 'duplicate'
  | 'disabled'
  | 'channelDisabled'
  | 'unsupported'
  | 'unparsed'
  | 'failed'

export type SignalReason = 'none' | 'empty' | 'filtered' | 'captured' | 'summary'

export interface PaymentSample {
  channel: AutoAccountingChannel
  title: string
  text: string
  accepted: boolean
  expected: number
}

export interface SourceDiagnostic {
  channel: AutoAccountingChannel
  at: number
  reason: SignalReason
  capturedAt: number
  outcome: AccountingDiagnostics['outcome'] | 'evicted'
}

export interface AccountingPermissions {
  notificationAccess: boolean
  connected: boolean
  reconnecting: boolean
  smsPermission: boolean
  blockedChannels: AutoAccountingChannel[]
}

export interface AccountingDiagnostics extends AccountingPermissions {
  notificationAt: number
  notificationChannel: AutoAccountingNativeChannel
  notificationReason: SignalReason
  smsAt: number
  smsReason: SignalReason
  capturedAt: number
  channel: AutoAccountingNativeChannel
  outcome: PaymentOutcome | 'none' | 'pending'
  pendingCount: number
  sources: SourceDiagnostic[]
  recentResults: Pick<SourceDiagnostic, 'at' | 'channel' | 'outcome'>[]
  overflowAt: number
}

export interface AutoAccountingPlugin {
  getAccountingPermissions(): Promise<AccountingPermissions>
  setDebugMode(options: { enabled: boolean }): Promise<void>
  getDiagnostics(): Promise<AccountingDiagnostics>
  reconnectListener(): Promise<void>
  testListener(): Promise<void>
  testSamples(): Promise<{ samples: PaymentSample[] }>
  openNotificationAccessSettings(): Promise<void>
  openChannelSettings(options: { channel: AutoAccountingChannel }): Promise<void>
  requestSmsPermission(): Promise<PermissionStatusResult>
  getReviewConsent(): Promise<ReviewConsent>
  setReviewConsent(options: ReviewConsent): Promise<ReviewConsent>
  scanRecentPayments(options: { channels: AutoAccountingChannel[] }): Promise<DevicePayments>
  reviewBankSms(): Promise<PendingPaymentEventsResult & { truncated: boolean; end: number }>
  getPendingEvents(): Promise<PendingPaymentEventsResult>
  finishEvent(options: { eventId: string; outcome: PaymentOutcome }): Promise<void>
  addListener(
    eventName: 'paymentAvailable',
    listenerFunc: () => void,
  ): Promise<import('@capacitor/core').PluginListenerHandle>
}
