import { describe, expect, it } from 'vitest'
import { calculateAverageConsumption } from './automotive_engine'

describe('calculateAverageConsumption', () => {
  it('returns null when fewer than two full refuels exist', () => {
    expect(
      calculateAverageConsumption([
        { odometer: 1000, volume: 40, isFull: true },
        { odometer: 1200, volume: 20, isFull: false },
      ]),
    ).toBeNull()
  })

  it('calculates L/100km between first and last full tank', () => {
    const result = calculateAverageConsumption([
      { odometer: 56020, volume: 48.2, isFull: true },
      { odometer: 56280, volume: 18, isFull: false },
      { odometer: 56560, volume: 45.6, isFull: true },
      { odometer: 57120, volume: 50.1, isFull: true },
    ])
    // (18 + 45.6 + 50.1) / (57120 - 56020) * 100 = 10.34
    expect(result).toBe(10.34)
  })
})
