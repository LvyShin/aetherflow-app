import { describe, expect, it } from 'vitest'
import { buildTrendAxis } from './trend_axis'

describe('收支趋势纵轴', () => {
  it('以分接收金额，按元展示等距刻度，峰值不截断', () => {
    expect(buildTrendAxis(18785)).toEqual({ max: 20000, ticks: ['200', '150', '100', '50', '0'] })
  })

  it('小额交易保留分，空账本仍有有效范围', () => {
    expect(buildTrendAxis(1).ticks).toEqual(['0.04', '0.03', '0.02', '0.01', '0'])
    expect(buildTrendAxis(0).max).toBeGreaterThan(0)
  })

  it.each([9, 100, 999, 10001, 99999999])('峰值 %i 分的刻度可逆且等距', peak => {
    const { ticks, max } = buildTrendAxis(peak)
    expect(max).toBeGreaterThanOrEqual(peak)
    ticks.forEach((tick, index) => {
      expect(Math.round(Number(tick) * 100)).toBe(max - index * max / (ticks.length - 1))
    })
  })
})
