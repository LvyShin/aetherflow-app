<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { AUTO_ACCOUNTING_CHANNELS } from '../constants/default_settings'
import type { AutoAccountingChannel } from '../models/settings'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'
import { accountingError, processPendingPayments } from '../../auto_accounting/services/auto_accounting_runtime'
import { AutoAccounting, type AccountingDiagnostics, type SignalReason } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'

const PaymentReconciliation = defineAsyncComponent(() => import('../../auto_accounting/components/PaymentReconciliation.vue'))
const store = useSettingsStore()
const { autoAccounting, autoAccountingDays, loading } = storeToRefs(store)
const disabledSources = computed(() => AUTO_ACCOUNTING_CHANNELS
  .filter(({ id }) => !autoAccounting.value.channels[id])
  .map(({ label }) => label).join('、'))

const native = getPlatformName() === 'android'
const state = ref<AccountingDiagnostics>()
const busy = ref(false)
const feedback = ref('')
const readError = ref(false)
const online = computed(() => state.value?.notificationAccess && state.value.connected)
const connectionLabel = computed(() => {
  if (!state.value) return '正在检测'
  if (!state.value.notificationAccess) return '未授权'
  if (online.value) return '已连接'
  return state.value.reconnecting ? '重连中…' : '已授权，未连接'
})
const outcomes: Record<AccountingDiagnostics['outcome'], string> = {
  none: '尚未捕获支付事件',
  pending: '等待处理',
  inserted: '已入账',
  duplicate: '重复事件，已跳过',
  disabled: '自动记账已关闭',
  channelDisabled: '该来源已关闭',
  unsupported: '暂不支持该来源',
  unparsed: '未确认交易或金额不明确，未自动入账',
  failed: '处理失败，已保留待重试',
}
const reasons: Record<SignalReason, string> = {
  none: '暂无记录',
  empty: '内容为空',
  filtered: '未匹配交易特征',
  captured: '已捕获',
}
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
})
function channelLabel(id: string): string {
  return AUTO_ACCOUNTING_CHANNELS.find((channel) => channel.id === id)?.label ?? '未知来源'
}

let permissionTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  void store.initialize()
  if (native) {
    void refreshDiagnostics()
    permissionTimer = setInterval(() => {
      if (!document.hidden && !busy.value) void refreshDiagnostics()
    }, 2500)
  }
})

onUnmounted(() => {
  if (permissionTimer) clearInterval(permissionTimer)
})

async function refreshDiagnostics(): Promise<void> {
  try {
    state.value = await AutoAccounting.getDiagnostics()
    readError.value = false
  } catch {
    readError.value = true
    state.value = undefined
  }
}

const actions = {
  test: () => AutoAccounting.testListener(),
  reconnect: () => AutoAccounting.reconnectListener(),
  settings: () => AutoAccounting.openNotificationAccessSettings(),
  sms: () => AutoAccounting.requestSmsPermission(),
  retry: processPendingPayments,
}

async function runAction(action: keyof typeof actions): Promise<void> {
  if (busy.value) return
  busy.value = true
  feedback.value = ''
  try {
    await actions[action]()
    if (action === 'test') feedback.value = '自检通过，已收到测试通知，未生成账单'
  } catch (error) {
    feedback.value = error instanceof Error ? error.message : '操作失败，请稍后重试'
  } finally {
    await refreshDiagnostics()
    busy.value = false
  }
}

