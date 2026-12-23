<script setup lang="ts">
import type { CategoryEntity } from '../../../categories/models/category'

defineProps<{
  primaryCategories: CategoryEntity[]
  subcategories: CategoryEntity[]
  selectedPrimaryId: string
  selectedSubcategoryId: string
}>()

const emit = defineEmits<{
  selectPrimary: [category: CategoryEntity]
  selectSubcategory: [category: CategoryEntity]
}>()
</script>

<template>
  <div class="category-picker">
    <div class="category-grid" aria-label="一级分类">
      <button
        v-for="category in primaryCategories"
        :key="category.id"
        class="category-option"
        :class="{ active: selectedPrimaryId === category.id }"
        type="button"
        @click="emit('selectPrimary', category)"
      >
        <span>{{ category.icon }}</span>
        <small>{{ category.name }}</small>
      </button>
    </div>

    <div v-if="subcategories.length" class="subcategory-strip" aria-label="二级分类">
      <button
        v-for="category in subcategories"
        :key="category.id"
        type="button"
        :class="{ active: selectedSubcategoryId === category.id }"
        @click="emit('selectSubcategory', category)"
      >
        {{ category.name }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.category-picker {
  display: grid;
  gap: 4px;
  min-height: min-content;
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px 6px;
  max-height: 9rem;
  margin: 0;
  padding: 4px 2px 8px;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
}

.category-grid::-webkit-scrollbar,
.subcategory-strip::-webkit-scrollbar {
  display: none;
}

.category-option {
  display: grid;
  align-content: start;
  justify-items: center;
  gap: 5px;
  min-width: 0;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.category-option > span {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 16px;
  background: var(--surface-soft);
  font-size: 1.25rem;
  transition: background 0.15s ease, box-shadow 0.15s ease, color 0.15s ease;
}

.category-option small {
  max-width: 100%;
  overflow: hidden;
  font-size: 0.62rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.category-option.active {
  color: var(--primary);
}

.category-option.active > span {
  background: var(--primary);
  color: white;
  box-shadow: 0 8px 18px rgba(56, 85, 224, 0.28);
}

.category-option.active small {
  font-weight: 800;
}

.subcategory-strip {
  display: flex;
  flex-shrink: 0;
  gap: 6px;
  min-height: 34px;
  margin: 2px 0 4px;
  padding: 2px 0 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.subcategory-strip button {
  flex: 0 0 auto;
  padding: 6px 11px;
  border: 0;
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--muted);
  cursor: pointer;
  font-size: 0.68rem;
  font-weight: 700;
}

.subcategory-strip button.active {
  background: var(--primary-soft);
  color: var(--primary);
}
</style>
