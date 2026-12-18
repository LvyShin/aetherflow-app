import { WebPlugin } from '@capacitor/core'
import type {
  AutoAccountingPlugin,
  PermissionStatusResult,
  RawPaymentEvent,
} from './definitions'

export class AutoAccountingWeb extends WebPlugin implements AutoAccountingPlugin {
  async checkNotificationAccess(): Promise<PermissionStatusResult> {
    return { granted: false }
  }

  async openNotificationAccessSettings(): Promise<void> {
    this.unimplemented('Web 端不支持通知使用权设置')
  }

  async checkSmsPermission(): Promise<PermissionStatusResult> {
    return { granted: false }
  }

  async requestSmsPermission(): Promise<PermissionStatusResult> {
    return { granted: false }
  }

  /** 供单元测试注入模拟事件 */
  emitMockPayment(event: RawPaymentEvent): void {
    void this.notifyListeners('paymentDetected', event)
  }
}
