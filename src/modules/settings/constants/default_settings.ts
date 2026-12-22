import type {
  AiProviderConfig,
  AutoAccountingSettings,
  BudgetSettings,
  FeatureSettings,
  NotificationSettings,
} from '../models/settings'

export const SETTINGS_KEYS = {
  autoAccounting: 'settings:auto_accounting_v1',
  notifications: 'settings:notifications_v1',
  features: 'settings:features_v1',
  ai: 'settings:ai_config_v1',
  budget: 'settings:budget_v1',
} as const

export const DEFAULT_AUTO_ACCOUNTING: AutoAccountingSettings = {
  enabled: true,
  startedAt: null,
  channels: {
    sms: true,
    wechat: true,
    alipay: true,
    unionpay: true,
    jd: true,
    taobao: true,
    meituan: true,
    douyin: true,
  },
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  dailyReminderEnabled: true,
  dailyReminderTime: '20:30',
  dailyReportEnabled: true,
  weeklyReportEnabled: true,
  monthlyReportEnabled: true,
  yearlyReportEnabled: false,
}

export const DEFAULT_FEATURES: FeatureSettings = {
  cardServiceRecommend: true,
  smsQuickEntry: true,
  dailyReportEntry: true,
  batchCategoryEdit: true,
  aiFabEnabled: true,
  privacyMaskDefault: false,
}

export const DEFAULT_AI_CONFIG: AiProviderConfig = {
  provider: 'deepseek',
  endpoint: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
}

export const DEFAULT_BUDGET: BudgetSettings = {
  monthlyBudgetCents: null,
}

export const AUTO_ACCOUNTING_CHANNELS: Array<{
  id: keyof AutoAccountingSettings['channels']
  label: string
  description: string
}> = [
  {
    id: 'sms',
    label: '短信',
    description: '授权后识别服务短信中的收支，历史对账需另行确认',
  },
  {
    id: 'wechat',
    label: '微信',
    description: '监听微信支付通知并自动入账（需通知使用权）',
  },
  {
    id: 'alipay',
    label: '支付宝',
    description: '监听支付宝支付通知并自动入账',
  },
  {
    id: 'unionpay',
    label: '云闪付',
    description: '监听云闪付通知并自动入账',
  },
  {
    id: 'jd',
    label: '京东',
    description: '监听京东支付通知并自动入账',
  },
  {
    id: 'taobao',
    label: '淘宝',
    description: '识别淘宝、天猫实付与退款通知',
  },
  {
    id: 'meituan',
    label: '美团',
    description: '监听美团支付通知并自动入账',
  },
  {
    id: 'douyin',
    label: '抖音',
    description: '识别抖音支付、订单实付与退款通知',
  },
]
