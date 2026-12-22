import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useLocalDay } from '../../../shared/composables/use_local_day'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_AUTO_ACCOUNTING,
  DEFAULT_BUDGET,
  DEFAULT_FEATURES,
  DEFAULT_NOTIFICATIONS,
} from '../constants/default_settings'
import type {
  AiProviderConfig,
  AutoAccountingChannel,
  AutoAccountingSettings,
  BudgetSettings,
  FeatureSettings,
  NotificationSettings,
} from '../models/settings'
import { syncLocalNotifications } from '../../auto_accounting/services/local_notification_scheduler'
import { SqliteSettingsRepository } from '../repositories/sqlite_settings_repository'
import { accountingDaysThrough, startAccountingIfNeeded, toggleAccountingDays } from '../services/auto_accounting_days'

const repository = new SqliteSettingsRepository()

export const useSettingsStore = defineStore('settings', () => {
  const transactionStore = useTransactionStore()
  const { today, refresh } = useLocalDay()
  const autoAccounting = ref<AutoAccountingSettings>(structuredClone(DEFAULT_AUTO_ACCOUNTING))
  const notifications = ref<NotificationSettings>(structuredClone(DEFAULT_NOTIFICATIONS))
  const features = ref<FeatureSettings>(structuredClone(DEFAULT_FEATURES))
  const ai = ref<AiProviderConfig>(structuredClone(DEFAULT_AI_CONFIG))
  const budget = ref<BudgetSettings>(structuredClone(DEFAULT_BUDGET))
  const loading = ref(false)
  const error = ref('')
  let initialized = false
  let notificationsSynced = false
  let initializePromise: Promise<void> | null = null

  const autoAccountingDays = computed(() => accountingDaysThrough(autoAccounting.value, today.value).days)

  const monthlyBudgetYuan = computed(() =>
    budget.value.monthlyBudgetCents == null
      ? null
      : budget.value.monthlyBudgetCents / 100,
  )

  async function initialize(): Promise<void> {
    refresh()
    if (initialized) return
    if (initializePromise) return initializePromise
    initializePromise = doInitialize()
    try {
      await initializePromise
    } finally {
      initializePromise = null
    }
  }

  async function reload(): Promise<void> {
    initialized = false
    await initialize()
  }

  async function doInitialize(): Promise<void> {
    loading.value = true
    error.value = ''
    try {
      await transactionStore.initialize()
      await repository.initialize()
      const snapshot = await repository.loadSnapshot()
      autoAccounting.value = snapshot.autoAccounting
      notifications.value = snapshot.notifications
      features.value = snapshot.features
      ai.value = snapshot.ai
      budget.value = snapshot.budget
      if (startAccountingIfNeeded(autoAccounting.value, refresh())) {
        await persist()
      }
      if (features.value.privacyMaskDefault && !transactionStore.privacyMode) {
        transactionStore.togglePrivacy()
      }
      initialized = true
      if (!notificationsSynced) {
        notificationsSynced = true
        void syncLocalNotifications(notifications.value)
      }
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '设置初始化失败'
    } finally {
      loading.value = false
    }
  }

  async function persist(): Promise<void> {
    await repository.saveSnapshot({
      autoAccounting: autoAccounting.value,
      notifications: notifications.value,
      features: features.value,
      ai: ai.value,
      budget: budget.value,
    })
  }

  async function setAutoAccountingEnabled(enabled: boolean): Promise<void> {
    if (!initialized) await initialize()
    if (!initialized || enabled === autoAccounting.value.enabled) return
    toggleAccountingDays(autoAccounting.value, enabled, refresh())
    await persist()
  }

  async function setAutoAccountingChannel(
    channel: AutoAccountingChannel,
    enabled: boolean,
  ): Promise<void> {
    autoAccounting.value.channels[channel] = enabled
    await persist()
  }

  async function patchNotifications(
    patch: Partial<NotificationSettings>,
  ): Promise<void> {
    notifications.value = { ...notifications.value, ...patch }
    await persist()
    await syncLocalNotifications(notifications.value)
  }

  async function patchFeatures(patch: Partial<FeatureSettings>): Promise<void> {
    features.value = { ...features.value, ...patch }
    await persist()
  }

  async function saveAiConfig(config: AiProviderConfig): Promise<void> {
    ai.value = {
      ...config,
      endpoint: config.endpoint.trim().replace(/\/$/, ''),
      apiKey: config.apiKey.trim(),
      model: config.model.trim(),
    }
    await persist()
  }

  async function setMonthlyBudgetYuan(yuan: number | null): Promise<void> {
    budget.value.monthlyBudgetCents =
      yuan == null || !Number.isFinite(yuan) || yuan <= 0
        ? null
        : Math.round(yuan * 100)
    await persist()
  }

  return {
    autoAccounting,
    notifications,
    features,
    ai,
    budget,
    loading,
    error,
    autoAccountingDays,
    monthlyBudgetYuan,
    initialize,
    reload,
    setAutoAccountingEnabled,
    setAutoAccountingChannel,
    patchNotifications,
    patchFeatures,
    saveAiConfig,
    setMonthlyBudgetYuan,
  }
})
