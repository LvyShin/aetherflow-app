import { formatCentsPlain } from '../../../shared/utils/money'

/** 按整数分计算等距刻度，确保最高柱不越界、小额交易不被舍入为零。 */
export function buildTrendAxis(peakCents: number) {
  const intervals = 4
  const minimumStep = Math.ceil((peakCents || 100) / intervals)
  const magnitude = 10 ** Math.floor(Math.log10(minimumStep))
  const step = [1, 2, 2.5, 5, 10]
    .map(factor => factor * magnitude)
    .find(value => Number.isInteger(value) && value >= minimumStep) ?? minimumStep
  const max = step * intervals
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => {
    const cents = max - index * step
    return formatCentsPlain(cents).replace(/\.00$/, '')
  })
  return { max, ticks }
}
