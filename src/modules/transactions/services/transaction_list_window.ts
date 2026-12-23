export const TRANSACTION_LIST_PAGE_SIZE = 36

export function countGroupItems<T extends { items: unknown[] }>(groups: T[]): number {
  return groups.reduce((total, group) => total + group.items.length, 0)
}

/** 只取前若干条流水对应的日期分组，避免一次渲染全部账单。 */
export function takeVisibleGroups<T extends { items: unknown[] }>(
  groups: T[],
  visibleItemCount: number,
): T[] {
  if (visibleItemCount <= 0 || groups.length === 0) return []
  const visible: T[] = []
  let count = 0
  for (const group of groups) {
    visible.push(group)
    count += group.items.length
    if (count >= visibleItemCount) break
  }
  return visible
}

/** 跳转到某个月份时，需要展开到该月最后一天分组。 */
export function visibleCountForMonth(
  groups: Array<{ dateKey: string; items: unknown[] }>,
  monthKey: string,
): number {
  let count = 0
  let reached = false
  for (const group of groups) {
    const inMonth = group.dateKey.slice(0, 7) === monthKey
    if (reached && !inMonth) break
    count += group.items.length
    if (inMonth) reached = true
  }
  return reached ? count : 0
}
