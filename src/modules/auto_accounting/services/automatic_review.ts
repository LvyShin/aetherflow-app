import { ref, shallowRef } from 'vue'
import { AutoAccounting, type PaymentOutcome, type ReviewConsent } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'
import { AUTO_ACCOUNTING_CHANNELS } from '../../settings/constants/default_settings'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { reviewStart } from '../../transactions/services/reconciliation'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { classifyDevicePayments, prepareDeviceReview, type DeviceCandidate } from './device_review'

interface DeviceReviewResult {
  end: number
  inserted: number
  known: number
  deleted: number
  duplicates: number
  unparsed: number
  pending: DeviceCandidate[]
  truncated: boolean
  smsUnavailable: boolean
  notificationsUnavailable: boolean
  notificationTrayUnavailable: boolean
}

export const reviewConsent = shallowRef<ReviewConsent>({ enabled: false, sms: false })
export const deviceResult = shallowRef<DeviceReviewResult>()
export const lastAddition = shallowRef<{ end: number; count: number }>()
export const deviceMessage = ref('')
export const scanning = ref(false)
export const changingConsent = ref(false)
export const manualReviewBusy = ref(false)
let active: Promise<void> | undefined
let revision = 0
let outcomes = new Map<string, PaymentOutcome>()

function sources() {
  const settings = useSettingsStore()
  if (settings.error || !settings.autoAccounting.enabled) return []
  return AUTO_ACCOUNTING_CHANNELS.map(item => item.id).filter(id => settings.autoAccounting.channels[id])
}

export async function changeReviewConsent(enabled: boolean): Promise<void> {
  if (changingConsent.value || getPlatformName() !== 'android') return
  changingConsent.value = true
  revision++
  deviceMessage.value = ''
  try {
    if (enabled) await useSettingsStore().initialize()
    if (enabled && !sources().length) {
      deviceMessage.value = '请先开启自动记账和至少一个来源。'
      return
    }
    reviewConsent.value = await AutoAccounting.setReviewConsent({ enabled, sms: enabled && sources().includes('sms') })
    deviceResult.value = undefined
    lastAddition.value = undefined
    outcomes.clear()
    if (!enabled) deviceMessage.value = '已关闭自动扫描，不会撤销已补录流水。'
  } catch (error) {
    deviceMessage.value = error instanceof Error ? error.message : '未能切换自动对账，请重试。'
    return
  } finally {
    changingConsent.value = false
  }
  if (enabled) {
    await active
    await runDeviceReview()
  }
}

// 进入页面、冷启动和恢复前台可能重叠，共用一次查询和一次写入。
export function runDeviceReview(): Promise<void> {
  if (active) return active
  if (manualReviewBusy.value || changingConsent.value || getPlatformName() !== 'android') return Promise.resolve()
  scanning.value = true
  const version = revision
  active = scan(version).catch(() => {
    if (version === revision) deviceMessage.value = '自动对账未完成，请核对账本后重试。'
  }).finally(() => {
    scanning.value = false
    active = undefined
  })
  return active
}

/** 队列与扫描看到同一条候选时，不能绕过人工复核再次按实时规则自动入账。 */
export async function deviceReviewOutcome(eventId: string): Promise<PaymentOutcome | undefined> {
  if (active) await active
  return outcomes.get(eventId)
}

async function scan(version: number): Promise<void> {
  const consent = await AutoAccounting.getReviewConsent()
  if (version !== revision) return
  reviewConsent.value = consent
  if (!consent.enabled) {
    deviceResult.value = undefined
    lastAddition.value = undefined
    outcomes.clear()
    return
  }
  const settings = useSettingsStore()
  const ledger = useTransactionStore()
  await settings.initialize()
  if (version !== revision) return
  const channels = sources()
  if (!channels.length || ledger.loading || ledger.error) {
    deviceMessage.value = '自动对账已暂停，请检查账本、自动记账和来源开关。'
    return
  }
  const scope = channels.filter(id => id !== 'sms' || consent.sms)
  if (!scope.length) {
    deviceMessage.value = '当前未授权短信自动对账，且没有开启的通知来源。'
    return
  }
  const input = await AutoAccounting.scanRecentPayments({ channels: scope })
  const start = reviewStart(input.end)
  const allowed = scope.filter(id => id === 'sms' ? !input.smsUnavailable : !input.notificationsUnavailable)
  const { candidates, unparsed } = await prepareDeviceReview(input, allowed)
  // 已确认消费的通知没有可回读原文，仅在本次会话内沿用脱敏待核项。
  const ids = new Set(candidates.map(row => row.eventId))
  for (const row of deviceResult.value?.pending ?? []) {
    if (row.channel !== 'sms' && allowed.includes(row.channel) && !ids.has(row.eventId)
      && row.draft.transactedAt >= start && row.draft.transactedAt <= input.end) {
      candidates.push({ ...row, trusted: false })
    }
  }
  if (version !== revision) return
  if (start !== reviewStart(Date.now()) || input.end > Date.now() || ledger.loading || ledger.error
    || sources().join() !== channels.join()) {
    deviceMessage.value = '日期、账本或来源已变化，请重新扫描。'
    return
  }
  // 最终复核到现有仓库的同步 SQLite 事务之间不让出执行权。
  const { accepted, pending, known, deleted, duplicates } = classifyDevicePayments(candidates, input.end)
  const pendingIds = new Set(pending.map(row => row.draft.externalId))
  outcomes = new Map(unparsed.map(id => [id, 'unparsed']))
  for (const { eventId, draft } of candidates) {
    outcomes.set(eventId, pendingIds.has(draft.externalId) ? 'unparsed' : 'duplicate')
  }
  // 持久化失败时不能由队列二次写入或错误确认成功。
  for (const row of accepted) outcomes.set(row.eventId, 'failed')
  const result = accepted.length
    ? await ledger.importTransactions(accepted.map(row => row.draft), `review:device:${crypto.randomUUID()}`)
    : { inserted: 0, duplicates: 0 }
  if (version !== revision) return
  for (const row of accepted) outcomes.set(row.eventId, 'duplicate')
  if (result.inserted) lastAddition.value = { end: input.end, count: result.inserted }
  else if (lastAddition.value && lastAddition.value.end < start) lastAddition.value = undefined
  deviceMessage.value = ''
  deviceResult.value = {
    end: input.end, known, deleted, pending, unparsed: unparsed.length,
    inserted: result.inserted, duplicates: duplicates + result.duplicates,
    truncated: input.truncated, smsUnavailable: input.smsUnavailable, notificationsUnavailable: input.notificationsUnavailable,
    notificationTrayUnavailable: !!input.notificationTrayUnavailable,
  }
}
