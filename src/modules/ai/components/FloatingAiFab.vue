<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useAiStore } from '../stores/use_ai_store'

const FAB_SIZE = 52
const PEEK_SIZE = 22
const EDGE_GAP = 8
const COLLAPSE_DELAY_MS = 2800
const STORAGE_KEY = 'aetherflow:ai-fab:v1'

const aiStore = useAiStore()
const { fabVisible, chatOpen } = storeToRefs(aiStore)

const y = ref(0)
const dock = ref<'left' | 'right'>('right')
const collapsed = ref(false)
const dragging = ref(false)
const viewportWidth = ref(typeof window === 'undefined' ? 390 : window.innerWidth)
const liveX = ref(0)

let startX = 0
let startY = 0
let originX = 0
let originY = 0
let moved = false
let wasCollapsedOnDown = false
let collapseTimer: number | undefined

const x = computed(() => {
  if (dragging.value) return liveX.value
  if (collapsed.value) {
    return dock.value === 'left' ? PEEK_SIZE - FAB_SIZE : viewportWidth.value - PEEK_SIZE
  }
  return dock.value === 'left' ? EDGE_GAP : viewportWidth.value - FAB_SIZE - EDGE_GAP
})

watch(chatOpen, (open) => {
  if (open) {
    clearCollapseTimer()
    return
  }
  scheduleCollapse()
})

onMounted(() => {
  viewportWidth.value = window.innerWidth
  restorePosition()
  liveX.value = x.value
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('resize', onResize)
  scheduleCollapse()
})

onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('resize', onResize)
  clearCollapseTimer()
})

function restorePosition(): void {
  y.value = Math.max(120, window.innerHeight - 180)
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const saved = JSON.parse(raw) as { y?: number; dock?: 'left' | 'right'; collapsed?: boolean }
    if (saved.dock === 'left' || saved.dock === 'right') dock.value = saved.dock
    if (typeof saved.y === 'number') y.value = clampY(saved.y)
    collapsed.value = Boolean(saved.collapsed)
  } catch {
    // 忽略损坏的本地缓存
  }
}

function persistPosition(): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ y: y.value, dock: dock.value, collapsed: collapsed.value }),
  )
}

function clampY(value: number): number {
  return Math.min(Math.max(64, value), window.innerHeight - FAB_SIZE - 24)
}

function onResize(): void {
  viewportWidth.value = window.innerWidth
  y.value = clampY(y.value)
  liveX.value = x.value
}

function clearCollapseTimer(): void {
  if (collapseTimer != null) {
    window.clearTimeout(collapseTimer)
    collapseTimer = undefined
  }
}

function scheduleCollapse(): void {
  clearCollapseTimer()
  if (collapsed.value || chatOpen.value) return
  collapseTimer = window.setTimeout(() => {
    collapsed.value = true
    persistPosition()
  }, COLLAPSE_DELAY_MS)
}

function expand(): void {
  collapsed.value = false
  persistPosition()
  scheduleCollapse()
}

function onPointerDownCapture(event: PointerEvent): void {
  wasCollapsedOnDown = collapsed.value
  dragging.value = true
  moved = false
  startX = event.clientX
  startY = event.clientY
  originX = collapsed.value
    ? dock.value === 'left'
      ? EDGE_GAP
      : viewportWidth.value - FAB_SIZE - EDGE_GAP
    : x.value
  originY = y.value
  liveX.value = originX
  collapsed.value = false
  clearCollapseTimer()
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const dx = event.clientX - startX
  const dy = event.clientY - startY
  if (Math.abs(dx) + Math.abs(dy) > 4) moved = true
  liveX.value = Math.min(
    Math.max(EDGE_GAP, originX + dx),
    viewportWidth.value - FAB_SIZE - EDGE_GAP,
  )
  y.value = clampY(originY + dy)
}

function onPointerUp(): void {
  if (!dragging.value) return
  dragging.value = false
  dock.value = liveX.value + FAB_SIZE / 2 < viewportWidth.value / 2 ? 'left' : 'right'
  persistPosition()

  if (!moved) {
    if (wasCollapsedOnDown) {
      expand()
      return
    }
    aiStore.openChat()
    return
  }
  scheduleCollapse()
}
</script>

<template>
  <button
    v-if="fabVisible"
    class="ai-fab"
    :class="{ collapsed, left: dock === 'left', right: dock === 'right', dragging, hidden: chatOpen }"
    type="button"
    :aria-label="collapsed ? '展开 AI 助手' : '打开 AI 助手'"
    :aria-hidden="chatOpen"
    :style="{ left: `${x}px`, top: `${y}px` }"
    @pointerdown="onPointerDownCapture"
  >
    <strong>AI</strong>
  </button>
</template>

<style scoped>
.ai-fab {
  position: fixed;
  z-index: 70;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border: 0;
  border-radius: 18px;
  background: linear-gradient(160deg, #4b6cff, var(--primary));
  color: white;
  box-shadow: 0 12px 28px rgba(56, 85, 224, 0.35);
  cursor: grab;
  touch-action: none;
  user-select: none;
  transition:
    left 0.22s ease,
    border-radius 0.22s ease,
    opacity 0.22s ease;
}

.ai-fab.dragging {
  transition: none;
}

.ai-fab.hidden {
  opacity: 0;
  pointer-events: none;
}

.ai-fab.collapsed {
  opacity: 0.92;
  box-shadow: 0 8px 18px rgba(56, 85, 224, 0.28);
}

.ai-fab.collapsed.right {
  border-radius: 18px 0 0 18px;
}

.ai-fab.collapsed.left {
  border-radius: 0 18px 18px 0;
}

.ai-fab strong {
  font-size: 0.78rem;
  letter-spacing: 0.08em;
}

.ai-fab.collapsed strong {
  font-size: 0.62rem;
}

.ai-fab:active {
  cursor: grabbing;
  transform: scale(0.98);
}
</style>
