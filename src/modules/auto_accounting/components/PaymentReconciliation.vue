<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { AutoAccounting } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'
import { formatCents } from '../../../shared/utils/money'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type { ReconciliationReview } from '../../transactions/services/reconciliation'
import { prepareBillReview, prepareSmsReview } from '../services/reconciliation_sources'

const ledger = useTransactionStore()
const android = getPlatformName() === 'android'
const picker = ref<HTMLInputElement>()
const review = shallowRef<ReconciliationReview>()
const selected = ref<string[]>([])
const busy = ref(false)
const message = ref('')
const error = ref('')
const sources = { sms: '银行短信', wechat: '微信账单', alipay: '支付宝账单' }
const dates = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
})
const pending = computed(() => review.value?.rows.filter(r => r.status === 'missing' || r.status === 'possible') ?? [])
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

async function scan(file?: File): Promise<void> {
  if (busy.value) return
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
  if (!current || busy.value || !selected.value.length || ledger.privacyMode) return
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
      review.value = await ledger.reviewPayments(current.batch)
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
    <p>对比前天零点至今的流水。每次核对一个来源，仅在本机处理，勾选并确认后才入账。</p>
    <p v-if="ledger.privacyMode">请先在账本关闭金额隐藏，再核对明细。</p>
    <template v-else>
      <div class="actions">
        <button v-if="android" :disabled="busy" @click="scan()">核对银行短信</button>
        <button :disabled="busy" @click="picker?.click()">选择微信 / 支付宝账单</button>
        <input ref="picker" hidden type="file" accept=".csv,.xls,.xlsx" @change="chooseFile" />
      </div>
      <p>支持官方 CSV、XLS、XLSX 文件（≤ 1 MB）。请选择覆盖近三天的完整账单。</p>
      <p v-if="busy" role="status">正在处理，请稍候…</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="message" role="status">{{ message }}</p>
      <template v-if="review">
        <strong>{{ sources[review.batch.channel] }} · {{ dates.format(review.batch.start) }} 至 {{ dates.format(review.batch.end) }}</strong>
        <p>已匹配 {{ known }} · 已删除不恢复 {{ deleted }} · 待核对 {{ pending.length }} · 范围外、过滤或解析失败 {{ review.batch.ignored }}</p>
        <p v-if="review.batch.truncated" role="alert">短信超过上限，仅核对最新 500 条候选短信。</p>
        <p v-if="!review.rows.length">未找到可核对的交易，不代表没有漏记。</p>
        <div v-for="{ draft, status, matches, similarInBatch } in pending" :key="draft.externalId" class="row">
          <header>
            <strong>{{ status === 'possible' ? '同额待辨认' : '疑似漏记' }}</strong>
            <b>{{ draft.flowType === 'INCOME' ? '收入' : '支出' }} ¥{{ formatCents(draft.amount) }}</b>
          </header>
          <p>{{ describe(draft) }}</p>
          <p v-if="review.batch.channel === 'sms'">{{ draft.remark }}</p>
          <p v-if="similarInBatch">本批还有同额交易，请核对是否为重复回执。</p>
          <details v-if="matches[0]">
            <summary>账本有 {{ matches.length }} 笔同额记录 · 最近 {{ dates.format(matches[0].transactedAt) }}</summary>
            <p v-for="match in matches" :key="match.id">{{ describe(match) }}</p>
          </details>
          <label>
            <input v-model="selected" type="checkbox" :value="draft.externalId" :disabled="busy" />
            {{ status === 'possible' ? '确认是另一笔，仍需补录' : '确认漏记，加入补录' }}
          </label>
        </div>
        <template v-if="pending.length">
          <p v-if="selected.length">{{ summary }}</p>
          <button class="primary" :disabled="busy || !selected.length" @click="commit">确认补录 {{ selected.length }} 笔</button>
        </template>
        <details v-if="review.ledgerOnly.length">
          <summary>账本有、当前凭证未匹配（{{ review.ledgerOnly.length }}）</summary>
          <p>也可能是凭证不完整或支付渠道不同，请核实原始账单。不会自动删除或调整。</p>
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
