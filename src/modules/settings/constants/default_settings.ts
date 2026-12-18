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
    unionpay: false,
    jd: false,
    meituan: false,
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
    label: '短信通知',
    description: 'Android 解析银行交易短信并自动入账（需短信权限）',
  },
  {
    id: 'wechat',
    label: '微信',
    description: 'Android 监听微信支付通知并自动入账（需通知使用权）',
  },
  {
    id: 'alipay',
    label: '支付宝',
    description: 'Android 监听支付宝支付通知并自动入账',
  },
  {
    id: 'unionpay',
    label: '云闪付',
    description: 'Android 监听云闪付通知并自动入账',
  },
  {
    id: 'jd',
    label: '京东',
    description: 'Android 监听京东支付通知并自动入账',
  },
  {
    id: 'meituan',
    label: '美团',
    description: 'Android 监听美团支付通知并自动入账',
  },
]
