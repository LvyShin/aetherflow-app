import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import Papa from 'papaparse'
import { isNativePlatform } from '../../../shared/platform/native_runtime'
import { downloadTextFile } from '../../backup/services/download_helper'
import type { FuelUnit } from '../models/vehicle'
import {
  importHeaders,
  importLabels,
  maxImportRows,
  type VehicleImportKind,
  type VehicleImportLine,
} from './vehicle_import'

export const maxImportMiB = 2
export type VehicleTemplateFormat = 'csv' | 'xlsx'

export async function downloadVehicleTemplate(
  kind: VehicleImportKind,
  unit: FuelUnit,
  format: VehicleTemplateFormat,
): Promise<void> {
  const headers = importHeaders(kind, unit)
  const name = `${importLabels[kind]}记录导入模板${kind === 'fuel' ? `-${unit}` : ''}.${format}`
  // 模板只写表头，防止示例记录被误导入真实账本。
  if (format === 'csv') {
    await downloadTextFile(name, `\uFEFF${Papa.unparse([headers])}\r\n`, 'text/csv;charset=utf-8')
    return
  }
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([headers])
  sheet['!cols'] = headers.map(() => ({ wch: 22 }))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, importLabels[kind])
  if (isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      directory: Directory.Cache,
      data: XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' }),
    })
    await Share.share({ title: name, url: uri, dialogTitle: '分享或保存模板' })
    return
  }
  XLSX.writeFile(workbook, name, { bookType: 'xlsx' })
}

export async function readVehicleFile(file: File): Promise<VehicleImportLine[]> {
  if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error('请选择 .csv 或 .xlsx 文件')
  if (!file.size) throw new Error('文件为空')
  if (file.size > maxImportMiB * 1024 * 1024) throw new Error(`文件不能超过 ${maxImportMiB} MB`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  return /\.csv$/i.test(file.name) ? readCsv(bytes) : readWorkbook(bytes)
}

function readCsv(bytes: Uint8Array): VehicleImportLine[] {
  let csv: string
  try {
    csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')
  } catch {
    throw new Error('CSV 编码无效，请另存为 UTF-8 CSV')
  }
  const lines: VehicleImportLine[] = []
  let line = 1
  let cursor = 0
  Papa.parse<string[]>(csv, {
    delimiter: ',',
    newline: '\n',
    step(result) {
      if (result.errors.length) throw new Error(`第 ${line} 行 CSV 引号格式错误`)
      if (result.data.some((value) => value.trim())) lines.push({ line, cells: result.data })
      if (lines.length > maxImportRows + 1) throw new Error(`一次最多导入 ${maxImportRows} 条记录`)
      // 记录可能包含带引号的换行，按物理行号而非解析后的数组下标报错。
      while (cursor < result.meta.cursor) {
        if (csv[cursor++] === '\n') line++
      }
    },
  })
  return lines
}

async function readWorkbook(bytes: Uint8Array): Promise<VehicleImportLine[]> {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('不是有效的 XLSX 工作簿')
  const XLSX = await import('xlsx')
  let workbook: import('xlsx').WorkBook
  try {
    workbook = XLSX.read(bytes, { type: 'array', sheets: 0, sheetRows: maxImportRows + 2 })
  } catch {
    throw new Error('无法读取 XLSX，请检查文件是否损坏或加密')
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet?.['!ref']) throw new Error('首个工作表为空')
  const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref'])
  if (range.e.r > maxImportRows) throw new Error(`工作表含表头最多 ${maxImportRows + 1} 行`)
  if (range.e.c >= importHeaders('fuel', 'L').length) throw new Error('工作表列数超出模板范围')
  const date1904 = workbook.Workbook?.WBProps?.date1904
  const lines: VehicleImportLine[] = []
  for (let r = 0; r <= range.e.r; r++) {
    const cells: unknown[] = []
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })]
      if (cell?.f || cell?.t === 'e') throw new Error(`第 ${r + 1} 行含公式或错误值，请粘贴为纯值`)
      let value = cell?.v
      if (c === 0 && typeof value === 'number') {
        // Excel 日期序列表示本地墙上时间，直接按日历分量读取，避免 UTC 跨日。
        const date = XLSX.SSF.parse_date_code(Math.round(value * 86400) / 86400, { date1904 })
        if (date) {
          const pad = (n: number) => String(n).padStart(2, '0')
          value = `${date.y}-${date.m}-${date.d} ${date.H}:${pad(date.M)}:${pad(date.S)}`
        }
      }
      cells.push(value)
    }
    lines.push({ line: r + 1, cells })
  }
  return lines
}
