<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useAiStore } from '../stores/use_ai_store'

const aiStore = useAiStore()
const { fabVisible } = storeToRefs(aiStore)

const x = ref(0)
const y = ref(0)
const dragging = ref(false)
let startX = 0
let startY = 0
let originX = 0
let originY = 0
let moved = false

onMounted(() => {
  x.value = Math.max(12, window.innerWidth - 72)
  y.value = Math.max(120, window.innerHeight - 180)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
})

onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
})

function onPointerDown(event: PointerEvent): void {
  dragging.value = true
  moved = false
  startX = event.clientX
  startY = event.clientY
  originX = x.value
  originY = y.value
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const dx = event.clientX - startX
  const dy = event.clientY - startY
  if (Math.abs(dx) + Math.abs(dy) > 4) moved = true
  x.value = Math.min(Math.max(8, originX + dx), window.innerWidth - 64)
  y.value = Math.min(Math.max(64, originY + dy), window.innerHeight - 64)
}

function onPointerUp(): void {
  if (!dragging.value) return
  dragging.value = false
  if (!moved) aiStore.openChat()
}
</script>

<template>
  <button
    v-if="fabVisible"
    class="ai-fab"
    type="button"
    aria-label="打开 AI 助手"
    :style="{ left: `${x}px`, top: `${y}px` }"
    @pointerdown="onPointerDown"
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
}

.ai-fab strong {
  font-size: 0.78rem;
  letter-spacing: 0.08em;
}

.ai-fab:active {
  cursor: grabbing;
  transform: scale(0.98);
}
</style>
