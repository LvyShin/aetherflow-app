/**
 * 账本金额统一以「分」为整数最小单位，避免浮点误差。
 * 仅在用户输入与界面展示时与「元」互转。
 */

export function yuanToCents(yuan: number | string): number {
  const value = typeof yuan === 'string' ? Number.parseFloat(yuan) : yuan
  if (!Number.isFinite(value)) return Number.NaN
  return Math.round(value * 100)
}

export function centsToYuan(cents: number): number {
  return cents / 100
}

export function normalizeCents(amount: number): number {
  return Math.round(amount)
}

export function formatCents(cents: number, locale = 'zh-CN'): string {
  return centsToYuan(cents).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatCentsPlain(cents: number): string {
  return centsToYuan(cents).toFixed(2)
}

export function parseYuanTextToCents(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null
    return yuanToCents(value)
  }

  const text = String(value ?? '')
    .replace(/[¥￥,\s]/g, '')
    .trim()
  if (!text || text === '/') return null

  const yuan = Number.parseFloat(text)
  if (!Number.isFinite(yuan) || yuan <= 0) return null
  return yuanToCents(yuan)
}
