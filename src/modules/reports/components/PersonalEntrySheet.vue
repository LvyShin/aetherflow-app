<script setup lang="ts">
import { computed, ref } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import { formatCentsPlain, yuanToCents } from '../../../shared/utils/money'
import { entryTypes, localDay, repaymentError, type PersonalEntry } from '../../transactions/services/personal_ledger'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type { PersonalItem } from '../services/personal_report'

const props = defineProps<{ kind: PersonalEntry; loan?: PersonalItem }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const store = useTransactionStore()
const type = entryTypes[props.kind]
const accountId = ref(store.accounts[0]?.id ?? '')
const person = ref(props.loan?.transaction.merchant ?? '')
const amount = ref('')
const date = ref(localDay(Date.now()))
const remark = ref('')
const giftReturned = ref(false)
const saving = ref(false)
const error = ref('')
const linking = ref(false)
const keyword = ref('')
const selectedId = ref('')
const candidates = computed(() => {
  const loan = props.loan
  if (!loan || !linking.value) return []
  const text = keyword.value.trim().toLowerCase()
  return store.transactions.filter((row) => {
    if (row.flowType !== type.flowType || row.amount > loan.remaining) return false
    if (text && !`${row.merchant} ${row.remark} ${localDay(row.transactedAt)} ${formatCentsPlain(row.amount)}`.toLowerCase().includes(text)) return false
    return !repaymentError(loan.transaction, row, loan.remaining)
  })
})

async function submit(): Promise<void> {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    if (linking.value && props.loan) {
      if (!candidates.value.some((row) => row.id === selectedId.value)) throw new Error('请先选中一笔还款流水')
      await store.setRepaymentLoan(selectedId.value, props.loan.transaction.id)
    } else {
      const cents = yuanToCents(amount.value)
      if (!/^\d+(\.\d{1,2})?$/.test(amount.value) || !Number.isSafeInteger(cents) || cents <= 0) {
        throw new Error('请输入大于 0 的金额，最多两位小数')
      }
      if (!person.value.trim()) throw new Error('请填写对方姓名')
      if (!store.categories.some((category) => category.id === type.categoryId)) {
        throw new Error('对应的记账分类已不可用，请检查分类管理')
      }
      const now = Date.now()
      const transactedAt = date.value === localDay(now) ? now : new Date(`${date.value}T12:00:00`).getTime()
      if (!Number.isFinite(transactedAt) || localDay(transactedAt) !== date.value) throw new Error('请选择有效日期')
      await store.createTransaction({
        accountId: accountId.value, amount: cents, merchant: person.value, remark: remark.value,
        transactedAt, categoryId: type.categoryId, flowType: type.flowType, sourceTag: '手动记账',
        giftReturned: giftReturned.value,
      }, props.loan?.transaction.id)
    }
    emit('saved')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '保存失败，请重试'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseSheet :open="true" :label="`记${type.label}`" @close="!saving && emit('close')">
    <form class="entry" @submit.prevent="submit">
      <header>
        <button type="button" :disabled="saving" @click="emit('close')">取消</button>
        <strong>记{{ type.label }}</strong>
        <button class="submit" :disabled="saving">{{ linking ? '关联' : '保存' }}</button>
      </header>
      <template v-if="loan">
        <p>{{ person }} · {{ localDay(loan.transaction.transactedAt) }} · 剩余 ¥{{ store.displayAmount(loan.remaining) }}</p>
        <div class="switch">
          <button v-for="mode in [false, true]" :key="String(mode)" type="button" :aria-pressed="linking === mode"
            @click="linking = mode; error = ''">{{ mode ? '关联已有流水' : '新增流水' }}</button>
        </div>
      </template>
      <template v-if="linking">
        <p>只显示借款日及以后、不超过剩余本金的未关联{{ type.flowType === 'INCOME' ? '收入' : '支出' }}。关联不会再记一笔。</p>
        <input v-model="keyword" type="search" placeholder="搜索姓名、备注、日期或金额" aria-label="搜索还款流水" />
        <div class="candidates">
          <label v-for="row in candidates" :key="row.id">
            <input v-model="selectedId" type="radio" name="payment" :value="row.id" />
            <span>{{ row.merchant }}<small>{{ localDay(row.transactedAt) }} · {{ row.accountName }} · {{ row.remark || row.categoryName }}</small></span>
            <b>¥{{ store.displayAmount(row.amount) }}</b>
          </label>
          <p v-if="!candidates.length">暂无符合条件的流水</p>
        </div>
      </template>
      <template v-else>
        <label v-if="!loan">往来对象<input v-model.trim="person" placeholder="对方姓名或称呼" maxlength="80" required /></label>
        <label>金额（元）
          <span class="money">
            <input v-model.trim="amount" inputmode="decimal" placeholder="0.00" maxlength="14" required />
            <button v-if="loan" type="button" @click="amount = formatCentsPlain(loan.remaining)">全部结清</button>
          </span>
        </label>
        <div class="pair">
          <label>日期<input v-model="date" type="date" :min="loan && localDay(loan.transaction.transactedAt)" required /></label>
          <label>账户<select v-model="accountId" required>
            <option v-for="account in store.accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
          </select></label>
        </div>
        <label>事由 / 备注<input v-model="remark" :placeholder="kind.startsWith('gift') ? '如婚礼、乔迁、生日' : '选填'" maxlength="120" /></label>
        <label v-if="kind.startsWith('gift')">还礼状态
          <select v-model="giftReturned">
            <option :value="false">未还礼</option>
            <option :value="true">{{ kind === 'giftOut' ? '对方' : '自己' }}已还礼</option>
          </select>
        </label>
        <p>保存后同步记入账本{{ type.flowType === 'INCOME' ? '收入' : '支出' }}。{{ loan ? '已记过账请选「关联已有流水」。' : '已有流水请直接修改原账单的分类。' }}</p>
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
    </form>
  </BaseSheet>
</template>

<style scoped>
.entry, label { display: grid; min-width: 0; gap: 12px; }
.entry { grid-template-columns: minmax(0, 1fr); }
header, .money { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
button { border: 0; padding: 8px; cursor: pointer; background: none; color: var(--primary); font-weight: 700; white-space: nowrap; }
button.submit, button[aria-pressed="true"] { background: var(--primary); color: var(--surface); border-radius: 18px; padding-inline: 16px; }
.pair, .switch { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
label, p, small { color: var(--muted-strong); font-size: .76rem; line-height: 1.5; overflow-wrap: anywhere; }
label { gap: 5px; }
p { margin: 0; }
input:not([type="radio"]), select {
  min-width: 0; width: 100%; min-height: 44px; padding: 10px; color: var(--text);
  border: 1px solid var(--line); border-radius: 12px; background: var(--surface); font-size: 1rem;
}
.candidates { max-height: 38vh; overflow-y: auto; }
.candidates label { display: flex; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--line); color: var(--text); }
.candidates span { flex: 1; }
small { display: block; font-size: .68rem; }
[role="alert"] { color: var(--danger); }
</style>
