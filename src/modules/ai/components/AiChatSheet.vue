<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import { useAiStore, VEHICLE_QUICK_PROMPTS, WRITE_QUICK_PROMPTS } from '../stores/use_ai_store'

const aiStore = useAiStore()
const {
  chatOpen,
  messages,
  chatting,
  applying,
  error,
  pendingAction,
  pendingActionLabel,
} = storeToRefs(aiStore)
const draft = ref('')
const listRef = ref<HTMLElement | null>(null)

watch(
  () => [chatOpen.value, messages.value.length] as const,
  async ([open]) => {
    if (!open) return
    await nextTick()
    if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight
  },
)

async function submit(): Promise<void> {
  const text = draft.value
  if (!text.trim() || chatting.value) return
  draft.value = ''
  await aiStore.sendMessage(text)
}

async function askQuick(prompt: string): Promise<void> {
  if (chatting.value) return
  await aiStore.sendMessage(prompt)
}

function onComposerKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void submit()
  }
}
</script>

<template>
  <BaseSheet :open="chatOpen" label="AI 财务助手" @close="aiStore.closeChat()">
    <header class="sheet-header">
      <div>
        <h2>AI 财务 · 车主助手</h2>
        <small>仅发送本月账本摘要 + 车主汇总，Key 保存在本机</small>
      </div>
      <button aria-label="关闭" type="button" @click="aiStore.closeChat()">
        <AppIcon name="close" />
      </button>
    </header>

    <div class="quick-row" aria-label="记账快捷提问">
      <button
        v-for="prompt in WRITE_QUICK_PROMPTS"
        :key="prompt"
        type="button"
        :disabled="chatting"
        @click="askQuick(prompt)"
      >
        {{ prompt }}
      </button>
    </div>
    <div class="quick-row" aria-label="车主快捷提问">
      <button
        v-for="prompt in VEHICLE_QUICK_PROMPTS"
        :key="prompt"
        type="button"
        :disabled="chatting"
        @click="askQuick(prompt)"
      >
        {{ prompt }}
      </button>
    </div>

    <div ref="listRef" class="messages">
      <div
        v-for="message in messages"
        :key="message.id"
        class="bubble"
        :class="message.role"
      >
        {{ message.content }}
      </div>
      <p v-if="chatting" class="typing">正在分析账本与车主数据…</p>
      <p v-if="error && !chatting" class="error">{{ error }}</p>
    </div>

    <div v-if="pendingAction" class="action-bar">
      <span>待确认：{{ pendingActionLabel }}</span>
      <div>
        <button :disabled="applying" type="button" @click="aiStore.dismissPendingAction()">忽略</button>
        <button
          class="primary"
          type="button"
          :disabled="applying"
          @click="aiStore.applyPendingAction()"
        >
          {{ applying ? '写入中…' : '确认写入' }}
        </button>
      </div>
    </div>

    <form class="composer" @submit.prevent="submit">
      <textarea
        v-model="draft"
        :disabled="chatting"
        maxlength="800"
        placeholder="例如：记一笔 50 元午餐 / 昂科威加了 300 元油"
        rows="6"
        @keydown="onComposerKeydown"
      />
      <div class="composer-actions">
        <small>Enter 发送 · Shift+Enter 换行</small>
        <button :disabled="chatting || !draft.trim()" type="submit">发送</button>
      </div>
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

h2 {
  margin: 0;
  font-size: 1rem;
}

small,
.typing,
.error {
  color: var(--muted);
  font-size: 0.62rem;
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

.quick-row {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
  overflow-x: auto;
  scrollbar-width: none;
}

.quick-row::-webkit-scrollbar {
  display: none;
}

.quick-row button {
  flex: 0 0 auto;
  max-width: 180px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--muted-strong);
  font-size: 0.6rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quick-row button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.messages {
  display: grid;
  gap: 8px;
  max-height: 28vh;
  margin-bottom: 12px;
  overflow-y: auto;
}

.bubble {
  max-width: 88%;
  padding: 10px 12px;
  border-radius: 14px;
  font-size: 0.76rem;
  line-height: 1.55;
  white-space: pre-wrap;
}

.bubble.user {
  justify-self: end;
  background: var(--primary);
  color: white;
  border-bottom-right-radius: 4px;
}

.bubble.assistant {
  justify-self: start;
  background: var(--surface-soft);
  color: var(--text);
  border-bottom-left-radius: 4px;
}

.error {
  color: var(--danger);
}

.action-bar {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--primary) 28%, var(--line));
  border-radius: 14px;
  background: var(--primary-soft);
  font-size: 0.68rem;
}

.action-bar div {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.action-bar button {
  min-height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: var(--surface);
  color: var(--muted-strong);
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}

.action-bar button.primary {
  background: var(--primary);
  color: white;
}

.composer {
  display: grid;
  gap: 8px;
}

textarea {
  display: block;
  width: 100%;
  min-height: 168px;
  max-height: 240px;
  padding: 14px 14px;
  resize: vertical;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.92rem;
  line-height: 1.55;
  box-sizing: border-box;
}

textarea:disabled {
  opacity: 0.65;
}

.composer-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.composer-actions small {
  font-size: 0.62rem;
}

button[type='submit'] {
  min-width: 84px;
  min-height: 42px;
  border: 0;
  border-radius: 12px;
  background: var(--primary);
  color: white;
  font-weight: 800;
  cursor: pointer;
}

button[type='submit']:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
