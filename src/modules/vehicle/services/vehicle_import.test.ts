import { afterEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { importHeaders, maxImportRows, previewVehicleImport } from './vehicle_import'
import { downloadVehicleTemplate, maxImportMiB, readVehicleFile } from './vehicle_import_file'

const native = vi.hoisted(() => ({
  enabled: false,
  writeFile: vi.fn(),
  share: vi.fn(),
}))

vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof XLSX>()
  return { ...actual, SSF: actual.SSF, writeFile: vi.fn() }
})
vi.mock('../../../shared/platform/native_runtime', () => ({ isNativePlatform: () => native.enabled }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' }, Filesystem: { writeFile: native.writeFile },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: native.share } }))

const vehicle = { id: '车一', fuelUnit: 'L' } as const
const header = importHeaders('fuel', 'L')
const maintenanceHeader = importHeaders('maintenance', 'L')
const fuel = ['2024-02-29 08:30', '1000', '30', '7.29', '218.70', '95#', '是']

function spreadsheet(rows: unknown[][]): File {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), '首表')
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['其他']]), '次表')
  return new File([XLSX.write(book, { type: 'array', bookType: 'xlsx' })], '记录.XLSX')
}

afterEach(() => {
  native.enabled = false
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('车主导入模板', () => {
  it('网页下载带 UTF-8 BOM 的 CSV，表头随补能单位切换且不写示例数据', async () => {
    const anchor = { click: vi.fn(), remove: vi.fn(), download: '' }
    vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } })
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:template')
    await downloadVehicleTemplate('fuel', 'kWh', 'csv')
    expect(anchor.click).toHaveBeenCalledOnce()
    expect(anchor.download).toMatch(/补能.*kWh\.csv$/)
    const blob = createUrl.mock.calls[0][0] as Blob
    expect([...new Uint8Array(await blob.slice(0, 3).arrayBuffer())]).toEqual([239, 187, 191])
    expect(await blob.text()).toBe(`${importHeaders('fuel', 'kWh').join(',')}\r\n`)
  })

  it('网页下载 XLSX 首表只包含维保表头', async () => {
    await downloadVehicleTemplate('maintenance', 'L', 'xlsx')
    const [book, name] = vi.mocked(XLSX.writeFile).mock.calls[0]
    expect(name).toMatch(/维保.*\.xlsx$/)
    expect(XLSX.utils.sheet_to_json(book.Sheets['维保'], { header: 1 })).toEqual([maintenanceHeader])
  })

  it('原生端分别按文本和二进制缓存模板，再调起分享', async () => {
    native.enabled = true
    native.writeFile.mockResolvedValue({ uri: 'file:///template' })
    await downloadVehicleTemplate('maintenance', 'L', 'csv')
    await downloadVehicleTemplate('fuel', 'L', 'xlsx')
    expect(native.writeFile.mock.calls[0][0]).toMatchObject({
      data: `\uFEFF${maintenanceHeader.join(',')}\r\n`, directory: 'CACHE', encoding: 'utf8',
    })
    const options = native.writeFile.mock.calls[1][0]
    expect(options.encoding).toBeUndefined()
    const book = XLSX.read(options.data, { type: 'base64' })
    expect(XLSX.utils.sheet_to_json(book.Sheets['补能'], { header: 1 })).toEqual([header])
    expect(native.share).toHaveBeenCalledTimes(2)
    expect(native.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'file:///template' }))
  })
})

