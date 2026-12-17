import { describe, expect, it } from 'vitest'
import { getPlatformName, isNativePlatform } from './native_runtime'

describe('native_runtime', () => {
  it('reports web in vitest/jsdom environment', () => {
    expect(isNativePlatform()).toBe(false)
    expect(getPlatformName()).toBe('web')
  })
})
