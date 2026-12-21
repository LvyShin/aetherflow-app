import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ setDebugMode: vi.fn() }))
vi.mock('../../../plugins/auto_accounting', () => ({ AutoAccounting: native }))
vi.mock('../../../shared/platform/native_runtime', () => ({ getPlatformName: () => 'android' }))

describe('设置版本号调试会话', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
  })

  it('默认关闭，长按启用后跨页面共用，关闭同步通知原生层', async () => {
    const footer = await import('./debug_session')
    expect(footer.debugEnabled.value).toBe(false)
    await footer.setDebugSession(true)
    const view = await import('./debug_session')
    expect(view.debugEnabled.value).toBe(true)
    await footer.setDebugSession(false)
    expect(view.debugEnabled.value).toBe(false)
    expect(native.setDebugMode.mock.calls).toEqual([[{ enabled: true }], [{ enabled: false }]])
  })

  it('重新加载不沿用上次状态，原生启用失败也不开放诊断', async () => {
    const previous = await import('./debug_session')
    await previous.setDebugSession(true)
    vi.resetModules()
    const current = await import('./debug_session')
    expect(current.debugEnabled.value).toBe(false)
    native.setDebugMode.mockRejectedValueOnce(new Error('不可用'))
    await expect(current.setDebugSession(true)).rejects.toThrow('不可用')
    expect(current.debugEnabled.value).toBe(false)
  })
})
