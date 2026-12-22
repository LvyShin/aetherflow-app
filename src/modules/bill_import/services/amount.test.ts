import { describe, expect, it } from 'vitest'
import { parseBillAmount } from '../utils/amount'
import { billFingerprintTime, parseBillTimestamp } from '../utils/datetime'

describe('bill value parsers', () => {
  it('parses signed display characters and grouped amounts', () => {
    expect(parseBillAmount('¥1,234.56')).toBe(123456)
    expect(parseBillAmount('/')).toBeNull()
  })

  it('parses common official bill time formats', () => {
    expect(parseBillTimestamp('2026-10-19 18:34:00')).not.toBeNull()
    expect(parseBillTimestamp('2026/10/19 18:34')).not.toBeNull()
    expect(parseBillTimestamp('无效时间')).toBeNull()
  })

  it('纯日期按本地零点入账，保留旧版指纹时间和显式时区', () => {
    const localDay = new Date(2026, 11, 20).getTime()
    for (const value of ['2026-12-20', '2026/12/20', '2026年12月20日']) {
      expect(parseBillTimestamp(value)).toBe(localDay)
      expect(billFingerprintTime(value, localDay)).toBe(Date.UTC(2026, 11, 20))
    }
    expect(parseBillTimestamp('2026-12-20T00:00:00Z')).toBe(Date.UTC(2026, 11, 20))
    expect(parseBillTimestamp('2026-02-29')).toBeNull()
    expect(parseBillTimestamp('2026-2-1')).toBe(new Date(2026, 1, 1).getTime())
    expect(billFingerprintTime('2026-12-20 00:00:00', localDay)).toBe(localDay)
  })
})
