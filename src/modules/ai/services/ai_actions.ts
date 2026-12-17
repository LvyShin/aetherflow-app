export type AiAction =
  | { type: 'open_vehicle' }
  | { type: 'open_vehicle_maint' }
  | { type: 'open_vehicle_cost' }
  | { type: 'select_vehicle'; vehicleName: string }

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

function normalizeAction(raw: Record<string, unknown>): AiAction | null {
  const type = String(raw.type ?? '')
  if (type === 'open_vehicle') return { type: 'open_vehicle' }
  if (type === 'open_vehicle_maint') return { type: 'open_vehicle_maint' }
  if (type === 'open_vehicle_cost') return { type: 'open_vehicle_cost' }
  if (type === 'select_vehicle' && typeof raw.vehicleName === 'string' && raw.vehicleName.trim()) {
    return { type: 'select_vehicle', vehicleName: raw.vehicleName.trim() }
  }
  return null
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
  }
}
