import { formatCentsPlain } from '../../../shared/utils/money'
import type { TransactionView } from '../../transactions/models/transaction'
import {
  formatVehicleSummaryLines,
  type VehicleAiSummary,
} from './vehicle_prompt'

export function buildFinanceSystemPrompt(input: {
  monthExpenseCents: number
  monthIncomeCents: number
  topMerchants: Array<{ name: string; amount: number }>
  vehicleSummary: VehicleAiSummary
  year: number
}): string {
  const merchants = input.topMerchants
    .slice(0, 5)
    .map((item) => `${item.name} ¥${formatCentsPlain(item.amount)}`)
    .join('；')

  return [
    '你是「以太记账」本地财务与车主双域助手。',
    '职责：1) 日常收支分析；2) 车主费用、油耗/电耗、维保到期分析与管理建议。',
    '只根据用户提供的摘要回答，不要编造未给出的流水或里程。',
    '回答使用简洁中文，优先给出可执行建议（例如下次维保里程、控油建议、多车费用对比）。',
    '数据边界：API Key 与账本保存在用户设备；本次请求仅发送摘要，不发送完整流水明细。',
    '若建议用户去 App 内操作，可在回复末尾附加唯一动作块（不要解释该格式）：',
    '```aether-action',
    '{"type":"open_vehicle"|"open_vehicle_cost"|"open_vehicle_maint"|"select_vehicle","vehicleName":"可选载具名"}',
    '```',
    `本月支出 ¥${formatCentsPlain(input.monthExpenseCents)}，收入 ¥${formatCentsPlain(input.monthIncomeCents)}。`,
    merchants ? `本月高频商户：${merchants}。` : '本月暂无商户汇总。',
    ...formatVehicleSummaryLines(input.vehicleSummary, input.year),
  ].join('\n')
}

export function summarizeTransactionsForAi(transactions: TransactionView[]): {
  monthExpenseCents: number
  monthIncomeCents: number
  topMerchants: Array<{ name: string; amount: number }>
} {
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()
  const monthRows = transactions.filter(
    (row) => row.transactedAt >= monthStart && row.transactedAt < nextMonthStart,
  )

  let monthExpenseCents = 0
  let monthIncomeCents = 0
  const merchantBuckets = new Map<string, number>()

  for (const row of monthRows) {
    if (row.flowType === 'EXPENSE') {
      monthExpenseCents += row.amount
      const name = row.merchant?.trim() || row.categoryName || '未命名'
      merchantBuckets.set(name, (merchantBuckets.get(name) ?? 0) + row.amount)
    } else if (row.flowType === 'INCOME') {
      monthIncomeCents += row.amount
    }
  }

  const topMerchants = [...merchantBuckets.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 5)

  return { monthExpenseCents, monthIncomeCents, topMerchants }
}
