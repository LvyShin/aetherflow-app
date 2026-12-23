import { describe, expect, it } from 'vitest'
import {
  countGroupItems,
  takeVisibleGroups,
  visibleCountForMonth,
} from './transaction_list_window'

const groups = [
  { dateKey: '2026-12-23', items: [1, 2] },
  { dateKey: '2026-12-19', items: [3] },
  { dateKey: '2026-11-16', items: [4, 5, 6] },
  { dateKey: '2026-10-01', items: [7] },
]

describe('transaction_list_window', () => {
  it('按条数截取日期分组，并至少保留完整的一天', () => {
    expect(takeVisibleGroups(groups, 3).map((group) => group.dateKey)).toEqual([
      '2026-12-23',
      '2026-12-19',
    ])
    expect(countGroupItems(takeVisibleGroups(groups, 3))).toBe(3)
    expect(takeVisibleGroups(groups, 0)).toEqual([])
  })

  it('跳月时展开到目标月份的最后一组', () => {
    expect(visibleCountForMonth(groups, '2026-12')).toBe(3)
    expect(visibleCountForMonth(groups, '2026-11')).toBe(6)
    expect(visibleCountForMonth(groups, '2025-01')).toBe(0)
  })
})
