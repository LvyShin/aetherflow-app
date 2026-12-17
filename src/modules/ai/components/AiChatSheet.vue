<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import { useAiStore } from '../stores/use_ai_store'

const aiStore = useAiStore()
const { chatOpen, messages, chatting, error } = storeToRefs(aiStore)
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
  draft.value = ''
  await aiStore.sendMessage(text)
}
</script>

<template>
  <BaseSheet :open="chatOpen" label="AI 财务助手" @close="aiStore.closeChat()">
    <header class="sheet-header">
      <div>
        <h2>AI 财务助手</h2>
        <small>仅发送本月摘要，Key 保存在本机</small>
      </div>
      <button aria-label="关闭" type="button" @click="aiStore.closeChat()">
        <AppIcon name="close" />
      </button>
    </header>

    <div ref="listRef" class="messages">
      <div
        v-for="message in messages"
        :key="message.id"
        class="bubble"
        :class="message.role"
      >
        {{ message.content }}
      </div>
      <p v-if="chatting" class="typing">正在分析…</p>
      <p v-if="error && !chatting" class="error">{{ error }}</p>
    </div>

    <form class="composer" @submit.prevent="submit">
      <input
        v-model="draft"
        :disabled="chatting"
        maxlength="500"
        placeholder="例如：本月哪类支出偏高？"
        type="text"
      />
      <button :disabled="chatting || !draft.trim()" type="submit">发送</button>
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

.messages {
  display: grid;
  gap: 8px;
  max-height: 46vh;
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

.composer {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
}

input {
  width: 100%;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.8rem;
}

button[type='submit'] {
  min-width: 72px;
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
