<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import TransactionDetailSheet from '../../transactions/components/detail/TransactionDetailSheet.vue'
import type { TransactionDraft, TransactionView } from '../../transactions/models/transaction'
import { entryTypes, localDay, type BookKind, type PersonalEntry } from '../../transactions/services/personal_ledger'
import { useTransactionDetailStore } from '../../transactions/stores/use_transaction_detail_store'
import { useTransactionEditorStore } from '../../transactions/stores/use_transaction_editor_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import PersonalEntrySheet from '../components/PersonalEntrySheet.vue'
import ReportTrendChart from '../components/ReportTrendChart.vue'
import { personalItems, personalSummary, type PersonalFilter, type PersonalItem } from '../services/personal_report'

const props = defineProps<{ loans: boolean }>()
const store = useTransactionStore()
const detail = useTransactionDetailStore()
const editor = useTransactionEditorStore()
const tabs = computed<BookKind[]>(() => props.loans ? ['lend', 'borrow'] : ['giftOut', 'giftIn'])
const kind = ref<BookKind>(tabs.value[0]!)
const filter = reactive<PersonalFilter>({ person: '', year: null, state: 'all' })
const entry = ref<{ kind: PersonalEntry; loan?: PersonalItem } | null>(null)
const markingId = ref('')
const paidLabel = computed(() => !props.loans ? '已还礼' : kind.value === 'lend' ? '已收回' : '已归还')
const dueLabel = computed(() => !props.loans ? '未还礼' : kind.value === 'lend' ? '待收回' : '待归还')
const items = computed(() => personalItems(store.transactions, props.loans))
const people = computed(() => [...new Set(items.value.map((item) => item.transaction.merchant))].sort((a, b) => a.localeCompare(b, 'zh-CN')))
const years = computed(() => [...new Set(items.value.map((item) => item.year))])
const summary = computed(() => personalSummary(items.value.filter((item) => item.kind === kind.value), filter))
const chartPeriod = computed(() => filter.year === null ? '年度对比' : `${filter.year} 年按月汇总`)
const money = (cents: number) => `¥${store.displayAmount(cents)}`

onMounted(() => void store.initialize())
onUnmounted(() => detail.close())
watch(tabs, (next) => {
  kind.value = next[0]!
  entry.value = null
  resetFilters()
})
watch(people, (next) => { if (!next.includes(filter.person)) filter.person = '' })
watch(years, (next) => { if (filter.year && !next.includes(filter.year)) filter.year = null })

function resetFilters(): void {
  filter.year = null
  filter.person = ''
  filter.state = 'all'
}

function saved(): void {
  if (!entry.value?.loan) resetFilters()
  else filter.state = 'all'
  entry.value = null
}

async function toggleGift(row: TransactionView): Promise<void> {
  if (markingId.value) return
  markingId.value = row.id
  try {
    await store.setGiftReturned(row.id, !row.giftReturned)
  } catch (error) {
    window.alert(error instanceof Error ? error.message : '还礼状态保存失败')
  } finally {
    markingId.value = ''
  }
}

async function unlink(row: TransactionView): Promise<void> {
  if (!window.confirm('解除这笔还款的关联？原收支流水将保留，未结金额会重新计算。')) return
  try {
    await store.setRepaymentLoan(row.id, null)
  } catch (error) {
    window.alert(error instanceof Error ? error.message : '解除关联失败')
  }
}

async function changeDetail(draft?: TransactionDraft): Promise<void> {
  try {
    if (draft) await detail.save(draft)
    else await detail.remove()
  } catch {
    // 由详情弹窗展示仓储校验信息。
  }
}

function edit(row: TransactionView): void {
  detail.close()
  editor.openEdit(row)
}
</script>

