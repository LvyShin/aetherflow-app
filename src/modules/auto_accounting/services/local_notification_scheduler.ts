import { LocalNotifications } from '@capacitor/local-notifications'
import type { NotificationSettings } from '../../settings/models/settings'
import { getPlatformName, isNativePlatform } from '../../../shared/platform/native_runtime'

const NOTIFICATION_IDS = {
  dailyReminder: 41001,
  dailyReport: 41002,
  weeklyReport: 41003,
  monthlyReport: 41004,
  yearlyReport: 41005,
} as const

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!isNativePlatform()) {
    if (typeof Notification === 'undefined') return false
    if (Notification.permission === 'granted') return true
    const result = await Notification.requestPermission()
    return result === 'granted'
  }

  const current = await LocalNotifications.checkPermissions()
  if (current.display === 'granted') return true
  const requested = await LocalNotifications.requestPermissions()
  return requested.display === 'granted'
}

export async function syncLocalNotifications(
  settings: NotificationSettings,
): Promise<void> {
  if (!isNativePlatform()) return
  if (getPlatformName() === 'ios') {
    // iOS 同样支持 LocalNotifications；权限失败时静默跳过
  }

  await LocalNotifications.cancel({
    notifications: Object.values(NOTIFICATION_IDS).map((id) => ({ id })),
  })

  const granted = await ensureNotificationPermission()
  if (!granted) return

  const schedules: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = []

  if (settings.dailyReminderEnabled) {
    const { hour, minute } = parseTime(settings.dailyReminderTime)
    schedules.push({
      id: NOTIFICATION_IDS.dailyReminder,
      title: '记账提醒',
      body: '别忘了记录今天的收支',
      schedule: {
        on: { hour, minute },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { route: '/transactions' },
    })
  }

  if (settings.dailyReportEnabled) {
    schedules.push({
      id: NOTIFICATION_IDS.dailyReport,
      title: '记账日报',
      body: '打开 App 查看昨日收支分析',
      schedule: {
        on: { hour: 9, minute: 0 },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { route: '/reports' },
    })
  }

  if (settings.weeklyReportEnabled) {
    schedules.push({
      id: NOTIFICATION_IDS.weeklyReport,
      title: '记账周报',
      body: '本周收支摘要已就绪',
      schedule: {
        on: { weekday: 2, hour: 9, minute: 0 },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { route: '/reports' },
    })
  }

  if (settings.monthlyReportEnabled) {
    schedules.push({
      id: NOTIFICATION_IDS.monthlyReport,
      title: '记账月报',
      body: '本月收支摘要已就绪',
      schedule: {
        on: { day: 1, hour: 9, minute: 0 },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { route: '/reports' },
    })
  }

  if (settings.yearlyReportEnabled) {
    schedules.push({
      id: NOTIFICATION_IDS.yearlyReport,
      title: '记账年报',
      body: '打开 App 回顾全年收支',
      schedule: {
        on: { month: 1, day: 1, hour: 9, minute: 0 },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { route: '/reports' },
    })
  }

  if (schedules.length === 0) return
  await LocalNotifications.schedule({ notifications: schedules })
}

function parseTime(value: string): { hour: number; minute: number } {
  const [hourText = '20', minuteText = '30'] = value.split(':')
  const hour = Number.parseInt(hourText, 10)
  const minute = Number.parseInt(minuteText, 10)
  return {
    hour: Number.isFinite(hour) ? Math.min(23, Math.max(0, hour)) : 20,
    minute: Number.isFinite(minute) ? Math.min(59, Math.max(0, minute)) : 30,
  }
}
