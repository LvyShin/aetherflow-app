import { afterEach, describe, expect, it, vi } from 'vitest'
import { chatWithAi, probeAiConnection } from './openai_compatible_client'

describe('openai_compatible_client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('probes connection with latency', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'pong' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    const result = await probeAiConnection({
      provider: 'deepseek',
      endpoint: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('连通测试通过')
  })

  it('returns assistant content from chat completions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '本月餐饮偏高，可减少外卖。' } }],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    )
    const result = await chatWithAi(
      {
        provider: 'deepseek',
        endpoint: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
      },
      [{ role: 'user', content: '本月怎么花的？' }],
    )
    expect(result.content).toContain('餐饮')
  })
})
