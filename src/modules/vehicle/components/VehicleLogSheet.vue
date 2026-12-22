<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'

const props = defineProps<{
  open: boolean
  editing: boolean
  kind: '加油' | '充电' | '维保'
  detail: string
  remark?: string
  choices: string[]
  removable?: boolean
}>()
const emit = defineEmits<{
  close: []
  submit: [detail: string, remark: string]
  remove: []
}>()
const date = defineModel<string>('date', { required: true })
const amount = defineModel<number | ''>('amount', { required: true })
const mileage = defineModel<number | ''>('mileage', { required: true })
const maintenance = computed(() => props.kind === '维保')
const title = computed(() => props.editing ? `编辑${props.kind}记录` : maintenance.value ? '记维保' : '记一笔')
const detailLabel = computed(() => {
  if (maintenance.value) return '维保项目'
  return props.kind === '充电' ? '充电模式' : '油品号'
})
const detailLimit = computed(() => maintenance.value ? 120 : 20)
const text = ref('')
const note = ref('')

watch(
  () => [props.detail, props.remark] as const,
  ([detail, remark]) => {
    text.value = detail
    note.value = remark ?? ''
  },
  { immediate: true },
)

function choose(choice: string): void {
  if (!maintenance.value) {
    text.value = choice
    return
  }
  const items = text.value.split('、').filter(Boolean)
  const next = (items.includes(choice) ? items.filter((item) => item !== choice) : [...items, choice]).join('、')
  if (next.length <= detailLimit.value) text.value = next
}

function submit(): void {
  emit('submit', text.value.trim(), note.value.trim())
}
</script>

<template>
  <BaseSheet v-if="open" open :label="title" @close="emit('close')">
    <form class="log-form" @submit.prevent="submit">
      <header>
        <button type="button" aria-label="返回" class="back" @click="emit('close')">
          <AppIcon name="back" :size="24" />
        </button>
        <h2>{{ title }}</h2>
        <button type="submit" class="submit">{{ editing ? '保存' : '提交' }}</button>
      </header>

      <div class="meta">
        <slot name="category">
          <strong>{{ kind === '加油' ? '燃油' : kind }}费</strong>
        </slot>
        <input
          v-model="date"
          :aria-label="maintenance ? '进站日期' : `${kind}时间`"
          :type="maintenance ? 'date' : 'datetime-local'"
          required
        />
      </div>

      <div class="choices" role="group" :aria-label="detailLabel">
        <b>{{ detailLabel }}</b>
        <button
          v-for="choice in choices"
          :key="choice"
          type="button"
          :aria-pressed="maintenance ? text.split('、').includes(choice) : text === choice"
          @click="choose(choice)"
        >
          {{ choice }}
        </button>
      </div>
      <input
        v-model="text"
        :aria-label="detailLabel"
        :maxlength="detailLimit"
        :required="maintenance"
        :pattern="maintenance ? '.*\\S.*' : undefined"
        :placeholder="maintenance ? '选择或填写维保项目，可多选' : `可自定义${detailLabel}`"
        type="text"
      />

      <label class="amount">
        <span>¥</span>
        <input
          v-model.number="amount"
          aria-label="金额（元）"
          inputmode="decimal"
          :min="maintenance ? 0 : 0.01"
          placeholder="0.00"
          required
          step="0.01"
          type="number"
        />
        <small>金额（元）</small>
      </label>

      <slot />
      <label class="row">
        <span>表显里程<em>*</em></span>
        <input
          v-model.number="mileage"
          inputmode="decimal"
          min="0.01"
          placeholder="当前里程"
          required
          step="any"
          type="number"
        />
        <small>公里</small>
      </label>
      <slot name="extra" />

      <label class="note">
        <textarea
          v-model="note"
          aria-label="备注"
          maxlength="200"
          placeholder="备注（选填）"
          rows="3"
        />
        <small>{{ note.length }}/200</small>
      </label>
      <button v-if="editing && removable !== false" type="button" class="danger" @click="emit('remove')">
        删除记录
      </button>
    </form>
  </BaseSheet>
</template>

<style scoped>
.log-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  color: var(--text);
  font-size: 0.86rem;
}

header {
  position: sticky;
  z-index: 1;
  top: -16px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding-block: 8px;
  background: var(--bg);
}

h2 {
  margin: 0;
  font-size: 1rem;
}

button {
  min-height: 40px;
  padding-inline: 16px;
  border: 0;
  border-radius: 999px;
  background: var(--surface);
  font-weight: 700;
  cursor: pointer;
}

.back {
  display: grid;
  place-items: center;
  justify-self: start;
  width: 40px;
  padding: 0;
  background: transparent;
}

.submit {
  justify-self: end;
}

.submit,
.choices button[aria-pressed='true'],
.meta strong {
  background: var(--primary);
  color: var(--surface);
}

.meta,
.choices,
.amount,
.row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta,
.choices {
  flex-wrap: wrap;
}

.meta strong {
  margin-left: -18px;
  padding: 9px 16px 9px 18px;
  border-radius: 0 999px 999px 0;
}

.choices button {
  min-height: 36px;
  padding-inline: 12px;
  color: var(--muted-strong);
}

.log-form :deep(input:not([type='checkbox'])),
.note,
.amount {
  min-width: 0;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 1rem;
}

.log-form .meta input {
  width: auto;
  max-width: 100%;
  margin-left: auto;
  padding: 6px;
  font-size: 0.86rem;
}

.amount {
  padding: 14px;
  font-size: 1.6rem;
  font-weight: 600;
}

.log-form .amount input {
  min-height: 36px;
  padding: 0;
  border: 0;
  font-size: inherit;
}

.row span,
small {
  flex-shrink: 0;
}

em {
  color: var(--danger);
}

small {
  color: var(--muted-strong);
  font-size: 0.74rem;
  font-weight: 400;
}

.note {
  display: grid;
  gap: 4px;
  text-align: right;
}

textarea {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  resize: vertical;
}

.danger {
  border-radius: 12px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}

@media (max-width: 360px) {
  .choices {
    gap: 6px;
  }

  .choices button {
    padding-inline: 9px;
  }

  .log-form .meta input {
    font-size: 0.8rem;
  }
}
</style>