async function openChannelSettings(channel: AutoAccountingChannel): Promise<void> {
  feedback.value = ''
  try {
    await AutoAccounting.openChannelSettings({ channel })
  } catch {
    feedback.value = `请到系统设置中允许${channelLabel(channel)}发送交易通知`
  }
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
        仅能识别系统送达的支付通知和交易短信。微信内的转账页、支付成功页若没有对应通知或短信，需手动记账。
      </p>
      <SettingsToggleRow
        :model-value="autoAccounting.enabled"
        description="关闭后停止自动入账，累计天数保留"
        title="启用自动记账"
        @update:model-value="store.setAutoAccountingEnabled"
      />
    </section>

    <PaymentReconciliation />

    <p v-if="native && readError" class="hint" role="alert">无法读取监听状态，请重新打开应用。</p>
    <template v-else-if="native && state">
      <p class="section-label">自动记账诊断</p>
      <section class="list-card">
        <div class="permission-row">
          <div>
            <strong>通知监听 · {{ connectionLabel }}</strong>
            <p v-if="online">发送一条静默通知验证回调，不会生成账单。</p>
            <p v-else-if="state.notificationAccess">若重连无效，请在系统设置中关闭再开启通知使用权，并允许应用后台运行。</p>
            <p v-else>请先开启通知使用权。短信接收独立运行。</p>
          </div>
          <button v-if="online" class="action" type="button" :disabled="busy"
            @click="runAction('test')">
            {{ busy ? '检测中…' : '监听自检' }}
          </button>
          <button v-else-if="state.notificationAccess" class="action" type="button"
            :disabled="busy || state.reconnecting" @click="runAction('reconnect')">
            重新连接
          </button>
        </div>
        <div class="diagnostics">
          <p v-if="feedback" role="status">{{ feedback }}</p>
          <p v-if="accountingError" role="alert">{{ accountingError }}</p>
          <p v-if="!autoAccounting.enabled" role="status">自动记账已关闭。</p>
          <p v-else-if="disabledSources" role="status">未开启：{{ disabledSources }}。可在下方「来源」中开启。</p>
          <template v-if="state.blockedChannels?.length">
            <p role="status">以下应用的系统通知已关闭，点击应用名设置。可只开启交易通知，银行卡短信不受影响。</p>
            <div class="channel-actions">
              <button v-for="id in state.blockedChannels" :key="id" class="action" type="button"
                @click="openChannelSettings(id)">
                {{ channelLabel(id) }} ›
              </button>
            </div>
          </template>
          <dl>
            <dt>最近通知</dt>
            <dd>
              <template v-if="state.notificationAt">{{ timeFormat.format(state.notificationAt) }} · {{ channelLabel(state.notificationChannel) }} · </template>
              {{ reasons[state.notificationReason] }}
            </dd>
            <dt>短信广播</dt>
            <dd>
              <template v-if="state.smsAt">{{ timeFormat.format(state.smsAt) }} · </template>
              {{ reasons[state.smsReason] }}
            </dd>
            <dt>最近捕获</dt>
            <dd>{{ state.capturedAt ? `${timeFormat.format(state.capturedAt)} · ${channelLabel(state.channel)}` : '暂无记录' }}</dd>
            <dt>处理结果</dt>
            <dd>{{ outcomes[state.outcome] }}</dd>
          </dl>
          <button v-if="state.pendingCount" class="action" type="button" :disabled="busy"
            @click="runAction('retry')">
            重试待处理事件（{{ state.pendingCount }}）
          </button>
          <p>仅显示支持来源的最近记录，不展示通知或短信原文。自检不验证微信等第三方是否发出通知。</p>
        </div>
      </section>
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
            :disabled="busy"
            @click="runAction('settings')"
          >
            {{ state.notificationAccess ? '已授权 · 管理' : '去开启' }}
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
            :disabled="busy || state.smsPermission"
            @click="runAction('sms')"
          >
            {{ state.smsPermission ? '已授权' : '申请授权' }}
          </button>
        </div>
      </section>
    </template>
    <p v-else class="hint">{{ native ? '正在读取监听状态…' : '偏好可保存，监听仅在 Android App 生效。' }}</p>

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

.diagnostics {
  display: grid;
  gap: 12px;
  padding: 0 16px 14px;
}

.channel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.diagnostics dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 12px;
  margin: 0;
  padding: 12px 0;
  border-block: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.74rem;
}

.diagnostics dd {
  margin: 0;
  text-align: right;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.diagnostics p {
  margin: 0;
  font-size: 0.68rem;
  line-height: 1.55;
  color: var(--muted);
}

.diagnostics p[role] {
  color: var(--primary);
  font-weight: 600;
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
