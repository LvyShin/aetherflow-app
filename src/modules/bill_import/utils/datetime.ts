import * as XLSX from 'xlsx'

function normalizeTime(value: unknown): string {
  return String(value ?? '').trim()
    .replace(/[年月]/g, '-')
    .replace(/日/g, ' ')
    .replace(/\//g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseBillTimestamp(value: unknown): number | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null
  if (typeof value === 'number' && value > 10_000) {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (!parsed) return null
    return new Date(parsed.y, parsed.m - 1, parsed.d, parsed.H, parsed.M, parsed.S).getTime()
  }

  const normalized = normalizeTime(value)
  if (!normalized) return null
  const day = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized)
  if (day) {
    // 无时分秒的日期属于账本当地日，不能用 ISO 默认的 UTC 零点。
    const [, year, month, date] = day.map(Number)
    const local = new Date(year, month - 1, date)
    if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== date) return null
    return local.getTime()
  }
  const timestamp = new Date(normalized).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

/** 旧版补零的纯日期按 UTC 参与指纹计算，继续沿用该值，避免重新导入重复入账。 */
export function billFingerprintTime(raw: string, transactedAt: number): number {
  const normalized = normalizeTime(raw)
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? Date.parse(normalized) : transactedAt
}

export function toBillDateTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
