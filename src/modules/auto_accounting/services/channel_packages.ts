import type { AutoAccountingChannel } from '../../settings/models/settings'
import type { AutoAccountingNativeChannel } from '../../../plugins/auto_accounting'

/** 支付 App 包名 → 渠道映射（Android） */
const PACKAGE_CHANNEL_MAP: Record<string, AutoAccountingChannel> = {
  'com.tencent.mm': 'wechat',
  'com.eg.android.AlipayGphone': 'alipay',
  'com.eg.android.AlipayGphoneRC': 'alipay',
  'com.unionpay': 'unionpay',
  'com.unionpay.tsmservice': 'unionpay',
  'com.jingdong.app.mall': 'jd',
  'com.jd.jrapp': 'jd',
  'com.sankuai.meituan': 'meituan',
  'com.sankuai.meituan.takeoutnew': 'meituan',
}

const SOURCE_TAGS: Record<AutoAccountingChannel, string> = {
  sms: '短信自动记账',
  wechat: '微信通知记账',
  alipay: '支付宝通知记账',
  unionpay: '云闪付通知记账',
  jd: '京东通知记账',
  meituan: '美团通知记账',
}

const ACCOUNT_IDS: Record<AutoAccountingChannel, string> = {
  sms: 'account:bank',
  wechat: 'account:wechat',
  alipay: 'account:alipay',
  unionpay: 'account:bank',
  jd: 'account:alipay',
  meituan: 'account:wechat',
}

export function resolveChannelFromPackage(
  packageName: string,
  hinted: AutoAccountingNativeChannel,
): AutoAccountingChannel | null {
  if (hinted === 'sms') return 'sms'
  if (hinted !== 'unknown' && hinted in ACCOUNT_IDS) {
    return hinted as AutoAccountingChannel
  }
  return PACKAGE_CHANNEL_MAP[packageName] ?? null
}

export function sourceTagForChannel(channel: AutoAccountingChannel): string {
  return SOURCE_TAGS[channel]
}

export function accountIdForChannel(channel: AutoAccountingChannel): string {
  return ACCOUNT_IDS[channel]
}

export function watchedPackageNames(): string[] {
  return Object.keys(PACKAGE_CHANNEL_MAP)
}
