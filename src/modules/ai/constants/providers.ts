import type { AiProviderId } from '../../settings/models/settings'

export interface AiProviderPreset {
  id: AiProviderId
  label: string
  endpoint: string
  model: string
  needsKey: boolean
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    needsKey: true,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    needsKey: true,
  },
  {
    id: 'gemini',
    label: 'Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    needsKey: true,
  },
  {
    id: 'kimi',
    label: 'Moonshot',
    endpoint: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    needsKey: true,
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    endpoint: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    needsKey: true,
  },
  {
    id: 'ollama',
    label: '本地 Ollama',
    endpoint: 'http://127.0.0.1:11434/v1',
    model: 'llama3.2',
    needsKey: false,
  },
]

export function getProviderPreset(id: AiProviderId): AiProviderPreset {
  return AI_PROVIDER_PRESETS.find((item) => item.id === id) ?? AI_PROVIDER_PRESETS[0]!
}
