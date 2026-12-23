import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, type Ref } from 'vue'
import {
  TRANSACTION_LIST_PAGE_SIZE,
  countGroupItems,
  takeVisibleGroups,
  visibleCountForMonth,
} from '../services/transaction_list_window'

export function useIncrementalGroups<T extends { dateKey: string; items: unknown[] }>(
  groups: Ref<T[]>,
  pageSize = TRANSACTION_LIST_PAGE_SIZE,
) {
  const visibleItemCount = ref(pageSize)
  const sentinel = ref<HTMLElement | null>(null)
  const visibleGroups = computed(() => takeVisibleGroups(groups.value, visibleItemCount.value))
  const hasMore = computed(() => countGroupItems(visibleGroups.value) < countGroupItems(groups.value))
  let filling = false
  let scrollRoot: HTMLElement | null = null

  function reset(): void {
    visibleItemCount.value = pageSize
  }

  function ensureMonthVisible(monthKey: string): void {
    const needed = visibleCountForMonth(groups.value, monthKey)
    if (needed > visibleItemCount.value) visibleItemCount.value = needed
  }

  function isSentinelNearViewport(): boolean {
    const element = sentinel.value
    const root = scrollRoot ?? element?.closest<HTMLElement>('.app-main') ?? null
    if (!element || !root) return false
    return element.getBoundingClientRect().top <= root.getBoundingClientRect().bottom + 280
  }

  async function loadMore(): Promise<void> {
    if (!hasMore.value || filling) return
    filling = true
    try {
      visibleItemCount.value += pageSize
      await nextTick()
    } finally {
      filling = false
    }
  }

  function handleScroll(): void {
    if (isSentinelNearViewport()) void loadMore()
  }

  function connect(): void {
    disconnect()
    scrollRoot = sentinel.value?.closest<HTMLElement>('.app-main')
      ?? document.querySelector<HTMLElement>('.app-main')
    scrollRoot?.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
  }

  function disconnect(): void {
    scrollRoot?.removeEventListener('scroll', handleScroll)
    scrollRoot = null
  }

  onMounted(() => {
    void nextTick(() => connect())
  })
  onActivated(() => {
    void nextTick(() => connect())
  })
  onDeactivated(() => {
    disconnect()
  })
  onBeforeUnmount(() => {
    disconnect()
  })

  return {
    sentinel,
    visibleGroups,
    hasMore,
    reset,
    loadMore,
    ensureMonthVisible,
  }
}
