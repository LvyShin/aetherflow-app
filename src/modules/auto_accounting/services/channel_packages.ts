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
  'com.taobao.taobao': 'taobao',
  'com.tmall.wireless': 'taobao',
  'com.sankuai.meituan': 'meituan',
  'com.sankuai.meituan.takeoutnew': 'meituan',
  'com.ss.android.ugc.aweme': 'douyin',
  'com.ss.android.ugc.aweme.lite': 'douyin',
}

const SOURCE_TAGS: Record<AutoAccountingChannel, string> = {
  sms: '短信自动记账',
  wechat: '微信通知记账',
  alipay: '支付宝通知记账',
  unionpay: '云闪付通知记账',
  jd: '京东通知记账',
  taobao: '淘宝通知记账',
  meituan: '美团通知记账',
  douyin: '抖音通知记账',
}

const CHANNEL_HINTS: Partial<Record<AutoAccountingChannel, RegExp>> = {
  wechat: /微信|财付通/,
  alipay: /支付宝/,
  unionpay: /云闪付|银联/,
  jd: /京东|京东金融/,
  taobao: /淘宝|天猫/,
  meituan: /美团/,
  douyin: /抖音|抖付/,
}

export function relatedChannels(text: string): AutoAccountingChannel[] {
  return (Object.keys(CHANNEL_HINTS) as AutoAccountingChannel[])
    .filter((key) => CHANNEL_HINTS[key]?.test(text))
}

export function resolveChannelFromPackage(
  packageName: string,
  hinted: AutoAccountingNativeChannel,
): AutoAccountingChannel | null {
  if (hinted === 'sms' && packageName === 'android.telephony.sms') return 'sms'
  return Object.hasOwn(PACKAGE_CHANNEL_MAP, packageName) ? PACKAGE_CHANNEL_MAP[packageName] : null
}

export function sourceTagForChannel(channel: AutoAccountingChannel): string {
  return SOURCE_TAGS[channel]
}

export function accountIdForChannel(channel: AutoAccountingChannel, text = ''): string {
  if (channel === 'sms' || channel === 'unionpay') {
    if (/招商银行|招行|^(?:\+?86)?95555\b/.test(text)) return 'account:bank'
    // 服务短信还可能来自钱包、运营商等，不能一律挂在银行卡账户下。
    if (channel === 'unionpay' || /银行|农信|信用社|储蓄卡|信用卡|借记卡|尾号|^(?:\+?86)?(?:955|96)\d+\b/.test(text)) {
      return 'account:card'
    }
  }
  if (channel === 'wechat' || channel === 'alipay') return `account:${channel}`
  if (/微信支付|微信付款/.test(text)) return 'account:wechat'
  if (/支付宝/.test(text)) return 'account:alipay'
  return 'account:platform'
}

export function watchedPackageNames(): string[] {
  return Object.keys(PACKAGE_CHANNEL_MAP)
}
