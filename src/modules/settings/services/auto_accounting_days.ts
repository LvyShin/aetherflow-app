import type { AutoAccountingSettings } from '../models/settings'

// 只把本地年月日映射到连续的日序号，不用两个当地零点之间的毫秒差计算天数。
function localDayNumber(time: number): number {
  const date = new Date(time)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

/** 旧版没有关闭时间，已关闭时只能确认首次启用当天，不能将停用期算入。 */
function readCounter(settings: AutoAccountingSettings) {
  const counter = settings.dayCounter
  if (
    counter && Number.isSafeInteger(counter.days) && counter.days > 0
    && Number.isSafeInteger(counter.lastDay)
  ) {
    return counter
  }
  const start = settings.startedAt
  if (start == null || !Number.isFinite(start) || start <= 0) return null
  const lastDay = localDayNumber(start)
  return Number.isFinite(lastDay) ? { days: 1, lastDay } : null
}

/** 平时只推算，切换开关时才把结果写回快照。 */
export function accountingDaysThrough(settings: AutoAccountingSettings, time: number) {
  const counter = readCounter(settings)
  const today = localDayNumber(time)
  if (!counter) return { days: settings.enabled ? 1 : 0, lastDay: today }
  if (!settings.enabled || today <= counter.lastDay) return counter
  return { days: counter.days + today - counter.lastDay, lastDay: today }
}

export function startAccountingIfNeeded(settings: AutoAccountingSettings, now: number): boolean {
  if (!settings.enabled || readCounter(settings)) return false
  settings.startedAt = now
  return true
}

export function toggleAccountingDays(settings: AutoAccountingSettings, enabled: boolean, now: number): void {
  const { days, lastDay } = accountingDaysThrough(settings, now)
  const today = localDayNumber(now)
  // 关闭时已按原状态结算；恢复时只补今天，不补中间的停用日。
  const addToday = enabled && (days === 0 || today > lastDay)
  settings.enabled = enabled
  if (enabled && days === 0) settings.startedAt = now
  settings.dayCounter = {
    days: addToday ? days + 1 : days,
    lastDay: Math.max(lastDay, today),
  }
}
