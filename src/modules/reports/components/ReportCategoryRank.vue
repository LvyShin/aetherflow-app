<script setup lang="ts">
import { formatCents } from '../../../shared/utils/money'
import type { ReportCategoryRankItem } from '../models/report'

defineProps<{
  items: ReportCategoryRankItem[]
}>()

const emit = defineEmits<{
  select: [categoryId: string]
}>()
</script>

<template>
  <section class="rank-card">
    <header>
      <strong>分类排行</strong>
      <span>点击下钻明细</span>
    </header>
    <div v-if="items.length === 0" class="empty">本周期暂无分类数据</div>
    <button
      v-for="item in items"
      :key="item.categoryId"
      class="rank-row"
      type="button"
      @click="emit('select', item.categoryId)"
    >
      <span class="icon">{{ item.categoryIcon }}</span>
      <div class="main">
        <div class="title-row">
          <strong>{{ item.categoryName }}</strong>
          <b>¥{{ formatCents(item.amount) }}</b>
        </div>
        <div class="bar-track">
          <i :style="{ width: `${Math.max(item.ratio * 100, 2)}%` }" />
        </div>
        <small>{{ item.count }} 笔 · {{ (item.ratio * 100).toFixed(1) }}%</small>
      </div>
      <span class="chevron">›</span>
    </button>
  </section>
</template>

<style scoped>
.rank-card {
  display: grid;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

header strong {
  font-size: 0.86rem;
}

header span,
.empty,
small {
  color: var(--muted);
  font-size: 0.64rem;
}

.empty {
  padding: 18px 0;
  text-align: center;
}

.rank-row {
  display: grid;
  grid-template-columns: 36px 1fr auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 10px 4px;
  border: 0;
  border-top: 1px solid var(--line);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.rank-row:first-of-type {
  border-top: 0;
}

.icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--surface-soft);
}

.main {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.title-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.title-row strong,
.title-row b {
  font-size: 0.78rem;
}

.bar-track {
  overflow: hidden;
  height: 6px;
  border-radius: 999px;
  background: var(--surface-soft);
}

.bar-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--primary), #7b91ff);
}

.chevron {
  color: var(--muted);
}
</style>
