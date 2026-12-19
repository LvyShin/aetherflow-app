import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { router } from '../../../router'
import { useSettingsStore } from '../../settings/stores/use_settings_store'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import { useVehicleStore } from '../../vehicle/stores/use_vehicle_store'
import type { AiAction } from '../services/ai_actions'
import { describeAiAction, extractAiAction, isWriteAiAction } from '../services/ai_actions'
import {
  buildFuelPayloadFromAction,
  buildMaintenancePayloadFromAction,
  buildTransactionDraftFromAction,
  matchVehicleByName,
} from '../services/ai_write_executor'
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

export const WRITE_QUICK_PROMPTS = [
  '记一笔支出 32 元 星巴克咖啡',
  '帮我记加油：昂科威 加了 320 元 95号 单价 8 元',
  '记保养：昂科威 更换机油机滤 花费 680 元',
] as const

export const useAiStore = defineStore('ai', () => {
  const settingsStore = useSettingsStore()
  const transactionStore = useTransactionStore()
  const vehicleStore = useVehicleStore()
  const chatOpen = ref(false)
  const probing = ref(false)
  const chatting = ref(false)
  const applying = ref(false)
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
          '你好，我是以太记账助手。可以分析收支与车主数据，也能根据口述生成记账、加油、保养草稿（确认后才写入）。',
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
        accountNames: transactionStore.accounts.map((item) => item.name),
        vehicleNames: vehicleStore.vehicles.map((item) => item.name),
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
    if (!action || applying.value) return
    applying.value = true
    pendingAction.value = null
    pendingActionLabel.value = ''
    try {
      if (isWriteAiAction(action)) {
        const resultText = await executeWriteAction(action)
        messages.value.push({
          id: crypto.randomUUID(),
          role: 'assistant',
          content: resultText,
          createdAt: Date.now(),
        })
        return
      }

      chatOpen.value = false
      await vehicleStore.initialize()
      if (action.type === 'select_vehicle') {
        const matched = matchVehicleByName(vehicleStore.vehicles, action.vehicleName)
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
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '执行失败'
      error.value = message
      messages.value.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `执行失败：${message}`,
        createdAt: Date.now(),
      })
    } finally {
      applying.value = false
    }
  }

  async function executeWriteAction(action: AiAction): Promise<string> {
    await transactionStore.initialize()
    await vehicleStore.initialize()

    if (action.type === 'create_transaction') {
      const draft = buildTransactionDraftFromAction(action, transactionStore.accounts)
      await transactionStore.createTransaction(draft)
      return `已记账：${action.flowType === 'INCOME' ? '收入' : '支出'} ¥${action.amountYuan.toFixed(2)} · ${action.merchant}`
    }

    if (action.type === 'create_fuel_log') {
      const vehicle = matchVehicleByName(vehicleStore.vehicles, action.vehicleName)
      if (!vehicle) throw new Error(`未找到载具「${action.vehicleName}」，请先在车主页添加`)
      await vehicleStore.selectVehicle(vehicle.id)
      const payload = buildFuelPayloadFromAction(action, vehicle)
      let transactionId: string | null = null
      if (payload.expenseDraft) {
        transactionId = await transactionStore.createTransaction(payload.expenseDraft)
      }
      await vehicleStore.createFuelLog({
        fuelDate: payload.fuelDate,
        odometer: payload.odometer,
        volume: payload.volume,
        unitPrice: payload.unitPrice,
        totalAmount: payload.totalAmount,
        fuelGrade: payload.fuelGrade,
        isFull: payload.isFull,
        transactionId,
      })
      return `已记录加油：${vehicle.name} ¥${action.totalYuan.toFixed(2)} · ${payload.volume} ${vehicle.fuelUnit}（${payload.fuelGrade}）${payload.expenseDraft ? '，并已联动支出流水' : ''}`
    }

    if (action.type === 'create_maintenance_log') {
      const vehicle = matchVehicleByName(vehicleStore.vehicles, action.vehicleName)
      if (!vehicle) throw new Error(`未找到载具「${action.vehicleName}」，请先在车主页添加`)
      await vehicleStore.selectVehicle(vehicle.id)
      const payload = buildMaintenancePayloadFromAction(action, vehicle)
      const transactionId = payload.expenseDraft
        ? await transactionStore.createTransaction(payload.expenseDraft)
        : null
      await vehicleStore.createMaintenanceLog({
        transactionId,
        serviceDate: payload.serviceDate,
        mileage: payload.mileage,
        serviceShop: payload.serviceShop,
        itemsSummary: payload.itemsSummary,
        cost: payload.cost,
        nextServiceMileage: payload.nextServiceMileage,
      })
      const costText =
        action.costYuan != null ? ` ¥${action.costYuan.toFixed(2)}` : ''
      return `已记录保养：${vehicle.name}${costText} · ${payload.itemsSummary}${payload.expenseDraft ? '，并已联动支出流水' : ''}`
    }

    throw new Error('不支持的写入动作')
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
    applying,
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
