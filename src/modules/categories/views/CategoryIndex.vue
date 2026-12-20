<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import CategoryPrimarySheet from '../components/CategoryPrimarySheet.vue'
import CategorySubSheet from '../components/CategorySubSheet.vue'
import type { CategoryEntity, CategoryFlowType } from '../models/category'
import { useCategoryStore } from '../stores/use_category_store'

const store = useCategoryStore()
const { expensePrimaries, incomePrimaries, loading, error } = storeToRefs(store)

const primarySheetOpen = ref(false)
const subSheetOpen = ref(false)
const editingPrimary = ref<CategoryEntity | null>(null)
const managingParent = ref<CategoryEntity | null>(null)
const creatingFlow = ref<CategoryFlowType>('EXPENSE')

const expenseList = ref<CategoryEntity[]>([])
const incomeList = ref<CategoryEntity[]>([])
const draggingId = ref<string | null>(null)
const draggingFlow = ref<CategoryFlowType | null>(null)
const suppressClick = ref(false)

const managingChildren = computed(() =>
  managingParent.value ? store.childrenOf(managingParent.value.id) : [],
)

watch(
  expensePrimaries,
  (value) => {
    expenseList.value = [...value]
  },
  { immediate: true },
)

watch(
  incomePrimaries,
  (value) => {
    incomeList.value = [...value]
  },
  { immediate: true },
)

onMounted(() => {
  void store.initialize()
})

function openCreatePrimary(flowType: CategoryFlowType): void {
  creatingFlow.value = flowType
  editingPrimary.value = null
  primarySheetOpen.value = true
}

function openManage(category: CategoryEntity): void {
  if (suppressClick.value) {
    suppressClick.value = false
    return
  }
  managingParent.value = category
  subSheetOpen.value = true
}

function openEditParent(): void {
  if (!managingParent.value) return
  editingPrimary.value = managingParent.value
  creatingFlow.value = managingParent.value.flowType
  primarySheetOpen.value = true
}

async function handleSavePrimary(payload: { name: string; icon: string }): Promise<void> {
  try {
    if (editingPrimary.value) {
      await store.updateCategory(editingPrimary.value.id, payload)
      if (managingParent.value?.id === editingPrimary.value.id) {
        managingParent.value = {
          ...managingParent.value,
          name: payload.name,
          icon: payload.icon,
        }
      }
    } else {
      await store.createCategory({
        name: payload.name,
        icon: payload.icon,
        flowType: creatingFlow.value,
      })
    }
    primarySheetOpen.value = false
    editingPrimary.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存分类失败')
  }
}

async function handleDeletePrimary(): Promise<void> {
  if (!editingPrimary.value) return
  if (!window.confirm(`确定删除「${editingPrimary.value.name}」及其子分类吗？`)) return
  try {
    await store.deleteCategory(editingPrimary.value.id)
    primarySheetOpen.value = false
    subSheetOpen.value = false
    editingPrimary.value = null
    managingParent.value = null
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除失败')
  }
}

async function handleAddChild(name: string): Promise<void> {
  if (!managingParent.value) return
  try {
    await store.createCategory({
      name,
      icon: managingParent.value.icon,
      flowType: managingParent.value.flowType,
      parentId: managingParent.value.id,
    })
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '添加子分类失败')
  }
}

async function handleRemoveChild(id: string): Promise<void> {
  if (!window.confirm('确定删除该子分类吗？')) return
  try {
    await store.deleteCategory(id)
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '删除失败')
  }
}

async function handleReorderChildren(orderedIds: string[]): Promise<void> {
  if (!managingParent.value) return
  try {
    await store.reorderChildren(managingParent.value.id, orderedIds)
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '排序失败')
  }
}

function listFor(flowType: CategoryFlowType): CategoryEntity[] {
  return flowType === 'EXPENSE' ? expenseList.value : incomeList.value
}

function setListFor(flowType: CategoryFlowType, next: CategoryEntity[]): void {
  if (flowType === 'EXPENSE') expenseList.value = next
  else incomeList.value = next
}

function onPrimaryDragStart(flowType: CategoryFlowType, id: string, event: DragEvent): void {
  draggingFlow.value = flowType
  draggingId.value = id
  suppressClick.value = true
  event.dataTransfer?.setData('text/plain', id)
}

function onPrimaryDragEnter(flowType: CategoryFlowType, targetId: string): void {
  if (draggingFlow.value !== flowType || !draggingId.value || draggingId.value === targetId) {
    return
  }
  const list = [...listFor(flowType)]
  const from = list.findIndex((item) => item.id === draggingId.value)
  const to = list.findIndex((item) => item.id === targetId)
  if (from < 0 || to < 0) return
  const [moved] = list.splice(from, 1)
  if (!moved) return
  list.splice(to, 0, moved)
  setListFor(flowType, list)
}

