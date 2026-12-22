export type AutoAccountingChannel =
  | 'sms'
  | 'wechat'
  | 'alipay'
  | 'unionpay'
  | 'jd'
  | 'taobao'
  | 'meituan'
  | 'douyin'

export interface AutoAccountingSettings {
  enabled: boolean
  startedAt: number | null
  /** 切换开关时结算的总天数及最后计入的本地自然日序号，旧版仅有 startedAt。 */
  dayCounter?: { days: number; lastDay: number }
  channels: Record<AutoAccountingChannel, boolean>
}

export interface NotificationSettings {
  dailyReminderEnabled: boolean
  dailyReminderTime: string
  dailyReportEnabled: boolean
  weeklyReportEnabled: boolean
  monthlyReportEnabled: boolean
  yearlyReportEnabled: boolean
}

export interface FeatureSettings {
  cardServiceRecommend: boolean
  smsQuickEntry: boolean
  dailyReportEntry: boolean
  batchCategoryEdit: boolean
  aiFabEnabled: boolean
  privacyMaskDefault: boolean
}

export type AiProviderId =
  | 'deepseek'
  | 'openai'
  | 'gemini'
  | 'kimi'
  | 'zhipu'
  | 'ollama'

export interface AiProviderConfig {
  provider: AiProviderId
  endpoint: string
  apiKey: string
  model: string
}

export interface BudgetSettings {
  monthlyBudgetCents: number | null
}

export interface AppSettingsSnapshot {
  autoAccounting: AutoAccountingSettings
  notifications: NotificationSettings
  features: FeatureSettings
  ai: AiProviderConfig
  budget: BudgetSettings
}
