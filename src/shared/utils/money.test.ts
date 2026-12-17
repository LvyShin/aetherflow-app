import { describe, expect, it } from 'vitest'
import {
  formatCents,
  formatCentsPlain,
  parseYuanTextToCents,
  yuanToCents,
} from './money'

describe('money utils', () => {
  it('converts yuan to integer cents without float drift', () => {
    expect(yuanToCents(123.45)).toBe(12345)
    expect(yuanToCents('12.50')).toBe(1250)
    expect(yuanToCents(0.1 + 0.2)).toBe(30)
  })

  it('formats cents for display', () => {
    expect(formatCentsPlain(12345)).toBe('123.45')
    expect(formatCents(800)).toBe('8.00')
  })

  it('parses bill-like yuan text into cents', () => {
    expect(parseYuanTextToCents('¥1,234.56')).toBe(123456)
    expect(parseYuanTextToCents('/')).toBeNull()
    expect(parseYuanTextToCents(14.52)).toBe(1452)
  })
})
