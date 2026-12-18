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
  accountNames?: string[]
  vehicleNames?: string[]
}): string {
  const merchants = input.topMerchants
    .slice(0, 5)
    .map((item) => `${item.name} ¥${formatCentsPlain(item.amount)}`)
    .join('；')
  const accounts = (input.accountNames ?? []).join('、') || '微信支付、支付宝'
  const vehicles = (input.vehicleNames ?? []).join('、') || '（暂无载具）'

  return [
    '你是「以太记账」本地财务与车主双域助手。',
    '职责：1) 日常收支分析；2) 车主费用、油耗/电耗、维保到期分析；3) 根据用户口述生成记账/加油/保养草稿动作。',
    '只根据用户提供的摘要与口述回答，不要编造未给出的金额、里程或流水。',
    '回答使用简洁中文。当用户明确要求记账、记加油或记保养时：先用一句话确认解析结果，再在末尾附加唯一动作块。',
    '数据边界：API Key 与账本保存在用户设备；本次请求仅发送摘要，不发送完整流水明细。',
    '可用账户：' + accounts,
    '可用载具：' + vehicles,
    '动作块格式（不要解释该格式，金额单位为元）：',
    '```aether-action',
    '{"type":"create_transaction","amountYuan":32,"flowType":"EXPENSE|INCOME","merchant":"星巴克","accountName":"可选账户名","date":"可选YYYY-MM-DD","remark":"可选"}',
    '```',
    '或',
    '```aether-action',
    '{"type":"create_fuel_log","vehicleName":"载具名","totalYuan":320,"unitPriceYuan":8,"volume":40,"odometer":可选,"fuelGrade":"95#","isFull":true,"date":"可选","linkExpense":true}',
    '```',
    '或',
    '```aether-action',
    '{"type":"create_maintenance_log","vehicleName":"载具名","itemsSummary":"更换机油","serviceShop":"可选","costYuan":680,"mileage":可选,"serviceDate":"可选YYYY-MM-DD","nextServiceMileage":可选,"linkExpense":true}',
    '```',
    '导航动作仍可用：open_vehicle / open_vehicle_cost / open_vehicle_maint / select_vehicle。',
    '缺关键金额或载具名时不要输出动作块，改为追问。',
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
