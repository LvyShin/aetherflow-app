import type { AiProviderConfig } from '../../settings/models/settings'
import type { AiChatResult, AiProbeResult } from '../models/ai'

interface ChatMessagePayload {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function probeAiConnection(config: AiProviderConfig): Promise<AiProbeResult> {
  const started = performance.now()
  try {
    assertConfig(config)
    const response = await fetchChat(config, [
      {
        role: 'user',
        content: 'ping',
      },
    ], 32)
    const latencyMs = Math.round(performance.now() - started)
    if (!response.ok) {
      const detail = await safeReadError(response)
      return {
        ok: false,
        latencyMs,
        message: `连通失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`,
      }
    }
    return {
      ok: true,
      latencyMs,
      message: `API 连通测试通过，网络延迟 ${latencyMs}ms`,
    }
  } catch (reason) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      message: reason instanceof Error ? reason.message : '连通测试失败',
    }
  }
}

export async function chatWithAi(
  config: AiProviderConfig,
  messages: ChatMessagePayload[],
): Promise<AiChatResult> {
  assertConfig(config)
  const started = performance.now()
  const response = await fetchChat(config, messages, 800)
  const latencyMs = Math.round(performance.now() - started)
  if (!response.ok) {
    const detail = await safeReadError(response)
    throw new Error(`模型请求失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`)
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error('模型返回为空')
  return { content, latencyMs }
}

function assertConfig(config: AiProviderConfig): void {
  if (!config.endpoint.trim()) throw new Error('请先填写 API 端点')
  if (!config.model.trim()) throw new Error('请先填写模型名称')
  if (config.provider !== 'ollama' && !config.apiKey.trim()) {
    throw new Error('请先填写 API Key（仅保存在本机）')
  }
}

async function fetchChat(
  config: AiProviderConfig,
  messages: ChatMessagePayload[],
  maxTokens: number,
): Promise<Response> {
  const endpoint = `${config.endpoint.replace(/\/$/, '')}/chat/completions`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`
  }
  return fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: 0.3,
      max_tokens: maxTokens,
    }),
  })
}

async function safeReadError(response: Response): Promise<string> {
  try {
    const text = await response.text()
    if (!text) return ''
    try {
      const json = JSON.parse(text) as { error?: { message?: string }; message?: string }
      return json.error?.message || json.message || text.slice(0, 160)
    } catch {
      return text.slice(0, 160)
    }
  } catch {
    return ''
  }
}
