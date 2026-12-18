<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'

const store = useSettingsStore()
const { notifications } = storeToRefs(store)

onMounted(() => {
  void store.initialize()
})

async function requestBrowserPermission(): Promise<void> {
  if (typeof Notification === 'undefined') {
    globalThis.alert('当前浏览器不支持系统通知')
    return
  }
  const permission = await Notification.requestPermission()
  globalThis.alert(
    permission === 'granted'
      ? '已获得浏览器通知权限。完整推送将在原生版接入。'
      : '未获得通知权限，可稍后在浏览器设置中开启。',
  )
}
</script>

<template>
  <div class="page">
    <p class="hint">开启后，将按偏好提醒记账（Web 版先保存设置，原生推送在 Phase 4）</p>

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

    <p class="hint">周期账单提醒（仅在有账单时推送）</p>
    <section class="list-card">
      <SettingsToggleRow
        :model-value="notifications.dailyReportEnabled"
        description="可在每日上午收到记账日报分析，帮您核对前一日收支"
        title="记账日报分析"
        @update:model-value="(value) => store.patchNotifications({ dailyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.weeklyReportEnabled"
        description="开启后，您将在每周一上午接收记账周报"
        title="记账周报"
        @update:model-value="(value) => store.patchNotifications({ weeklyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.monthlyReportEnabled"
        description="开启后，您将在每月 1 号上午接收记账月报"
        title="记账月报"
        @update:model-value="(value) => store.patchNotifications({ monthlyReportEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="notifications.yearlyReportEnabled"
        description="开启后，您将在每年 1 月 1 号接收记账年报"
        title="记账年报"
        @update:model-value="(value) => store.patchNotifications({ yearlyReportEnabled: value })"
      />
    </section>

    <button class="ghost" type="button" @click="requestBrowserPermission">申请浏览器通知权限</button>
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
