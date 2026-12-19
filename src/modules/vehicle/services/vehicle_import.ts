import type { FuelLogDraft, FuelUnit, MaintenanceLogDraft, VehicleEntity } from '../models/vehicle'

export type VehicleImportKind = 'fuel' | 'maintenance'
export type VehicleImportDraft = FuelLogDraft | MaintenanceLogDraft

export interface VehicleImportLine {
  line: number
  cells: unknown[]
}

export interface VehicleImportResult {
  imported: number
  skipped: number
  latestYear: number | null
}

export interface VehicleImportPreview {
  vehicleId: string
  fuelUnit: FuelUnit
  kind: VehicleImportKind
  rows: Array<{ line: number; draft: VehicleImportDraft }>
  duplicates: number[]
  errors: Array<{ line: number; message: string }>
}

export const importLabels = { fuel: '补能', maintenance: '维保' }
export const maxImportRows = 5000

export function importHeaders(kind: VehicleImportKind, unit: FuelUnit): string[] {
  return kind === 'fuel'
    ? ['补能时间', '表显里程(km)', `加注量(${unit})`, `单价(元/${unit})`, '消费金额(元)', '标号/模式', '是否加满', '备注']
    : ['进站日期', '表显里程(km)', '服务门店', '维保项目', '花费(元)', '下次建议里程(km)', '备注']
}

/** 不包含主键、流水关联及版本；手工录入与导入的同一条记录也应去重。 */
export function vehicleLogKey(log: VehicleImportDraft): string {
  return JSON.stringify('fuelDate' in log
    ? [log.vehicleId, log.fuelDate, log.odometer, log.volume, log.unitPrice, log.totalAmount,
        log.fuelGrade.trim(), log.isFull]
    : [log.vehicleId, log.serviceDate, log.mileage, log.serviceShop.trim(), log.itemsSummary.trim(),
        log.cost, log.nextServiceMileage ?? null])
}

function text(value: unknown): string {
  return String(value ?? '').trim()
}

function readText(value: unknown, label: string, maxLength: number, optional = false): string {
  const result = text(value)
  if (!result && !optional) throw new Error(`${label}不能为空`)
  if (result.length > maxLength) throw new Error(`${label}不能超过 ${maxLength} 个字符`)
  return result
}

function mileage(value: unknown, label = '表显里程'): number {
  const raw = text(value)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) <= 0) {
    throw new Error(`${label}须为正整数`)
  }
  return Number(raw)
}

/** 按十进制字符串拆分，避免浮点乘法丢分，也不自动舍入超出精度的输入。 */
function hundredths(value: unknown, label: string, allowZero = false): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text(value))
  const amount = match ? Number(match[1] + (match[2] ?? '').padEnd(2, '0')) : NaN
  if (!Number.isSafeInteger(amount) || amount < (allowZero ? 0 : 1)) {
    throw new Error(`${label}须为${allowZero ? '非负数' : '正数'}，最多两位小数且不能超出范围`)
  }
  return amount
}

function readFull(value: unknown): boolean {
  const raw = text(value).toLowerCase()
  if (['是', '1', 'true'].includes(raw)) return true
  if (['否', '0', 'false'].includes(raw)) return false
  throw new Error('是否加满请填写“是”或“否”')
}

function readDate(value: unknown, withTime: boolean): Date {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text(value))
  if (match) {
    const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0))
    // 按本地日历解析，并回读分量，拒绝 2 月 30 日等自动进位的输入。
    const date = new Date(year, month - 1, day, hour, minute, second)
    if (year >= 1000 && date.getFullYear() === year && date.getMonth() === month - 1 &&
      date.getDate() === day && date.getHours() === hour &&
      date.getMinutes() === minute && date.getSeconds() === second &&
      (withTime || (!hour && !minute && !second))) return date
  }
  throw new Error(withTime ? '补能时间无效，请按 2025-01-15 08:30 填写' : '进站日期无效，请按 2025-01-15 填写')
}

export function localDateText(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parseDraft(kind: VehicleImportKind, vehicleId: string, cells: unknown[]): VehicleImportDraft {
  if (kind === 'fuel') {
    return {
      vehicleId,
      fuelDate: readDate(cells[0], true).getTime(),
      odometer: mileage(cells[1]),
      volume: hundredths(cells[2], '加注量') / 100,
      unitPrice: hundredths(cells[3], '单价'),
      totalAmount: hundredths(cells[4], '消费金额'),
      fuelGrade: readText(cells[5], '标号/模式', 20, true),
      isFull: readFull(cells[6]),
      remark: readText(cells[7], '备注', 200, true),
    }
  }
  const current = mileage(cells[1])
  const next = text(cells[5]) ? mileage(cells[5], '下次建议里程') : null
  if (next !== null && next <= current) throw new Error('下次建议里程须大于表显里程')
  return {
    vehicleId,
    serviceDate: localDateText(readDate(cells[0], false)),
    mileage: current,
    serviceShop: readText(cells[2], '服务门店', 80),
    itemsSummary: readText(cells[3], '维保项目', 120),
    cost: hundredths(cells[4], '花费', true),
    nextServiceMileage: next,
    remark: readText(cells[6], '备注', 200, true),
  }
}

export function previewVehicleImport(
  vehicle: Pick<VehicleEntity, 'id' | 'fuelUnit'>,
  kind: VehicleImportKind,
  lines: VehicleImportLine[],
  existing: VehicleImportDraft[],
): VehicleImportPreview {
  const headers = importHeaders(kind, vehicle.fuelUnit)
  const [header, ...data] = lines.filter(({ cells }) => cells.some((value) => text(value)))
  if (!header) throw new Error('文件为空，请按模板填写记录')
  if (headers.some((name, i) => text(header.cells[i]) !== name) ||
      header.cells.slice(headers.length).some((value) => text(value))) {
    throw new Error(`第 ${header.line} 行表头不匹配，请使用当前载具的${importLabels[kind]}模板并保留列顺序`)
  }
  if (!data.length) throw new Error('只有表头，请填写记录后再导入')
  if (data.length > maxImportRows) throw new Error(`一次最多导入 ${maxImportRows} 条记录`)

  const preview: VehicleImportPreview = {
    vehicleId: vehicle.id, fuelUnit: vehicle.fuelUnit, kind, rows: [], errors: [], duplicates: [],
  }
  const seen = new Set(existing.map(vehicleLogKey))
  for (const { line, cells } of data) {
    try {
      if (cells.slice(headers.length).some((value) => text(value))) throw new Error('存在模板以外的数据列')
      const draft = parseDraft(kind, vehicle.id, cells)
      const key = vehicleLogKey(draft)
      if (seen.has(key)) preview.duplicates.push(line)
      else {
        seen.add(key)
        preview.rows.push({ line, draft })
      }
    } catch (reason) {
      preview.errors.push({ line, message: reason instanceof Error ? reason.message : '数据格式错误' })
    }
  }
  return preview
}
