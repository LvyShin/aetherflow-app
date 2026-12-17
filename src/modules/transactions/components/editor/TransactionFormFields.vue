<script setup lang="ts">
import type { AccountEntity } from '../../../accounts/models/account'

defineProps<{
  accounts: AccountEntity[]
  categoryLabel: string
  amountText: string
}>()

const merchant = defineModel<string>('merchant', { required: true })
const remark = defineModel<string>('remark', { required: true })
const accountId = defineModel<string>('accountId', { required: true })
const dateTime = defineModel<string>('dateTime', { required: true })
</script>

<template>
  <div class="amount-bar">
    <div class="amount-meta">
      <div class="category-line">{{ categoryLabel || '请选择分类' }}</div>
      <input
        v-model="merchant"
        class="merchant-input"
        maxlength="80"
        placeholder="点击填写备注…"
        type="text"
      />
    </div>
    <strong class="amount-value">{{ amountText }}</strong>
  </div>

  <div class="meta-row">
    <label class="meta-field">
      <span>账户</span>
      <select v-model="accountId">
        <option v-for="account in accounts" :key="account.id" :value="account.id">
          {{ account.name }}
        </option>
      </select>
    </label>
    <label class="meta-field">
      <span>时间</span>
      <input v-model="dateTime" type="datetime-local" />
    </label>
    <label class="meta-field remark-field">
      <span>补充</span>
      <input v-model="remark" maxlength="120" placeholder="可选" type="text" />
    </label>
  </div>
</template>

<style scoped>
.amount-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface-soft);
}

.amount-meta {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.category-line {
  color: var(--muted);
  font-size: 0.68rem;
  font-weight: 650;
}

.merchant-input {
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: 0.78rem;
  font-weight: 600;
}

.amount-value {
  flex: 0 0 auto;
  max-width: 42%;
  overflow: hidden;
  color: var(--text);
  font-size: 1.55rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-row {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr 0.9fr;
  gap: 8px;
  margin-top: 8px;
}

.meta-field {
  display: grid;
  gap: 4px;
  min-width: 0;
  color: var(--muted);
  font-size: 0.58rem;
  font-weight: 650;
}

.meta-field input,
.meta-field select {
  width: 100%;
  min-width: 0;
  padding: 8px 9px;
  border: 1px solid var(--line);
  border-radius: 10px;
  outline: none;
  background: var(--surface);
  color: var(--text);
  font-size: 0.68rem;
}

@media (max-width: 380px) {
  .meta-row {
    grid-template-columns: 1fr 1fr;
  }

  .remark-field {
    grid-column: 1 / -1;
  }
}
</style>
