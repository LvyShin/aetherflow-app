<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { reportYear } from '../../router/modules/reports'
import AppIcon from './AppIcon.vue'
import BaseSheet from './BaseSheet.vue'
import { currentTheme, setTheme, themeLabels, themeMode, type ThemeMode } from '../platform/appearance'
import { useTransactionSelectionStore } from '../../modules/transactions/stores/use_transaction_selection_store'

const route = useRoute()
const router = useRouter()
const selectionStore = useTransactionSelectionStore()
const yearDetail = computed(() => route.name === 'Reports' && reportYear(route.query.year) !== null)
const title = computed(() => yearDetail.value ? '年度详情' : String(route.meta.title ?? '记账'))
const showBack = computed(() => yearDetail.value || Boolean(route.meta.showBack))
const backLabel = computed(() => yearDetail.value ? '年份对比' : String(route.meta.backLabel ?? '上一页'))
const isTransactions = computed(() => route.name === 'Transactions')
const themeOpen = ref(false)

function chooseTheme(mode: ThemeMode): void {
  setTheme(mode)
  themeOpen.value = false
}

watch(
  () => route.name,
  (routeName) => {
    themeOpen.value = false
    if (routeName !== 'Transactions') selectionStore.cancel()
  },
)

function openYesterdayReview(): void {
  window.dispatchEvent(new CustomEvent('aetherflow:open-yesterday-review'))
}

function openSearch(): void {
  selectionStore.cancel()
  router.push('/transactions/search')
}

function goBack(): void {
  if (yearDetail.value) {
    const compare = reportYear(route.query.compare) ?? reportYear(route.query.year)
    const target = { name: 'Reports', query: { compare, focus: route.query.focus } }
    if (window.history.state?.back === router.resolve(target).fullPath) router.back()
    else void router.replace(target)
    return
  }
  router.push(String(route.meta.backTo ?? '/transactions'))
}
</script>

<template>
  <header class="app-header">
    <div class="header-side header-left">
      <button
        v-if="showBack"
        class="header-action back-action"
        :aria-label="`返回${backLabel}`"
        :title="`返回${backLabel}`"
        @click="goBack"
      >
        <AppIcon name="back" />
      </button>
    </div>

    <h1>{{ title }}</h1>

    <div class="header-side header-right">
      <template v-if="isTransactions">
        <button
          class="header-action"
          aria-label="查看昨日账单核对"
          title="查看昨日账单核对"
          @click="openYesterdayReview"
        >
          <AppIcon name="calendar" />
        </button>
        <button class="header-action" aria-label="搜索记账" title="搜索记账" @click="openSearch">
          <AppIcon name="search" />
        </button>
        <button
          class="header-action"
          :class="{ 'is-active': selectionStore.active }"
          :aria-label="selectionStore.active ? '退出多选' : '多选删除'"
          :title="selectionStore.active ? '退出多选' : '多选删除'"
          @click="selectionStore.toggleMode"
        >
          <AppIcon name="check-square" />
        </button>
      </template>
      <template v-else-if="!showBack">
        <button class="header-action" aria-label="报表" @click="router.push('/reports')">
          <AppIcon name="chart" />
        </button>
        <button
          class="header-action" aria-label="切换主题" aria-haspopup="dialog"
          :title="`背景主题：${themeLabels[themeMode]}`" @click="themeOpen = true"
        >
          <AppIcon :name="currentTheme === 'dark' ? 'moon' : 'sun'" />
        </button>
      </template>
    </div>
    <BaseSheet :open="themeOpen" label="背景主题" content-class="centered" @close="themeOpen = false">
      <div class="theme-picker" @keydown.esc="themeOpen = false">
        <strong>背景主题</strong>
        <button
          v-for="(label, mode) in themeLabels" :key="mode" type="button"
          :aria-pressed="themeMode === mode" @click="chooseTheme(mode)"
        >
          <AppIcon :name="mode === 'system' ? 'system' : mode === 'dark' ? 'moon' : 'sun'" />
          {{ label }}
          <span v-if="themeMode === mode" aria-hidden="true">✓</span>
        </button>
        <button type="button" class="cancel" @click="themeOpen = false">取消</button>
      </div>
    </BaseSheet>
  </header>
</template>

<style scoped>
.theme-picker { display: grid; gap: 8px; }
.theme-picker strong { margin: 0 0 6px; text-align: center; }
.theme-picker button {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  font-size: 0.85rem;
  cursor: pointer;
}
.theme-picker button[aria-pressed="true"] {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: currentColor;
}
.theme-picker span { margin-left: auto; }
.theme-picker .cancel { justify-content: center; color: var(--muted-strong); }

.app-header {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: calc(56px + env(safe-area-inset-top));
  padding: env(safe-area-inset-top) 10px 0;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(18px);
}

.app-header h1 {
  position: absolute;
  top: env(safe-area-inset-top);
  bottom: 0;
  left: 50%;
  display: grid;
  place-items: center;
  max-width: calc(100% - 190px);
  overflow: hidden;
  margin: 0;
  transform: translateX(-50%);
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-side {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 2px;
}

.header-left {
  justify-content: flex-start;
}

.header-right {
  justify-content: flex-end;
}

.header-action {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted-strong);
  cursor: pointer;
}

.header-action:hover {
  background: var(--surface-soft);
}

.back-action {
  border: 1px solid var(--line);
  background: var(--surface);
}

.header-action.is-active {
  background: var(--primary-soft);
  color: var(--primary);
}

@media (min-width: 700px) {
  .app-header {
    border-radius: 28px 28px 0 0;
  }
}
</style>
