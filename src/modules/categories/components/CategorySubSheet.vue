<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import type { CategoryEntity } from '../models/category'

const props = defineProps<{
  open: boolean
  parent: CategoryEntity | null
  children: CategoryEntity[]
}>()

const emit = defineEmits<{
  close: []
  editParent: []
  addChild: [name: string]
  removeChild: [id: string]
  reorderChildren: [orderedIds: string[]]
}>()

const newName = ref('')
const displayChildren = ref<CategoryEntity[]>([])
const draggingId = ref<string | null>(null)

const title = computed(() =>
  props.parent ? `${props.parent.name} - 子分类管理` : '子分类管理',
)

watch(
  () => [props.open, props.children] as const,
  ([open]) => {
    if (!open) return
    displayChildren.value = [...props.children]
    newName.value = ''
    draggingId.value = null
  },
  { deep: true },
)

function submitChild(): void {
  const name = newName.value.trim()
  if (!name) return
  emit('addChild', name)
  newName.value = ''
}

function onDragStart(id: string): void {
  draggingId.value = id
}

function onDragEnter(targetId: string): void {
  if (!draggingId.value || draggingId.value === targetId) return
  const from = displayChildren.value.findIndex((item) => item.id === draggingId.value)
  const to = displayChildren.value.findIndex((item) => item.id === targetId)
  if (from < 0 || to < 0) return
  const next = [...displayChildren.value]
  const [moved] = next.splice(from, 1)
  if (!moved) return
  next.splice(to, 0, moved)
  displayChildren.value = next
}

function onDragEnd(): void {
  if (!draggingId.value) return
  draggingId.value = null
  emit(
    'reorderChildren',
    displayChildren.value.map((item) => item.id),
  )
}
</script>

<template>
  <BaseSheet :open="open" :label="title" @close="emit('close')">
    <header class="sheet-header">
      <div class="parent">
        <span class="icon">{{ parent?.icon || '🏷️' }}</span>
        <div>
          <h2>{{ title }}</h2>
          <button type="button" @click="emit('editParent')">编辑一级分类</button>
        </div>
      </div>
      <button aria-label="关闭" type="button" @click="emit('close')">
        <AppIcon name="close" />
      </button>
    </header>

    <p class="hint">拖动胶囊可调整子分类顺序；点 × 删除</p>

    <div class="chips">
      <div v-if="displayChildren.length === 0" class="empty">暂无子分类，输入后直接添加</div>
      <div
        v-for="child in displayChildren"
        :key="child.id"
        class="chip"
        :class="{ dragging: draggingId === child.id }"
        draggable="true"
        @dragstart="onDragStart(child.id)"
        @dragenter.prevent="onDragEnter(child.id)"
        @dragover.prevent
        @dragend="onDragEnd"
      >
        <span>{{ child.name }}</span>
        <button aria-label="删除子分类" type="button" @click="emit('removeChild', child.id)">×</button>
      </div>
    </div>

    <form class="add-row" @submit.prevent="submitChild">
      <input
        v-model="newName"
        maxlength="20"
        placeholder="输入新子分类名称（如：夜宵外卖）"
        type="text"
      />
      <button type="submit">添加</button>
    </form>
  </BaseSheet>
</template>

<style scoped>
.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;
}

.parent {
  display: grid;
  grid-template-columns: 40px 1fr;
  gap: 10px;
  align-items: center;
}

.icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 14px;
  background: var(--surface-soft);
  font-size: 1.2rem;
}

h2 {
  margin: 0;
  font-size: 0.92rem;
}

.parent button,
.sheet-header > button {
  border: 0;
  background: transparent;
  cursor: pointer;
}

.parent button {
  margin-top: 4px;
  padding: 0;
  color: var(--primary);
  font-size: 0.68rem;
  font-weight: 700;
}

.sheet-header > button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface-soft);
}

.hint,
.empty {
  color: var(--muted);
  font-size: 0.62rem;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 16px;
  min-height: 40px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 999px;
  background: var(--surface-soft);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: grab;
}

.chip.dragging {
  opacity: 0.55;
}

.chip button {
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.add-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
}

input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.82rem;
}

.add-row button {
  min-width: 72px;
  border: 0;
  border-radius: 12px;
  background: var(--primary);
  color: white;
  font-weight: 700;
  cursor: pointer;
}
</style>
