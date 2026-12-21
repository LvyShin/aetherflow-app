<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { AutoAccounting } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'
import { formatCents } from '../../../shared/utils/money'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { isReviewExpired, type ReconciliationReview } from '../../transactions/services/reconciliation'
import { prepareBillReview, prepareSmsReview } from '../services/reconciliation_sources'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import {
  changeReviewConsent, changingConsent, deviceMessage, deviceResult, lastAddition,
  manualReviewBusy as busy, reviewConsent, runDeviceReview, scanning,
} from '../services/automatic_review'

const ledger = useTransactionStore()
const settings = useSettingsStore()
const android = getPlatformName() === 'android'
const picker = ref<HTMLInputElement>()
const review = shallowRef<ReconciliationReview>()
const selected = ref<string[]>([])
const blocked = computed(() => busy.value || scanning.value || changingConsent.value)
const message = ref('')
const error = ref('')
const sources = { sms: '短信', wechat: '微信账单', alipay: '支付宝账单' }
onMounted(() => {
  if (android) void runDeviceReview()
})
const dates = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
const pending = computed(() => review.value?.rows.filter(r => r.status === 'missing' || r.status === 'possible') ?? [])
const candidateCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const { matches } of pending.value) {
    for (const match of matches) counts.set(match.id, (counts.get(match.id) ?? 0) + 1)
  }
  return counts
})
const known = computed(() => review.value?.rows.filter(r => r.status === 'known').length ?? 0)
const deleted = computed(() => review.value?.rows.filter(r => r.status === 'deleted').length ?? 0)
const summary = computed(() => {
  const ids = new Set(selected.value)
  let expense = 0
  let income = 0
  for (const { draft } of pending.value) {
    if (!ids.has(draft.externalId)) continue
    if (draft.flowType === 'INCOME') income += draft.amount
    else expense += draft.amount
  }
  return `支出 ¥${formatCents(expense)}，收入 ¥${formatCents(income)}`
})

function describe(row: { accountId: string; transactedAt: number; merchant: string }): string {
  const account = ledger.accounts.find(a => a.id === row.accountId)?.name ?? '未知账户'
  return `${dates.format(row.transactedAt)} · ${account} · ${row.merchant || '未填写商户'}`
}

function reset(): void {
  review.value = undefined
  selected.value = []
  error.value = ''
  message.value = ''
}

function expireIfNeeded(): boolean {
  if (!review.value || !isReviewExpired(review.value.batch)) return false
  review.value = undefined
  selected.value = []
  error.value = '对账日期已变化，预览已过期，请重新核对。'
  return true
}

watch(review, (current, _, onCleanup) => {
  if (!current || expireIfNeeded()) return
  const midnight = new Date(current.batch.end)
  midnight.setHours(24, 0, 0, 0)
  const timer = window.setTimeout(expireIfNeeded, midnight.getTime() - Date.now())
  document.addEventListener('visibilitychange', expireIfNeeded)
  onCleanup(() => {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', expireIfNeeded)
  })
})

async function scan(file?: File): Promise<void> {
  // 系统文件选择器返回时也可能触发恢复前台，等待本轮扫描，避免丢失选中的文件。
  if (file && scanning.value) await runDeviceReview()
  if (blocked.value) return
  busy.value = true
  reset()
  try {
    if (file) {
      const { BillImportParser } = await import('../../bill_import/services/bill_import_parser')
      const preview = await new BillImportParser().parse(file)
      review.value = await ledger.reviewPayments(await prepareBillReview(preview))
    } else {
      const input = await AutoAccounting.reviewBankSms()
      review.value = await ledger.reviewPayments(await prepareSmsReview(input))
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '无法完成对账，请稍后重试'
  } finally {
    busy.value = false
  }
}

function chooseFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void scan(file)
}

async function commit(): Promise<void> {
  const current = review.value
  if (!current || blocked.value || !selected.value.length || ledger.privacyMode || expireIfNeeded()) return
  if (!window.confirm(`确认补录 ${selected.value.length} 笔？${summary.value}。不会修改或删除已有流水。`)) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const result = await ledger.commitReview(current, selected.value)
    message.value = `已补录 ${result.inserted} 笔，跳过重复 ${result.duplicates} 笔`
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '补录失败，请重新核对'
  } finally {
    selected.value = []
    try {
      if (review.value && !expireIfNeeded()) review.value = await ledger.reviewPayments(current.batch)
    } catch {
      review.value = undefined
      error.value = '未能刷新对账结果，请返回账本确认后再操作'
    }
    busy.value = false
  }
}
</script>

