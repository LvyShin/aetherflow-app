import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initializeTheme, setTheme, themeMode } from './appearance'

describe('背景主题', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('默认跟随系统，手动选择后忽略系统变化，重新启动时恢复偏好', async () => {
    let change = () => {}
    const media = {
      matches: true,
      addEventListener: (_: string, handler: () => void) => { change = handler },
      removeEventListener: vi.fn(),
    }
    const dataset: Record<string, string> = {}
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) })
    vi.stubGlobal('window', { matchMedia: () => media })
    vi.stubGlobal('document', { documentElement: { dataset }, querySelector: () => null })
    const stop = initializeTheme()
    expect(themeMode.value).toBe('system')
    expect(dataset.theme).toBe('dark')
    media.matches = false
    change()
    await nextTick()
    expect(dataset.theme).toBe('light')
    setTheme('light')
    media.matches = true
    change()
    await nextTick()
    expect(dataset.theme).toBe('light')
    stop()
    expect(media.removeEventListener).toHaveBeenCalledOnce()
    const dispose = initializeTheme()
    expect(themeMode.value).toBe('light')
    setTheme('system')
    await nextTick()
    expect(dataset.theme).toBe('dark')
    dispose()
  })
})
