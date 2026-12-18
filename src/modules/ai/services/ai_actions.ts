export type AiFlowType = 'EXPENSE' | 'INCOME'

export type AiAction =
  | { type: 'open_vehicle' }
  | { type: 'open_vehicle_maint' }
  | { type: 'open_vehicle_cost' }
  | { type: 'select_vehicle'; vehicleName: string }
  | {
      type: 'create_transaction'
      amountYuan: number
      flowType: AiFlowType
      merchant: string
      remark?: string
      accountName?: string
      date?: string
    }
  | {
      type: 'create_fuel_log'
      vehicleName: string
      totalYuan: number
      unitPriceYuan?: number
      volume?: number
      odometer?: number
      fuelGrade?: string
      isFull?: boolean
      date?: string
      linkExpense?: boolean
    }
  | {
      type: 'create_maintenance_log'
      vehicleName: string
      itemsSummary: string
      serviceShop?: string
      costYuan?: number
      mileage?: number
      serviceDate?: string
      nextServiceMileage?: number
      linkExpense?: boolean
    }

const ACTION_BLOCK_RE = /```aether-action\s*([\s\S]*?)```/i

export function extractAiAction(content: string): { cleanText: string; action: AiAction | null } {
  const matched = content.match(ACTION_BLOCK_RE)
  if (!matched) return { cleanText: content.trim(), action: null }

  const cleanText = content.replace(ACTION_BLOCK_RE, '').trim()
  try {
    const parsed = JSON.parse(matched[1]!.trim()) as Record<string, unknown>
    const action = normalizeAction(parsed)
    return { cleanText, action }
  } catch {
    return { cleanText, action: null }
  }
}

export function isWriteAiAction(action: AiAction): boolean {
  return (
    action.type === 'create_transaction' ||
    action.type === 'create_fuel_log' ||
    action.type === 'create_maintenance_log'
  )
}

function normalizeAction(raw: Record<string, unknown>): AiAction | null {
  const type = String(raw.type ?? '')
  if (type === 'open_vehicle') return { type: 'open_vehicle' }
  if (type === 'open_vehicle_maint') return { type: 'open_vehicle_maint' }
  if (type === 'open_vehicle_cost') return { type: 'open_vehicle_cost' }
  if (type === 'select_vehicle' && typeof raw.vehicleName === 'string' && raw.vehicleName.trim()) {
    return { type: 'select_vehicle', vehicleName: raw.vehicleName.trim() }
  }
  if (type === 'create_transaction') return normalizeCreateTransaction(raw)
  if (type === 'create_fuel_log') return normalizeCreateFuel(raw)
  if (type === 'create_maintenance_log') return normalizeCreateMaintenance(raw)
  return null
}

function normalizeCreateTransaction(raw: Record<string, unknown>): AiAction | null {
  const amountYuan = asPositiveNumber(raw.amountYuan ?? raw.amount)
  const merchant = asNonEmptyString(raw.merchant) ?? 'AI记账'
  const flowRaw = String(raw.flowType ?? 'EXPENSE').toUpperCase()
  const flowType: AiFlowType = flowRaw === 'INCOME' ? 'INCOME' : 'EXPENSE'
  if (amountYuan == null) return null
  return {
    type: 'create_transaction',
    amountYuan,
    flowType,
    merchant,
    remark: asOptionalString(raw.remark),
    accountName: asOptionalString(raw.accountName),
    date: asOptionalString(raw.date),
  }
}

function normalizeCreateFuel(raw: Record<string, unknown>): AiAction | null {
  const vehicleName = asNonEmptyString(raw.vehicleName)
  const totalYuan = asPositiveNumber(raw.totalYuan ?? raw.amountYuan ?? raw.amount)
  if (!vehicleName || totalYuan == null) return null
  return {
    type: 'create_fuel_log',
    vehicleName,
    totalYuan,
    unitPriceYuan: asPositiveNumber(raw.unitPriceYuan ?? raw.unitPrice) ?? undefined,
    volume: asPositiveNumber(raw.volume) ?? undefined,
    odometer: asPositiveNumber(raw.odometer) ?? undefined,
    fuelGrade: asOptionalString(raw.fuelGrade),
    isFull: typeof raw.isFull === 'boolean' ? raw.isFull : undefined,
    date: asOptionalString(raw.date),
    linkExpense: raw.linkExpense !== false,
  }
}

function normalizeCreateMaintenance(raw: Record<string, unknown>): AiAction | null {
  const vehicleName = asNonEmptyString(raw.vehicleName)
  const itemsSummary = asNonEmptyString(raw.itemsSummary ?? raw.items) ?? '常规保养'
  if (!vehicleName) return null
  return {
    type: 'create_maintenance_log',
    vehicleName,
    itemsSummary,
    serviceShop: asOptionalString(raw.serviceShop ?? raw.shop),
    costYuan: asPositiveNumber(raw.costYuan ?? raw.cost) ?? undefined,
    mileage: asPositiveNumber(raw.mileage) ?? undefined,
    serviceDate: asOptionalString(raw.serviceDate ?? raw.date),
    nextServiceMileage: asPositiveNumber(raw.nextServiceMileage) ?? undefined,
    linkExpense: raw.linkExpense !== false && asPositiveNumber(raw.costYuan ?? raw.cost) != null,
  }
}

export function describeAiAction(action: AiAction): string {
  switch (action.type) {
    case 'open_vehicle':
      return '打开车主模式'
    case 'open_vehicle_maint':
      return '打开维保记录'
    case 'open_vehicle_cost':
      return '打开费用统计'
    case 'select_vehicle':
      return `切换到载具「${action.vehicleName}」`
    case 'create_transaction':
      return `${action.flowType === 'INCOME' ? '记收入' : '记支出'} ¥${formatYuan(action.amountYuan)} · ${action.merchant}`
    case 'create_fuel_log':
      return `记加油 ¥${formatYuan(action.totalYuan)} · ${action.vehicleName}`
    case 'create_maintenance_log': {
      const cost =
        action.costYuan != null ? ` ¥${formatYuan(action.costYuan)}` : ''
      return `记保养${cost} · ${action.vehicleName} · ${action.itemsSummary}`
    }
  }
}

function asPositiveNumber(value: unknown): number | null {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  if (!Number.isFinite(num) || num <= 0) return null
  return num
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text : null
}

function asOptionalString(value: unknown): string | undefined {
  return asNonEmptyString(value) ?? undefined
}

function formatYuan(value: number): string {
  return value.toFixed(2).replace(/\.00$/, '')
}
