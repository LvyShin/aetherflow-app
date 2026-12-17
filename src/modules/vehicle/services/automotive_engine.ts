export interface FuelEvent {
  odometer: number
  volume: number
  isFull: boolean
}

/**
 * 基于相邻两次“加满”事件估算百公里油耗/电耗。
 * Consumption = Σ(Vk from after first full to last full) / (Sn - S1) * 100
 */
export function calculateAverageConsumption(events: FuelEvent[]): number | null {
  const sorted = [...events].sort((left, right) => left.odometer - right.odometer)
  const fullRecords = sorted.filter((event) => event.isFull)
  if (fullRecords.length < 2) return null

  const startOdo = fullRecords[0]!.odometer
  const endOdo = fullRecords[fullRecords.length - 1]!.odometer
  const distance = endOdo - startOdo
  if (distance <= 0) return null

  const firstFullIndex = sorted.indexOf(fullRecords[0]!)
  const lastFullIndex = sorted.indexOf(fullRecords[fullRecords.length - 1]!)
  let totalVolume = 0
  for (let index = firstFullIndex + 1; index <= lastFullIndex; index += 1) {
    totalVolume += sorted[index]!.volume
  }

  return Number(((totalVolume / distance) * 100).toFixed(2))
}