<template>
  <div class="book">
    <section class="overview">
      <header>
        <div class="tabs">
          <button v-for="tab in tabs" :key="tab" :aria-pressed="kind === tab" @click="kind = tab">
            {{ loans ? '我' : '' }}{{ entryTypes[tab].label }}
          </button>
        </div>
        <button class="add" :disabled="store.loading || !!store.error" @click="entry = { kind }">
          <AppIcon name="plus" :size="16" />记{{ entryTypes[kind].label }}
        </button>
      </header>
      <span>{{ entryTypes[kind].label }}合计 · {{ summary.count }} 笔 · {{ summary.people }} 人</span>
      <strong class="total">{{ money(summary.total) }}</strong>
      <div v-if="loans" class="balance">
        <span>{{ paidLabel }}<b>{{ money(summary.paid) }}</b></span>
        <span>{{ dueLabel }}<b>{{ money(summary.remaining) }}</b></span>
      </div>
    </section>

    <div class="filters">
      <select v-model="filter.year" aria-label="年份">
        <option :value="null">全部年份</option>
        <option v-for="year in years" :key="year" :value="year">{{ year }} 年</option>
      </select>
      <select v-model="filter.person" aria-label="往来对象">
        <option value="">全部对象</option>
        <option v-for="name in people" :key="name" :value="name">{{ name }}</option>
      </select>
      <select v-model="filter.state" :aria-label="loans ? '结清状态' : '还礼状态'">
        <option value="all">全部状态</option>
        <option value="open">{{ loans ? '未结清' : dueLabel }}</option>
        <option value="settled">{{ loans ? '已结清' : paidLabel }}</option>
      </select>
    </div>
    <p class="hint" v-if="loans">按本金发生年月汇总，分次、跨年还款都计入原借款，显示当前进度。已记过的还款可直接关联。不含信用卡套现。</p>
    <p class="hint" v-else>
      {{ kind === 'giftOut' ? '送礼统计「人情社交」支出，标记对方是否还礼。' : '收礼统计「收红包 › 节日礼金」收入，标记自己是否还礼。' }}
      点击标签切换状态，按原单金额汇总，不新增收支。往来对象取自商户栏。
    </p>
    <p v-if="store.error" role="alert">{{ store.error }}</p>
    <p v-else-if="store.loading" class="empty">正在读取账本…</p>
    <div v-else-if="!summary.count" class="empty">
      <AppIcon :name="loans ? 'loan' : 'gift'" :size="32" />
      <b>暂无{{ entryTypes[kind].label }}记录</b>
      <button v-if="filter.person || filter.year || filter.state !== 'all'" @click="resetFilters">清除筛选</button>
      <span v-else>点击右上角「记{{ entryTypes[kind].label }}」开始记录</span>
    </div>
    <ReportTrendChart v-else
      :title="`${entryTypes[kind].label} · ${chartPeriod}`"
      :points="summary.trend" :privacy-mode="store.privacyMode"
      :segments="{ completed: paidLabel, outstanding: dueLabel }"
    />
    <section v-for="group in summary.years" :key="group.year" class="year">
      <header>
        <strong>{{ group.year }} 年 · {{ group.items.length }} 笔</strong>
        <span>小计 {{ money(group.total) }}</span>
      </header>
      <article v-for="item in group.items" :key="item.transaction.id">
        <button class="line" @click="detail.open(item.transaction)">
          <span class="date">{{ localDay(item.transaction.transactedAt).slice(5) }}</span>
          <span class="person">
            <b>{{ item.transaction.merchant }}</b>
            <small>{{ item.transaction.remark || item.transaction.subcategoryName || item.transaction.categoryName }} · {{ item.transaction.accountName }}</small>
          </span>
          <strong>{{ money(item.transaction.amount) }}</strong>
          <span aria-hidden="true">›</span>
        </button>
        <template v-if="loans">
          <div class="loan-state">
            <span>{{ paidLabel }} {{ money(item.paid) }}</span>
            <b v-if="item.remaining">{{ dueLabel }} {{ money(item.remaining) }}</b>
            <b v-else class="settled">✓ 已结清</b>
          </div>
          <div v-for="row in item.payments" :key="row.id" class="payment">
            <button @click="detail.open(row)">
              {{ localDay(row.transactedAt) }} · {{ kind === 'lend' ? '收回' : '归还' }} {{ money(row.amount) }}
              <small v-if="row.remark">{{ row.remark }}</small>
            </button>
            <button @click="unlink(row)">解除关联</button>
          </div>
          <button v-if="item.remaining" class="pay" @click="entry = { kind: kind === 'lend' ? 'collect' : 'repay', loan: item }">
            ＋ 记{{ kind === 'lend' ? '收回' : '归还' }} / 关联流水
          </button>
        </template>
        <button v-else class="gift-tag" type="button"
          :disabled="!!markingId" :aria-pressed="!!item.transaction.giftReturned"
          :aria-label="`${item.transaction.merchant} · ${kind === 'giftOut' ? '对方' : '自己'}已还礼`"
          @click="toggleGift(item.transaction)">
          {{ markingId === item.transaction.id ? '保存中…' : item.transaction.giftReturned ? '✓ 已还礼' : '未还礼' }}
        </button>
      </article>
    </section>

    <PersonalEntrySheet v-if="entry" :kind="entry.kind" :loan="entry.loan" @close="entry = null" @saved="saved" />
    <TransactionDetailSheet v-if="detail.selectedTransaction" :transaction="detail.selectedTransaction"
      :accounts="store.accounts" :categories="store.categories" :saving="detail.saving" :error="detail.error"
      @close="detail.close" @save="changeDetail" @delete="changeDetail()" @edit="edit" />
  </div>
