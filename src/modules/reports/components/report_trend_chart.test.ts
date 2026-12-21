import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import ReportTrendChart from './ReportTrendChart.vue'

const yearly = {
  title: '借出 · 年度对比',
  segments: { completed: '已收回', outstanding: '待收回' },
  points: Array.from({ length: 13 }, (_, index) => ({
    key: String(2013 + index), label: `${2013 + index}年`, timestamp: new Date(2013 + index, 0, 1).getTime(),
    amount: 12345, completed: 2345,
  })),
}

describe('汇总直方图', () => {
  it('跨越十二年以上仍展示年份和准确的已还、待还金额', async () => {
    const html = await renderToString(h(ReportTrendChart, yearly))
    expect(html).toContain('借出 · 年度对比柱状图')
    expect(html).toContain('2025年，合计 123.45 元，已收回 23.45 元，待收回 100.00 元')
    expect(html).not.toContain('年日')
  })

  it('隐私模式同时隐藏图例、柱顶、读屏标签和纵轴金额', async () => {
    const html = await renderToString(h(ReportTrendChart, { ...yearly, privacyMode: true }))
    expect(html).toContain('已收回 **** 元，待收回 **** 元')
    expect(html).not.toMatch(/123\.45|23\.45|100\.00|>200</)
  })

  it('原有收支走势图仍可单独展示日期及金额', async () => {
    const html = await renderToString(h(ReportTrendChart, {
      points: [{ key: '2025-01-02', label: '2', amount: 201, timestamp: new Date(2025, 0, 2).getTime() }],
      accent: 'income',
    }))
    expect(html).toContain('收入走势柱状图')
    expect(html).toContain('2日，收入 2.01 元')
  })
})