async function onPrimaryDragEnd(flowType: CategoryFlowType): Promise<void> {
  if (!draggingId.value || draggingFlow.value !== flowType) {
    draggingId.value = null
    draggingFlow.value = null
    return
  }
  draggingId.value = null
  draggingFlow.value = null
  try {
    await store.reorderPrimaries(
      flowType,
      listFor(flowType).map((item) => item.id),
    )
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '排序失败')
  }
}
</script>

<template>
  <div class="category-page">
    <p class="hint">拖动一级分类可排序；点击分类可管理子分类或编辑</p>

    <p v-if="error" class="form-error">{{ error }}</p>
    <div v-if="loading" class="loading-state"><span />正在加载分类树…</div>

    <template v-else>
      <section class="group">
        <h3>支出管理</h3>
        <div class="grid">
          <button
            v-for="category in expenseList"
            :key="category.id"
            class="cat-item"
            type="button"
            :class="{ dragging: draggingId === category.id }"
            draggable="true"
            @click="openManage(category)"
            @dragstart="onPrimaryDragStart('EXPENSE', category.id, $event)"
            @dragenter.prevent="onPrimaryDragEnter('EXPENSE', category.id)"
            @dragover.prevent
            @dragend="onPrimaryDragEnd('EXPENSE')"
          >
            <span class="icon">
              {{ category.icon }}
              <i v-if="store.childrenOf(category.id).length > 0" />
            </span>
            <strong>{{ category.name }}</strong>
          </button>
          <button class="cat-item add" type="button" @click="openCreatePrimary('EXPENSE')">
            <span class="icon dashed">＋</span>
            <strong>添加</strong>
          </button>
        </div>
      </section>

      <section class="group">
        <h3>收入管理</h3>
        <div class="grid">
          <button
            v-for="category in incomeList"
            :key="category.id"
            class="cat-item"
            type="button"
            :class="{ dragging: draggingId === category.id }"
            draggable="true"
            @click="openManage(category)"
            @dragstart="onPrimaryDragStart('INCOME', category.id, $event)"
            @dragenter.prevent="onPrimaryDragEnter('INCOME', category.id)"
            @dragover.prevent
            @dragend="onPrimaryDragEnd('INCOME')"
          >
            <span class="icon">
              {{ category.icon }}
              <i v-if="store.childrenOf(category.id).length > 0" />
            </span>
            <strong>{{ category.name }}</strong>
          </button>
          <button class="cat-item add" type="button" @click="openCreatePrimary('INCOME')">
            <span class="icon dashed">＋</span>
            <strong>添加</strong>
          </button>
        </div>
      </section>
    </template>

    <CategorySubSheet
      :children="managingChildren"
      :open="subSheetOpen"
      :parent="managingParent"
      @add-child="handleAddChild"
      @close="subSheetOpen = false; managingParent = null"
      @edit-parent="openEditParent"
      @remove-child="handleRemoveChild"
      @reorder-children="handleReorderChildren"
    />

    <CategoryPrimarySheet
      :category="editingPrimary"
      :flow-type="creatingFlow"
      :open="primarySheetOpen"
      @close="primarySheetOpen = false; editingPrimary = null"
      @remove="handleDeletePrimary"
      @save="handleSavePrimary"
    />
  </div>
</template>

<style scoped>
.category-page {
  display: grid;
  gap: 16px;
  padding-bottom: 12px;
  margin-top: 4px;
}

.hint {
  margin: 0;
  color: var(--muted);
  font-size: 0.64rem;
}

.group {
  display: grid;
  gap: 10px;
}

h3 {
  margin: 0;
  padding: 0 4px;
  font-size: 0.86rem;
}

.grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px 8px;
  padding: 16px 12px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.cat-item {
  display: grid;
  gap: 6px;
  justify-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: grab;
}

.cat-item.dragging {
  opacity: 0.5;
}

.cat-item.add {
  color: var(--primary);
  cursor: pointer;
}

.icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 16px;
  background: var(--surface-soft);
  font-size: 1.2rem;
}

.icon.dashed {
  border: 2px dashed color-mix(in srgb, var(--primary) 40%, transparent);
  background: transparent;
  color: var(--primary);
  font-size: 1rem;
  font-weight: 700;
}

.icon i {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 8px;
  height: 8px;
  border: 1px solid var(--surface);
  border-radius: 50%;
  background: var(--primary);
}

.cat-item strong {
  font-size: 0.62rem;
  font-weight: 700;
}

.loading-state,
.form-error {
  margin: 0;
}

.loading-state {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 36px 12px;
  color: var(--muted);
  font-size: 0.72rem;
}

.loading-state span {
  width: 28px;
  height: 28px;
  border: 2px solid var(--line);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.form-error {
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(231, 79, 89, 0.08);
  color: var(--danger);
  font-size: 0.68rem;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 360px) {
  .grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
