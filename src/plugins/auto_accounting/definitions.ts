export type AutoAccountingNativeChannel =
  | 'sms'
  | 'wechat'
  | 'alipay'
  | 'unionpay'
  | 'jd'
  | 'meituan'
  | 'unknown'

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

export interface AutoAccountingPlugin {
  checkNotificationAccess(): Promise<PermissionStatusResult>
  openNotificationAccessSettings(): Promise<void>
  checkSmsPermission(): Promise<PermissionStatusResult>
  requestSmsPermission(): Promise<PermissionStatusResult>
  addListener(
    eventName: 'paymentDetected',
    listenerFunc: (event: RawPaymentEvent) => void,
  ): Promise<import('@capacitor/core').PluginListenerHandle>
}
