import type { ReportPeriodMode, ReportPeriodRange } from '../models/report'

export function buildReportPeriod(
  mode: ReportPeriodMode,
  anchor: Date = new Date(),
): ReportPeriodRange {
  if (mode === 'WEEK') return buildWeekPeriod(anchor)
  if (mode === 'YEAR' || mode === 'COMPARE') return buildYearPeriod(anchor, mode)
  return buildMonthPeriod(anchor)
}

export function shiftReportPeriod(
  period: ReportPeriodRange,
  step: number,
): ReportPeriodRange {
  if (period.mode === 'WEEK') {
    const next = new Date(period.start)
    next.setDate(next.getDate() + step * 7)
    return buildWeekPeriod(next)
  }
  if (period.mode === 'YEAR' || period.mode === 'COMPARE') {
    return buildYearPeriod(
      new Date(period.start.getFullYear() + step, 0, 1),
      period.mode,
    )
  }
  return buildMonthPeriod(
    new Date(period.start.getFullYear(), period.start.getMonth() + step, 1),
  )
}

export function previousReportPeriod(period: ReportPeriodRange): ReportPeriodRange {
  return shiftReportPeriod(period, -1)
}

function buildWeekPeriod(anchor: Date): ReportPeriodRange {
  const day = startOfDay(anchor)
  const weekday = (day.getDay() + 6) % 7
  const start = new Date(day)
  start.setDate(day.getDate() - weekday)
  const end = new Date(start)
  end.setDate(start.getDate() + 7)
  const lastDay = new Date(end)
  lastDay.setDate(end.getDate() - 1)
  return {
    mode: 'WEEK',
    key: formatDateKey(start),
    label: `${start.getMonth() + 1}月${start.getDate()}日 - ${lastDay.getMonth() + 1}月${lastDay.getDate()}日`,
    start,
    end,
  }
}

function buildMonthPeriod(anchor: Date): ReportPeriodRange {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1)
  return {
    mode: 'MONTH',
    key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
    label: `${start.getFullYear()}年${start.getMonth() + 1}月`,
    start,
    end,
  }
}

function buildYearPeriod(anchor: Date, mode: 'YEAR' | 'COMPARE'): ReportPeriodRange {
  const year = anchor.getFullYear()
  const start = new Date(year, 0, 1)
  const end = new Date(year + 1, 0, 1)
  return {
    mode,
    key: String(year),
    label: `${year}年`,
    start,
    end,
  }
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function formatDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
