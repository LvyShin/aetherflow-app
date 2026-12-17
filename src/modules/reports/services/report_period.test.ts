import { describe, expect, it } from 'vitest'
import { buildReportPeriod, previousReportPeriod, shiftReportPeriod } from './report_period'

describe('report period', () => {
  it('builds month periods and shifts by month', () => {
    const period = buildReportPeriod('MONTH', new Date(2026, 9, 18))
    expect(period).toMatchObject({
      mode: 'MONTH',
      key: '2026-10',
      label: '2026年10月',
    })
    expect(period.start.getTime()).toBe(new Date(2026, 9, 1).getTime())
    expect(period.end.getTime()).toBe(new Date(2026, 10, 1).getTime())

    const next = shiftReportPeriod(period, 1)
    expect(next.key).toBe('2026-11')
    expect(previousReportPeriod(period).key).toBe('2026-09')
  })

  it('builds monday-based week periods', () => {
    const period = buildReportPeriod('WEEK', new Date(2026, 9, 14))
    expect(period.start.getDay()).toBe(1)
    expect(period.end.getTime() - period.start.getTime()).toBe(7 * 24 * 60 * 60 * 1000)
  })

  it('builds year and compare periods', () => {
    const year = buildReportPeriod('YEAR', new Date(2026, 5, 1))
    expect(year).toMatchObject({ mode: 'YEAR', key: '2026', label: '2026年' })
    const compare = buildReportPeriod('COMPARE', new Date(2026, 5, 1))
    expect(compare.mode).toBe('COMPARE')
    expect(shiftReportPeriod(compare, -1).key).toBe('2025')
  })
})
