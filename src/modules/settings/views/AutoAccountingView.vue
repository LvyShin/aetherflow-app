<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { AUTO_ACCOUNTING_CHANNELS } from '../constants/default_settings'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'
import {
  getAutoAccountingPermissionState,
  openNotificationAccessSettings,
  requestSmsPermission,
} from '../../auto_accounting/services/auto_accounting_runtime'
import { isNativePlatform } from '../../../shared/platform/native_runtime'

const store = useSettingsStore()
const { autoAccounting, autoAccountingDays, loading } = storeToRefs(store)

const notificationAccess = ref(false)
const smsPermission = ref(false)
const native = ref(false)
let permissionTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  void store.initialize()
  void refreshPermissions()
  if (isNativePlatform()) {
    permissionTimer = setInterval(() => {
      void refreshPermissions()
    }, 2500)
  }
})

onUnmounted(() => {
  if (permissionTimer) clearInterval(permissionTimer)
})

async function refreshPermissions(): Promise<void> {
  const state = await getAutoAccountingPermissionState()
  notificationAccess.value = state.notificationAccess
  smsPermission.value = state.smsPermission
  native.value = state.native
}

async function enableNotificationAccess(): Promise<void> {
  await openNotificationAccessSettings()
  await refreshPermissions()
}

async function enableSmsPermission(): Promise<void> {
  await requestSmsPermission()
  await refreshPermissions()
}
</script>

<template>
  <div class="page">
    <section class="hero-card">
      <span>您已累计</span>
      <strong>
        {{ autoAccountingDays }}
        <small>天自动记账</small>
      </strong>
      <div class="badge">本地优先 · 数据不共享第三方</div>
      <p>
        开启后将在 Android 原生端监听支付通知与交易短信，解析金额、时间、商户并自动生成账单（externalId
        去重）。Web 端仅保存偏好；iOS 受系统限制暂不支持通知监听。
      </p>
      <SettingsToggleRow
        :model-value="autoAccounting.enabled"
        description="关闭后停止自动入账，累计天数保留"
        title="启用自动记账"
        @update:model-value="store.setAutoAccountingEnabled"
      />
    </section>

    <template v-if="native">
      <p class="section-label">系统权限</p>
      <section class="list-card permission-card">
        <div class="permission-row">
          <div>
            <strong>通知使用权</strong>
            <p>用于读取微信 / 支付宝等支付通知</p>
          </div>
          <button
            class="action"
            type="button"
            :disabled="notificationAccess"
            @click="enableNotificationAccess"
          >
            {{ notificationAccess ? '已开启' : '去开启' }}
          </button>
        </div>
        <div class="permission-row">
          <div>
            <strong>短信权限</strong>
            <p>用于解析银行交易短信</p>
          </div>
          <button
            class="action"
            type="button"
            :disabled="smsPermission"
            @click="enableSmsPermission"
          >
            {{ smsPermission ? '已授权' : '申请授权' }}
          </button>
        </div>
      </section>
    </template>
    <p v-else class="hint">当前为 Web 环境：偏好可保存，监听仅在 Android App 生效。</p>

    <p class="section-label">来源</p>
    <section class="list-card">
      <div v-if="loading" class="empty">加载中…</div>
      <SettingsToggleRow
        v-for="channel in AUTO_ACCOUNTING_CHANNELS"
        :key="channel.id"
        :description="channel.description"
        :model-value="autoAccounting.channels[channel.id]"
        :title="channel.label"
        @update:model-value="(value) => store.setAutoAccountingChannel(channel.id, value)"
      />
    </section>
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 12px;
}

.hero-card,
.list-card {
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.hero-card {
  display: grid;
  gap: 10px;
  padding: 20px 16px 8px;
  text-align: center;
}

.hero-card > span {
  color: var(--muted);
  font-size: 0.78rem;
}

.hero-card strong {
  color: var(--primary);
  font-size: 2.6rem;
  letter-spacing: -0.04em;
}

.hero-card strong small {
  margin-left: 4px;
  color: var(--text);
  font-size: 0.95rem;
}

.badge {
  justify-self: center;
  padding: 5px 10px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.62rem;
  font-weight: 700;
}

.hero-card p,
.hint {
  margin: 0;
  color: var(--muted);
  font-size: 0.66rem;
  line-height: 1.6;
  text-align: left;
}

.hint {
  padding: 0 6px;
}

.section-label {
  margin: 4px 0 0;
  padding: 0 6px;
  color: var(--muted);
  font-size: 0.62rem;
  font-weight: 700;
}

.list-card {
  overflow: hidden;
}

.permission-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-top: 1px solid var(--line);
}

.permission-row:first-child {
  border-top: 0;
}

.permission-row strong {
  display: block;
  color: var(--text);
  font-size: 0.86rem;
}

.permission-row p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 0.62rem;
}

.action {
  flex-shrink: 0;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--primary);
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
}

.action:disabled {
  border-color: var(--line);
  background: transparent;
  color: var(--muted);
  cursor: default;
}

.empty {
  padding: 16px;
  color: var(--muted);
  font-size: 0.7rem;
  text-align: center;
}
</style>