</template>

<style scoped>
.book { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; font-size: .8rem; }
.overview, .year, .empty {
  padding: 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-top: 4px;
}
.overview { background: linear-gradient(135deg, var(--surface) 55%, var(--primary-soft)); }
header, .tabs, .add, .balance, .filters, .line, .loan-state, .payment {
  display: flex; align-items: center; gap: 8px; justify-content: space-between;
}
button { color: inherit; background: none; border: 0; padding: 0; cursor: pointer; font-weight: 650; }
.tabs { gap: 0; padding: 3px; background: var(--surface-soft); border-radius: 14px; }
.tabs button { padding: 8px 12px; color: var(--muted-strong); }
.tabs [aria-pressed="true"], .pay { background: var(--primary-soft); color: var(--primary); border-radius: 12px; }
.add { padding: 10px 12px; gap: 3px; background: var(--primary); border-radius: 20px; color: var(--surface); }
.overview header { margin-bottom: 18px; }
.overview span, .hint, .date, small, .payment button, .loan-state, .empty span {
  font-size: .72rem; color: var(--muted-strong); line-height: 1.55;
}
.total { display: block; font-size: 1.75rem; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.balance { margin-top: 14px; align-items: flex-start; }
.balance span { flex: 1; min-width: 0; }
.balance b { display: block; font-size: .95rem; color: var(--text); overflow-wrap: anywhere; }
.balance span:last-child b, .loan-state b, .empty button { color: var(--primary); }
.filters select {
  flex: 1; min-width: 0; height: 40px; padding: 0 8px; border-radius: 12px; color: var(--text);
  border: 1px solid var(--line); background: var(--surface); text-overflow: ellipsis;
}
.hint { margin: 0 4px; }
.year { padding-bottom: 4px; }
.year header, .loan-state { flex-wrap: wrap; }
.year header { padding-bottom: 12px; }
.year header span { color: var(--muted-strong); font-size: .75rem; }
article { border-top: 1px solid var(--line); padding: 13px 0; }
.line { width: 100%; text-align: left; font-variant-numeric: tabular-nums; }
.date { white-space: nowrap; }
.person { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.line strong { max-width: 45%; overflow-wrap: anywhere; }
small { display: block; font-weight: 400; }
.loan-state { margin-top: 10px; padding: 8px; background: var(--surface-soft); border-radius: 10px; }
.loan-state .settled { color: var(--income); }
.payment button { min-height: 36px; text-align: left; overflow-wrap: anywhere; }
.payment button:last-child { white-space: nowrap; font-weight: 400; }
.pay { width: 100%; margin-top: 8px; padding: 10px; }
.gift-tag {
  margin-top: 8px; min-height: 36px; padding: 6px 14px; border-radius: 18px;
  color: var(--primary); background: var(--primary-soft); font-size: .75rem;
}
.gift-tag[aria-pressed="true"] { color: var(--income); background: color-mix(in srgb, var(--income) 12%, var(--surface)); }
.empty { display: grid; justify-items: center; gap: 10px; padding-block: 34px; }
.empty svg { color: var(--muted); }
[role="alert"] { color: var(--danger); }
</style>
