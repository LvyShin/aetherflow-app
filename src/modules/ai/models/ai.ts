export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: number
}

export interface AiProbeResult {
  ok: boolean
  latencyMs: number
  message: string
}

export interface AiChatResult {
  content: string
  latencyMs: number
}
