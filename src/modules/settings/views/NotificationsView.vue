<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'
import {
  ensureNotificationPermission,
  syncLocalNotifications,
} from '../../auto_accounting/services/local_notification_scheduler'
import { isNativePlatform } from '../../../shared/platform/native_runtime'

const store = useSettingsStore()
const { notifications } = storeToRefs(store)
const permissionHint = ref('')

onMounted(() => {
  void store.initialize()
})

async function requestPushPermission(): Promise<void> {
  const granted = await ensureNotificationPermission()
  if (!granted) {
    permissionHint.value = '未获得通知权限，可稍后在系统设置中开启。'
    return
  }
  await syncLocalNotifications(notifications.value)
  permissionHint.value = isNativePlatform()
    ? '已获得系统通知权限，本地提醒已按偏好调度。'
    : '已获得浏览器通知权限。定时提醒仅在 Android / iOS App 中可靠调度。'
}
</script>

<template>
  <div class="page">
    <p class="hint">
      开启后将按偏好调度本地系统通知（每日提醒与周期账单）。Android / iOS 使用本地推送；Web 仅保存偏好。
    </p>

    <section class="list-card">
      <SettingsToggleRow
        :model-value="notifications.dailyReminderEnabled"
        description="开启后，将在每日固定时间提醒您记账"
        title="每日记账提醒"
        @update:model-value="(value) => store.patchNotifications({ dailyReminderEnabled: value })"
      />
      <label class="time-row">
        <span>提醒时间</span>
        <input
          :value="notifications.dailyReminderTime"
          type="time"
          @change="
            store.patchNotifications({
              dailyReminderTime: ($event.target as HTMLInputElement).value || '20:30',
            })
          "
        />
      </label>
    </section>

    <p class="hint">周期账单提醒</p>
    <section class="list-card">
      <SettingsToggleRow
        :model-value="notifications.dailyReportEnabled"
        description="每日上午 9:00 提醒查看记账日报"
        title="记账日报分析"
        @update:model-value="(value) => store.patchNotifications({ dailyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.weeklyReportEnabled"
        description="每周一上午 9:00 提醒查看周报"
        title="记账周报"
        @update:model-value="(value) => store.patchNotifications({ weeklyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.monthlyReportEnabled"
        description="每月 1 号上午 9:00 提醒查看月报"
        title="记账月报"
        @update:model-value="(value) => store.patchNotifications({ monthlyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.yearlyReportEnabled"
        description="每年 1 月 1 日上午提醒查看年报"
        title="记账年报"
        @update:model-value="(value) => store.patchNotifications({ yearlyReportEnabled: value })"
      />
    </section>

    <button class="ghost" type="button" @click="requestPushPermission">申请系统通知权限</button>
    <p v-if="permissionHint" class="hint">{{ permissionHint }}</p>
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 12px;
}

.hint {
  margin: 0;
  padding: 0 6px;
  color: var(--muted);
  font-size: 0.62rem;
  line-height: 1.5;
}

.list-card {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.time-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.78rem;
}

.time-row input {
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 0.86rem;
  font-weight: 800;
}

.ghost {
  min-height: 42px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  color: var(--primary);
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}
</style>
