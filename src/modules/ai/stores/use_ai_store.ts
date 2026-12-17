import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import type { AiChatMessage, AiProbeResult } from '../models/ai'
import { buildFinanceSystemPrompt, summarizeTransactionsForAi } from '../services/finance_prompt'
import { chatWithAi, probeAiConnection } from '../services/openai_compatible_client'

export const useAiStore = defineStore('ai', () => {
  const settingsStore = useSettingsStore()
  const transactionStore = useTransactionStore()
  const chatOpen = ref(false)
  const probing = ref(false)
  const chatting = ref(false)
  const lastProbe = ref<AiProbeResult | null>(null)
  const messages = ref<AiChatMessage[]>([])
  const error = ref('')

  const fabVisible = computed(() => settingsStore.features.aiFabEnabled)

  function openChat(): void {
    chatOpen.value = true
    if (messages.value.length === 0) {
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content:
          '你好，我是以太记账助手。可以问我本月支出结构、异常消费建议，或让我帮你复盘记账习惯。',
        createdAt: Date.now(),
      })
    }
  }

  function closeChat(): void {
    chatOpen.value = false
  }

  async function testConnection(): Promise<AiProbeResult> {
    probing.value = true
    error.value = ''
    try {
      const result = await probeAiConnection(settingsStore.ai)
      lastProbe.value = result
      return result
    } catch (reason) {
      const failed: AiProbeResult = {
        ok: false,
        latencyMs: 0,
        message: reason instanceof Error ? reason.message : '连通测试失败',
      }
      lastProbe.value = failed
      return failed
    } finally {
      probing.value = false
    }
  }

  async function sendMessage(content: string): Promise<void> {
    const text = content.trim()
    if (!text || chatting.value) return
    chatting.value = true
    error.value = ''
    messages.value.push({
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      createdAt: Date.now(),
    })
    try {
      await settingsStore.initialize()
      await transactionStore.initialize()
      const summary = summarizeTransactionsForAi(transactionStore.transactions)
      const systemPrompt = buildFinanceSystemPrompt(summary)
      const history = messages.value
        .filter((item) => item.role !== 'system')
        .slice(-8)
        .map((item) => ({
          role: item.role as 'user' | 'assistant',
          content: item.content,
        }))
      const result = await chatWithAi(settingsStore.ai, [
        { role: 'system', content: systemPrompt },
        ...history,
      ])
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: result.content,
        createdAt: Date.now(),
      })
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : '对话失败'
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `请求失败：${error.value}`,
        createdAt: Date.now(),
      })
    } finally {
      chatting.value = false
    }
  }

  function clearMessages(): void {
    messages.value = []
    error.value = ''
  }

  return {
    chatOpen,
    probing,
    chatting,
    lastProbe,
    messages,
    error,
    fabVisible,
    openChat,
    closeChat,
    testConnection,
    sendMessage,
    clearMessages,
  }
})
