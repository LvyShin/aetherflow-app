import { WebPlugin } from '@capacitor/core'
import type {
  AccountingDiagnostics,
  AutoAccountingPlugin,
  PendingPaymentEventsResult,
  PermissionStatusResult,
} from './definitions'

export class AutoAccountingWeb extends WebPlugin implements AutoAccountingPlugin {
  async getAccountingPermissions(): Promise<never> {
    throw this.unimplemented('仅 Android 支持支付权限设置')
  }

  async setDebugMode(): Promise<void> {}

  async getReviewConsent() {
    return { enabled: false, sms: false }
  }

  async setReviewConsent(): Promise<never> {
    throw this.unimplemented('仅 Android 支持自动对账')
  }

  async scanRecentPayments(): Promise<never> {
    throw this.unimplemented('仅 Android 支持自动对账')
  }

  async getDiagnostics(): Promise<AccountingDiagnostics> {
    throw this.unimplemented('仅 Android 支持监听诊断')
  }

  async reconnectListener(): Promise<void> {
    throw this.unimplemented('仅 Android 支持重连监听')
  }

  async testListener(): Promise<void> {
    throw this.unimplemented('仅 Android 支持监听自检')
  }

  async testSamples(): Promise<never> {
    throw this.unimplemented('仅 Android 支持原生筛选自检')
  }

  async openNotificationAccessSettings(): Promise<void> {
    throw this.unimplemented('Web 端不支持通知使用权设置')
  }

  async openChannelSettings(): Promise<void> {
    throw this.unimplemented('仅 Android 支持支付应用通知设置')
  }

  async requestSmsPermission(): Promise<PermissionStatusResult> {
    return { granted: false }
  }

  async reviewBankSms(): Promise<never> {
    throw this.unimplemented('仅 Android 支持短信对账')
  }

  async getPendingEvents(): Promise<PendingPaymentEventsResult> {
    return { events: [] }
  }

  async finishEvent(): Promise<void> {
    throw this.unimplemented('仅 Android 支持确认支付事件')
  }
}
