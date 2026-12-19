<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { App } from '@capacitor/app'
import { version } from '../../../../package.json'
import { getPlatformName } from '../../../shared/platform/native_runtime'
import { currentTheme, themeLabels, themeMode } from '../../../shared/platform/appearance'
import { AutoAccounting, type AccountingDiagnostics } from '../../../plugins/auto_accounting'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'

const platform = getPlatformName()
const ledger = useTransactionStore()
const versionText = ref(`v${version}`)
const debugKey = 'aetherflow:debug'
const enabled = ref(false)
const panel = ref<HTMLElement>()
const pressing = ref(false)
const refreshing = ref(false)
const diagnostics = ref<AccountingDiagnostics>()
const listener = computed(() => {
  if (!diagnostics.value) return '暂不可用'
  if (!diagnostics.value.notificationAccess) return '未授权'
  return diagnostics.value.connected ? '已连接' : '未连接'
})

async function refresh(): Promise<void> {
  if (platform !== 'android' || refreshing.value) return
  refreshing.value = true
  try {
    const state = await AutoAccounting.getDiagnostics()
    if (enabled.value) diagnostics.value = state
  } catch {
    diagnostics.value = undefined
  } finally {
    refreshing.value = false
  }
}

function setDebug(value: boolean): void {
  enabled.value = value
  try {
    if (value) sessionStorage.setItem(debugKey, '1')
    else sessionStorage.removeItem(debugKey)
  } catch {
    // 禁用会话存储时，仅在本页保留调试状态。
  }
  if (value) {
    void refresh()
    void nextTick(() => panel.value?.scrollIntoView({ block: 'nearest' }))
  } else diagnostics.value = undefined
}

let timer: ReturnType<typeof setTimeout> | undefined
let origin: { x: number; y: number } | undefined

function cancelHold(): void {
  clearTimeout(timer)
  pressing.value = false
  origin = undefined
}

function beginHold(event: PointerEvent | KeyboardEvent): void {
  if (pressing.value || enabled.value) return
  if ('pointerId' in event) {
    if (!event.isPrimary || event.button !== 0) return
    origin = { x: event.clientX, y: event.clientY }
  } else if (event.repeat) return
  pressing.value = true
  timer = setTimeout(() => {
    cancelHold()
    setDebug(true)
  }, 1200)
}

function move(event: PointerEvent): void {
  if (origin && Math.hypot(origin.x - event.clientX, origin.y - event.clientY) > 10) cancelHold()
}

onMounted(async () => {
  window.addEventListener('blur', cancelHold)
  document.addEventListener('visibilitychange', cancelHold)
  try {
    enabled.value = sessionStorage.getItem(debugKey) === '1'
  } catch {
    enabled.value = false
  }
  if (enabled.value) void refresh()
  if (platform === 'web') return
  try {
    const info = await App.getInfo()
    versionText.value = `v${info.version} (${info.build})`
  } catch {
    // 原生版本不可用时回退至前端构建版本。
  }
})

onBeforeUnmount(() => {
  cancelHold()
  window.removeEventListener('blur', cancelHold)
  document.removeEventListener('visibilitychange', cancelHold)
})
</script>

<template>
  <footer class="version-footer">
    <button
      class="version" :class="{ pressing }" type="button"
      :aria-expanded="enabled" aria-description="长按 1.2 秒开启本次会话的调试模式"
      @pointerdown="beginHold" @pointermove="move" @pointerleave="cancelHold"
      @pointerup="cancelHold" @pointercancel="cancelHold" @contextmenu.prevent
      @keydown.enter.prevent="beginHold" @keydown.space.prevent="beginHold"
      @keyup="cancelHold" @blur="cancelHold"
    >
      以太记账 · {{ versionText }}
    </button>
    <section v-if="enabled" ref="panel" class="debug-panel" aria-label="调试模式">
      <header>
        <strong role="status">调试模式已开启</strong>
        <button type="button" @click="setDebug(false)">关闭调试</button>
      </header>
      <dl>
        <dt>运行平台</dt><dd>{{ platform }}</dd>
        <dt>背景主题</dt><dd>{{ themeLabels[themeMode] }} · {{ themeLabels[currentTheme] }}</dd>
        <dt>本地账本</dt><dd>{{ ledger.error ? '加载异常' : ledger.loading ? '加载中' : '已就绪' }}</dd>
        <template v-if="platform === 'android'">
          <dt>通知监听</dt><dd>{{ refreshing ? '检测中' : listener }}</dd>
          <template v-if="diagnostics">
            <dt>短信接收</dt><dd>{{ diagnostics.smsPermission ? '已授权' : '未授权' }}</dd>
            <dt>待处理支付事件</dt><dd>{{ diagnostics.pendingCount }} 笔</dd>
          </template>
        </template>
      </dl>
      <button v-if="platform === 'android'" type="button" :disabled="refreshing" @click="refresh">刷新诊断</button>
      <small>仅本次会话生效，不上传诊断信息。</small>
    </section>
  </footer>
</template>

<style scoped>
.version-footer { display: grid; gap: 10px; }
.version-footer button { border: 0; background: transparent; cursor: pointer; }
.version {
  justify-self: center;
  min-height: 44px;
  padding: 0 16px;
  color: var(--muted-strong);
  font-size: 0.72rem;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: pan-y;
}
.version::after {
  content: '';
  display: block;
  margin-top: 4px;
  height: 2px;
  background: var(--primary);
  transform: scaleX(0);
  transform-origin: left;
}
.version.pressing::after { transform: scaleX(1); transition: transform 1.2s linear; }
.debug-panel {
  scroll-margin-bottom: calc(88px + env(safe-area-inset-bottom));
  display: grid;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  font-size: 0.75rem;
}
header { display: flex; justify-content: space-between; align-items: center; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 9px; margin: 0; }
dd { margin: 0; text-align: right; }
dt, small { color: var(--muted-strong); }
.debug-panel button { color: var(--primary); font-weight: 700; padding: 6px; }
</style>
