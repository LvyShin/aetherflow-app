<script setup lang="ts">
import { reactive, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import type { CategoryEntity, CategoryFlowType } from '../models/category'

const props = defineProps<{
  open: boolean
  flowType: CategoryFlowType
  category?: CategoryEntity | null
}>()

const emit = defineEmits<{
  close: []
  save: [payload: { name: string; icon: string }]
  remove: []
}>()

const form = reactive({
  name: '',
  icon: '🏷️',
})

const isEditing = () => Boolean(props.category)

watch(
  () => [props.open, props.category] as const,
  ([open]) => {
    if (!open) return
    form.name = props.category?.name ?? ''
    form.icon = props.category?.icon ?? '🏷️'
  },
)

function submit(): void {
  if (!form.name.trim()) return
  emit('save', { name: form.name.trim(), icon: form.icon.trim() || '🏷️' })
}
</script>

<template>
  <BaseSheet
    :open="open"
    :label="isEditing() ? '编辑一级分类' : '新增一级分类'"
    @close="emit('close')"
  >
    <header class="sheet-header">
      <h2>{{ isEditing() ? '编辑一级分类' : `新增${flowType === 'EXPENSE' ? '支出' : '收入'}分类` }}</h2>
      <button aria-label="关闭" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>
    <form class="form" @submit.prevent="submit">
      <label>
        图标
        <input v-model="form.icon" maxlength="8" type="text" />
      </label>
      <label>
        名称
        <input v-model="form.name" maxlength="20" placeholder="例如：宠物乐园" type="text" />
      </label>
      <button class="primary" type="submit">{{ isEditing() ? '保存修改' : '添加分类' }}</button>
      <button v-if="isEditing()" class="danger" type="button" @click="emit('remove')">删除分类</button>
    </form>
  </BaseSheet>
</template>

<style scoped>
.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.sheet-header h2 {
  margin: 0;
  font-size: 1rem;
}

.sheet-header button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--surface-soft);
  cursor: pointer;
}

.form {
  display: grid;
  gap: 10px;
}

label {
  display: grid;
  gap: 6px;
  color: var(--muted);
  font-size: 0.68rem;
}

input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
}

.primary,
.danger {
  margin-top: 6px;
  min-height: 44px;
  border: 0;
  border-radius: 14px;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
}

.primary {
  background: var(--primary);
  color: white;
}

.danger {
  background: rgba(231, 79, 89, 0.1);
  color: var(--danger);
}
</style>