<template>
  <section class="review">
    <header>
      <strong>近三天对账补录</strong>
      <button v-if="review" :disabled="busy" @click="reset">清空预览</button>
    </header>
    <p>核对本地时间前天零点至今的流水。无法读取微信、支付宝等应用的私有账本，也不能找回已清除且未捕获的通知。</p>
    <template v-if="android">
      <div class="actions">
        <button :disabled="changingConsent || (!reviewConsent.enabled && (blocked || !settings.autoAccounting.enabled))"
          @click="changeReviewConsent(!reviewConsent.enabled)">
          {{ reviewConsent.enabled ? '关闭自动扫描' : '授权并开启自动扫描' }}
        </button>
        <button v-if="reviewConsent.enabled" :disabled="blocked || !settings.autoAccounting.enabled" @click="runDeviceReview()">
          立即扫描
        </button>
      </div>
      <p>自动扫描默认关闭。开启后，启动、进入本页或恢复前台时核对已授权的交易短信、待处理队列及当前通知栏中的支付通知。可信且无冲突的漏记将直接入账。</p>
      <p v-if="reviewConsent.enabled && !settings.autoAccounting.enabled">自动记账已关闭，自动扫描暂停。</p>
      <p v-if="reviewConsent.enabled && !reviewConsent.sms">当前仅授权通知对账。若要包括短信，请打开短信来源后关闭并重新授权自动扫描。</p>
      <p v-if="scanning" role="status">正在检查本机授权与对账数据…</p>
      <p v-if="deviceMessage" role="status">{{ deviceMessage }}</p>
      <template v-if="deviceResult && !ledger.privacyMode">
        <p role="status">最近扫描 {{ dates.format(deviceResult.end) }} · 自动补录 {{ deviceResult.inserted }} 笔 · 已匹配 {{ deviceResult.known }} · 已删除不恢复 {{ deviceResult.deleted }} · 重复 {{ deviceResult.duplicates }} · 待复核 {{ deviceResult.pending.length }} · 未解析 {{ deviceResult.unparsed }}</p>
        <p v-if="lastAddition && !deviceResult.inserted">本次会话最近一次补录：{{ dates.format(lastAddition.end) }}，{{ lastAddition.count }} 笔。</p>
        <p v-if="deviceResult.smsUnavailable && reviewConsent.sms" role="alert">短信不可读，请检查系统读取权限。不会自动申请权限。</p>
        <p v-if="deviceResult.notificationsUnavailable" role="alert">通知使用权未开启，已跳过通知对账。</p>
        <p v-else-if="deviceResult.notificationTrayUnavailable" role="alert">通知栏暂不可读，仅核对待处理通知。请在监听连接后重新扫描。</p>
        <p v-if="deviceResult.truncated" role="alert">短信已达到 500 条上限，可能遗漏更早记录。</p>
        <p v-if="deviceResult.unparsed">无法确认交易的消息未入账，请对照原始凭证人工核实。</p>
        <details v-if="deviceResult.pending.length">
          <summary>同额、重复或不确定的交易 · 待人工复核</summary>
          <p>请先对照账本和原始凭证。确有漏记时，可在下方核对短信、选择官方文件或手动记账。通知候选只在本次会话内保留。</p>
          <div v-for="{ draft } in deviceResult.pending" :key="draft.externalId" class="row">
            <strong>{{ draft.sourceTag }} · {{ draft.flowType === 'INCOME' ? '收入' : '支出' }} ¥{{ formatCents(draft.amount) }}</strong>
            <p>{{ describe(draft) }}</p>
          </div>
        </details>
      </template>
    </template>
    <p v-if="ledger.privacyMode">请先在账本关闭金额隐藏，再核对明细。</p>
    <template v-else>
      <div class="actions">
        <button v-if="android" :disabled="blocked" @click="scan()">核对短信</button>
        <button :disabled="blocked" @click="picker?.click()">选择微信 / 支付宝账单</button>
        <input ref="picker" hidden type="file" accept=".csv,.xls,.xlsx" @change="chooseFile" />
      </div>
      <p>手动核对需逐笔勾选确认，不会开启自动扫描。支持官方 CSV、XLS、XLSX 文件（≤ 1 MB）。请选择覆盖近三天的完整账单。</p>
      <p v-if="android">本机每次最多返回最新 500 条候选短信。短信时间可能与交易时间不同，不能覆盖所有收支。</p>
      <p v-if="busy" role="status">正在处理，请稍候…</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="message" role="status">{{ message }}</p>
      <template v-if="review">
        <strong>{{ sources[review.batch.channel] }} · 核对范围：{{ dates.format(review.batch.start) }} 至 {{ dates.format(review.batch.end) }}</strong>
        <p v-if="review.batch.earliestAt !== null && review.batch.latestAt !== null">
          {{ review.batch.channel === 'sms' ? '候选短信' : '文件有效流水' }}首末时间：
          {{ dates.format(review.batch.earliestAt) }} 至 {{ dates.format(review.batch.latestAt) }}，不代表期间记录完整。
        </p>
        <p>已匹配 {{ known }} · 已删除不恢复 {{ deleted }} · 待核对 {{ pending.length }}</p>
        <p>未解析 {{ review.batch.unparsed }} · 已过滤 {{ review.batch.filtered }} · 范围外 {{ review.batch.outside }} · 重复 {{ review.batch.duplicates }}</p>
        <p v-if="review.batch.truncated" role="alert">短信超过上限，仅返回最新 {{ review.rows.length + review.batch.ignored }} 条候选短信，更早记录可能遗漏。</p>
        <p v-if="review.batch.unparsed" role="alert">未解析的记录未参与核对，请对照原始凭证检查。</p>
        <p v-if="review.batch.channel !== 'sms'">退款、未完成及不计收支等记录不参与核对。统计包含整个文件的跳过行。</p>
        <p v-if="!review.rows.length">未找到可核对的交易，不代表没有漏记。</p>
        <p v-if="candidateCounts.size">同额候选仅供核实，包括同日手记和前后 30 分钟内的相邻流水，可能跨日。</p>
        <div v-for="{ draft, status, matches, similarInBatch } in pending" :key="draft.externalId" class="row">
          <header>
            <strong>{{ status === 'possible' ? '同额待辨认' : '疑似漏记' }}</strong>
            <b>{{ draft.flowType === 'INCOME' ? '收入' : '支出' }} ¥{{ formatCents(draft.amount) }}</b>
          </header>
          <p><template v-if="draft.sourceRow">账单第 {{ draft.sourceRow }} 行 · </template>{{ describe(draft) }}</p>
          <p v-if="review.batch.channel === 'sms'">{{ draft.remark }}</p>
          <p v-if="similarInBatch">本批还有同额交易，请核对是否为重复回执。</p>
          <details v-if="matches[0]">
            <summary>账本有 {{ matches.length }} 笔同额记录 · 最近 {{ dates.format(matches[0].transactedAt) }}</summary>
            <p v-for="match in matches" :key="match.id">
              {{ describe(match) }} · {{ match.sourceTag }}
              <strong v-if="(candidateCounts.get(match.id) ?? 0) > 1">（同一笔账本记录对应多个候选，请逐笔核实）</strong>
            </p>
          </details>
          <label>
            <input v-model="selected" type="checkbox" :value="draft.externalId" :disabled="busy" />
            {{ status === 'possible' ? '确认是另一笔，仍需补录' : '确认漏记，加入补录' }}
          </label>
        </div>
        <template v-if="pending.length">
          <p v-if="selected.length">{{ summary }}</p>
          <button class="primary" :disabled="blocked || !selected.length" @click="commit">确认补录 {{ selected.length }} 笔</button>
        </template>
        <details v-if="review.ledgerOnly.length">
          <summary>账本中未精确匹配的同源记录（{{ review.ledgerOnly.length }}）</summary>
          <p>包含上面的同额候选，不能据此认定重复。请核实原始凭证，不会自动删除或调整。</p>
          <div v-for="row in review.ledgerOnly" :key="row.id" class="row">
            <strong>{{ row.flowType === 'INCOME' ? '收入' : '支出' }} ¥{{ formatCents(row.amount) }}</strong>
            <p>{{ describe(row) }} · {{ row.sourceTag }}</p>
          </div>
        </details>
      </template>
    </template>
  </section>
</template>

<style scoped>
.review, .row { display: grid; gap: 10px; min-width: 0; overflow-wrap: anywhere; }
.review { border: 1px solid var(--line); background: var(--surface); border-radius: 22px; padding: 16px; font-size: 0.76rem; }
.row { border-top: 1px solid var(--line); padding: 12px 0 4px; }
header, .actions, label { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
header { justify-content: space-between; }
p { color: var(--muted); margin: 0; line-height: 1.55; font-size: 0.7rem; }
label, summary, button { cursor: pointer; color: var(--primary); }
label, summary { padding: 6px 0; }
button { border: 1px solid var(--primary); background: var(--primary-soft); border-radius: 12px; padding: 9px 12px; font-size: 0.72rem; }
.primary { background: var(--primary); color: white; }
button:disabled { opacity: 0.55; cursor: default; }
[role="alert"] { color: var(--danger); }
[role="status"] { color: var(--primary); }
</style>
