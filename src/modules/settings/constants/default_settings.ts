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
    description: '解析交易短信中的收支信息并自动记录账单（需原生能力）',
  },
  {
    id: 'wechat',
    label: '微信',
    description: '解析微信账单并自动记录（代扣及免密支付暂不支持）',
  },
  {
    id: 'alipay',
    label: '支付宝',
    description: '解析支付宝账单信息并自动记录账单',
  },
  {
    id: 'unionpay',
    label: '云闪付',
    description: '解析云闪付账单并自动记录',
  },
  {
    id: 'jd',
    label: '京东',
    description: '解析京东账单并自动记录',
  },
  {
    id: 'meituan',
    label: '美团',
    description: '解析美团账单并自动记录',
  },
]
