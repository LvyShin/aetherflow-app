import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { router } from '../../../router'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { useVehicleStore } from '../../vehicle/stores/use_vehicle_store'
import type { AiAction } from '../services/ai_actions'
import { describeAiAction, extractAiAction } from '../services/ai_actions'
import type { AiChatMessage, AiProbeResult } from '../models/ai'
import { buildFinanceSystemPrompt, summarizeTransactionsForAi } from '../services/finance_prompt'
import { chatWithAi, probeAiConnection } from '../services/openai_compatible_client'
import { summarizeVehiclesForAi } from '../services/vehicle_prompt'

export const VEHICLE_QUICK_PROMPTS = [
  '帮我分析各车今年花费占比',
  '哪台车油耗/电耗更差，怎么改善？',
  '有哪些车即将或已经超过维保里程？',
  '给我一份本月车主费用复盘',
] as const

export const useAiStore = defineStore('ai', () => {
  const settingsStore = useSettingsStore()
  const transactionStore = useTransactionStore()
  const vehicleStore = useVehicleStore()
  const chatOpen = ref(false)
  const probing = ref(false)
  const chatting = ref(false)
  const lastProbe = ref<AiProbeResult | null>(null)
  const messages = ref<AiChatMessage[]>([])
  const pendingAction = ref<AiAction | null>(null)
  const pendingActionLabel = ref('')
  const error = ref('')

  const fabVisible = computed(() => settingsStore.features.aiFabEnabled)

  function openChat(): void {
    chatOpen.value = true
    if (messages.value.length === 0) {
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content:
          '你好，我是以太记账助手，可分析日常收支，也能帮你看车主费用、油耗/电耗和维保到期。直接提问，或点下方快捷问题。',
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
    pendingAction.value = null
    pendingActionLabel.value = ''
    messages.value.push({
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      createdAt: Date.now(),
    })
    try {
      await settingsStore.initialize()
      await transactionStore.initialize()
      await vehicleStore.initialize()
      // 确保 AI 拿到全车补能/维保摘要
      if (vehicleStore.vehicles.length > 0) {
        await vehicleStore.selectAllVehicles()
      }

      const year = new Date().getFullYear()
      const ledgerSummary = summarizeTransactionsForAi(transactionStore.transactions)
      const vehicleSummary = summarizeVehiclesForAi({
        vehicles: vehicleStore.vehicles,
        fuelLogs: vehicleStore.fuelLogs,
        maintenanceLogs: vehicleStore.maintenanceLogs,
        transactions: transactionStore.transactions,
        year,
      })
      const systemPrompt = buildFinanceSystemPrompt({
        ...ledgerSummary,
        vehicleSummary,
        year,
      })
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
      const { cleanText, action } = extractAiAction(result.content)
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: cleanText || result.content,
        createdAt: Date.now(),
      })
      if (action) {
        pendingAction.value = action
        pendingActionLabel.value = describeAiAction(action)
      }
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

  async function applyPendingAction(): Promise<void> {
    const action = pendingAction.value
    if (!action) return
    pendingAction.value = null
    pendingActionLabel.value = ''
    chatOpen.value = false

    await vehicleStore.initialize()
    if (action.type === 'select_vehicle') {
      const matched = vehicleStore.vehicles.find(
        (item) =>
          item.name === action.vehicleName ||
          item.name.includes(action.vehicleName) ||
          action.vehicleName.includes(item.name),
      )
      if (matched) await vehicleStore.selectVehicle(matched.id)
      vehicleStore.setSubView('COST')
      await router.push('/vehicle')
      return
    }
    if (action.type === 'open_vehicle_maint') {
      vehicleStore.setSubView('MAINT')
      await router.push('/vehicle')
      return
    }
    if (action.type === 'open_vehicle_cost') {
      vehicleStore.setSubView('COST')
      await router.push('/vehicle')
      return
    }
    await router.push('/vehicle')
  }

  function dismissPendingAction(): void {
    pendingAction.value = null
    pendingActionLabel.value = ''
  }

  function clearMessages(): void {
    messages.value = []
    error.value = ''
    dismissPendingAction()
  }

  return {
    chatOpen,
    probing,
    chatting,
    lastProbe,
    messages,
    pendingAction,
    pendingActionLabel,
    error,
    fabVisible,
    openChat,
    closeChat,
    testConnection,
    sendMessage,
    applyPendingAction,
    dismissPendingAction,
    clearMessages,
  }
})