describe('车主文件校验与预览', () => {
  it('CSV 支持 BOM、空行、引号、逗号及跨行字段，并准确报告物理行号', async () => {
    const content = [
      `\uFEFF${maintenanceHeader.join(',')}`, '', '2024/2/29,1000," 门店,甲 ","机油\n机滤",0,',
      '2023-02-29,1000,门店,项目,0,', '2024-01-15,1100,门店,项目,19.99,1300',
    ].join('\r\n')
    const lines = await readVehicleFile(new File([content], '保养.CSV'))
    const preview = previewVehicleImport(vehicle, 'maintenance', lines, [])
    expect(preview.rows).toMatchObject([
      { line: 3, draft: { serviceDate: '2024-02-29', serviceShop: '门店,甲', itemsSummary: '机油\n机滤', cost: 0, nextServiceMileage: null } },
      { line: 6, draft: { cost: 1999, nextServiceMileage: 1300 } },
    ])
    expect(preview.errors).toEqual([{ line: 5, message: expect.stringContaining('进站日期') }])
  })

  it('XLSX 日期序列保留本地时分，金额精确到分，首表以外的内容不参与导入', async () => {
    const file = spreadsheet([header, [], [45292 + 8.5 / 24, 1000, 30, 7.29, 218.7, '95#', false]])
    const preview = previewVehicleImport(vehicle, 'fuel', await readVehicleFile(file), [])
    expect(preview.errors).toEqual([])
    expect(preview.rows).toMatchObject([{ line: 3, draft: {
      fuelDate: new Date(2024, 0, 1, 8, 30).getTime(), unitPrice: 729, totalAmount: 21870, isFull: false,
    } }])
  })

  it('忽略文件内和同车重复项，其他车辆相同内容仍可导入', () => {
    const lines = [
      { line: 1, cells: header }, { line: 2, cells: fuel },
      { line: 3, cells: ['2024/2/29 8:30:00', 1000, 30, 7.29, 218.7, ' 95# ', 1] },
    ]
    const preview = previewVehicleImport(vehicle, 'fuel', lines, [])
    expect(preview.duplicates).toEqual([3])
    const existing = [preview.rows[0].draft]
    expect(previewVehicleImport(vehicle, 'fuel', lines, existing).duplicates).toEqual([2, 3])
    expect(previewVehicleImport({ ...vehicle, id: '车二' }, 'fuel', lines, existing).rows).toHaveLength(1)
  })

  it.each([
    [0, '2024-02-29 24:01', '补能时间'], [1, '0', '表显里程'], [2, '-1', '加注量'],
    [3, '7.295', '单价'], [4, '0', '消费金额'], [4, '12.34元', '消费金额'],
    [4, '90071992547409.92', '消费金额'], [5, 'a'.repeat(21), '标号'], [6, '不确定', '是否加满'],
  ] as const)('补能字段 %i 的非法值 %s 不会被截断或舍入', (index, value, label) => {
    const cells = [...fuel]
    cells[index] = value
    const result = previewVehicleImport(vehicle, 'fuel', [{ line: 1, cells: header }, { line: 7, cells }], [])
    expect(result.rows).toHaveLength(0)
    expect(result.errors).toEqual([{ line: 7, message: expect.stringContaining(label) }])
  })

  it('校验维保必填项、花费、下次建议里程及额外列', () => {
    const data = [
      maintenanceHeader, ['2024-01-01', 100, '', '机油', 1], ['2024-01-01', 100, '门店', '', 0],
      ['2024-01-01', 100, '门店', '项目', -1], ['2024-01-01', 100, '门店', '项目', 0, 90],
      ['2024-01-01', 100, '门店', '项目', 0, '', '备注', '额外列'],
    ]
    const lines = data.map((cells, i) => ({ line: i + 1, cells }))
    const result = previewVehicleImport(vehicle, 'maintenance', lines, [])
    expect(result.errors.map((issue) => issue.line)).toEqual([2, 3, 4, 5, 6])
    expect(result.rows).toHaveLength(0)
  })

  it('拒绝空文件、超限文件、伪造扩展名、CSV 引号错误及公式', async () => {
    await expect(readVehicleFile(new File([], '空.csv'))).rejects.toThrow('文件为空')
    await expect(readVehicleFile(new File(['x'], '记录.txt'))).rejects.toThrow('请选择')
    await expect(readVehicleFile(new File(['x'], '记录.xlsx'))).rejects.toThrow('有效')
    await expect(readVehicleFile(new File(['表头\n"未闭合'], '记录.csv'))).rejects.toThrow('第 2 行')
    await expect(readVehicleFile(new File(['a\n'.repeat(maxImportRows + 2)], '记录.csv'))).rejects.toThrow('最多')
    await expect(readVehicleFile({ name: '大.csv', size: maxImportMiB * 1024 ** 2 + 1 } as File)).rejects.toThrow('超过')
    const file = spreadsheet([header, [...fuel.slice(0, 4), { t: 'n', f: '1+1', v: 2 }]])
    await expect(readVehicleFile(file)).rejects.toThrow('第 2 行')
  })

  it('拒绝空模板和单位或类型不匹配的表头', () => {
    const lines = [{ line: 1, cells: header }]
    expect(() => previewVehicleImport(vehicle, 'fuel', lines, [])).toThrow('只有表头')
    expect(() => previewVehicleImport(vehicle, 'maintenance', lines, [])).toThrow('表头不匹配')
    expect(() => previewVehicleImport({ ...vehicle, fuelUnit: 'kWh' }, 'fuel', lines, [])).toThrow('表头不匹配')
  })
})
