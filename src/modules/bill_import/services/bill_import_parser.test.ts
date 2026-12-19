import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { BillImportParser } from './bill_import_parser'

describe('BillImportParser', () => {
  it('parses a complete WeChat CSV file', async () => {
    const csv = [
      '微信支付账单明细',
      '导出时间,2026-10-20 10:00:00',
      '',
      '交易时间,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号',
      '2026-10-20 09:00:00,巷口早餐店,豆浆油条,支出,8.00,零钱,支付成功,wx-file-001',
      '2026-10-20 10:00:00,测试公司,十月工资,收入,"4,000.00",招商银行卡,已到账,wx-file-002',
      '2026-10-19 12:00:00,退款商户,交易退款,收入,18.80,零钱,已退款,wx-file-003',
    ].join('\n')
    const parser = new BillImportParser()

    const preview = await parser.parse(fileLike('微信账单.csv', csv))

    expect(preview.channel).toBe('WECHAT')
    expect(preview.rows).toHaveLength(2)
    expect(preview.totalExpense).toBe(800)
    expect(preview.totalIncome).toBe(400000)
    expect(preview.issues).toHaveLength(0)
  })

  it('支付宝 CSV 混用换行符时跳过声明，保留长订单号并过滤关闭和不计收支的记录', async () => {
    const preamble = [
      '支付宝交易明细',
      '导出交易类型：[全部]',
      '共6笔记录',
      '支出：3笔 15.50元',
      '特别提示：',
      '明细金额直接累加后，可能和统计金额不一致。',
      '----------------电子客户回单----------------',
    ].join('\r\n')
    const details = [
      '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注,',
      '2026-10-01 09:00:00,餐饮美食,示例小店,*,套餐,支出,18.50,招商银行储蓄卡,交易成功,202610010000000000000001\t,A01\t,,',
      '2026-10-01 10:00:00,工资薪资,示例公司,*,"津贴,十月",收入,123.45,余额,交易成功,202610010000000000000002\t,A02\t,,',
      '2026-10-01 11:00:00,购物,示例商户,*,商品,支出,20.00,余额,交易关闭,003\t,A03\t,,',
      '2026-10-01 12:00:00,转账,示例账户,*,转存,不计收支,100.00,余额,交易成功,004\t,A04\t,,',
      '2026-10-01 13:00:00,其他,示例商户,*,零元订单,支出,0.00,余额,交易成功,005\t,A05\t,,',
      '2026-10-01 14:00:00,退款,示例小店,*,退款,不计收支,3.00,余额,退款成功,006\t,A01\t,,',
    ].join('\n')
    const csv = `${preamble}\r\n${details}\n`
    const parser = new BillImportParser()
    const preview = await parser.parse(fileLike('支付宝交易明细.csv', csv))

    expect(preview).toMatchObject({
      channel: 'ALIPAY', totalExpense: 1850, statementExpense: 1550, totalIncome: 12345, skippedRows: 4, issues: [],
    })
    expect(preview.rows).toHaveLength(2)
    expect(preview.rows[0]).toMatchObject({
      sourceRow: 9, accountId: 'account:bank', categoryName: '餐饮', merchant: '示例小店',
      rawTransactionId: '202610010000000000000001',
    })
    expect(preview.rows[1]).toMatchObject({ accountId: 'account:alipay', categoryName: '薪资' })
    const windows = await parser.parse(fileLike('支付宝交易明细.csv', csv.replace(/\r?\n/g, '\r\n')))
    expect(windows.rows).toEqual(preview.rows)
  })

  it('无汇总时不从商品说明提取汇总，金额留空仍报告异常', async () => {
    const csv = [
      '交易时间,交易对方,商品说明,收/支,金额,交易状态,交易订单号',
      '2026-10-01 12:00:00,示例商家,支出：2笔 100.00元,支出,2.50,交易成功,A01',
      '2026-10-01 13:00:00,示例商家,商品,支出,,交易成功,A02',
    ].join('\n')
    const preview = await new BillImportParser().parse(fileLike('支付宝.csv', csv))
    expect(preview.statementExpense).toBeUndefined()
    expect(preview.totalExpense).toBe(250)
    expect(preview.issues).toEqual([{ row: 3, message: '金额为空或格式无效' }])
  })

  it('parses a complete Alipay XLSX workbook', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['支付宝交易明细'],
      ['交易时间', '交易对方', '商品说明', '收/支', '金额', '交易状态', '交易订单号'],
      ['2026-10-01 12:00:00', '淘宝购物', '日用百货', '支出', '14.52', '支付成功', 'ali-file-001'],
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, '账单')
    const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })

    const preview = await new BillImportParser().parse(fileLike('支付宝账单.xlsx', bytes))

    expect(preview.channel).toBe('ALIPAY')
    expect(preview.rows[0]).toMatchObject({
      merchant: '淘宝购物',
      amount: 1452,
      categoryName: '购物',
      accountId: 'account:alipay',
    })
  })
})

function fileLike(name: string, content: Uint8Array | ArrayBuffer | string): File {
  const bytes =
    typeof content === 'string'
      ? new TextEncoder().encode(content)
      : content instanceof Uint8Array
        ? content
        : new Uint8Array(content)
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  } as File
}
