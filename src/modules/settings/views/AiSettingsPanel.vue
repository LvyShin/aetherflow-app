<script setup lang="ts">
import { reactive, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { AI_PROVIDER_PRESETS, getProviderPreset } from '../../ai/constants/providers'
import { useAiStore } from '../../ai/stores/use_ai_store'
import type { AiProviderId } from '../models/settings'
import { useSettingsStore } from '../stores/use_settings_store'

const settingsStore = useSettingsStore()
const aiStore = useAiStore()
const { ai } = storeToRefs(settingsStore)
const { probing, lastProbe } = storeToRefs(aiStore)

const draft = reactive({
  provider: ai.value.provider,
  endpoint: ai.value.endpoint,
  apiKey: ai.value.apiKey,
  model: ai.value.model,
})

watch(
  ai,
  (value) => {
    draft.provider = value.provider
    draft.endpoint = value.endpoint
    draft.apiKey = value.apiKey
    draft.model = value.model
  },
  { deep: true },
)

function selectProvider(provider: AiProviderId): void {
  const preset = getProviderPreset(provider)
  draft.provider = provider
  draft.endpoint = preset.endpoint
  draft.model = preset.model
}

async function save(): Promise<void> {
  try {
    await settingsStore.saveAiConfig({ ...draft })
    window.alert('AI 配置已保存至本地（仅本机，不会上传）')
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '保存失败')
  }
}

async function test(): Promise<void> {
  await settingsStore.saveAiConfig({ ...draft })
  const result = await aiStore.testConnection()
  window.alert(result.message)
}
</script>

<template>
  <section class="ai-card">
    <header>
      <strong>AI 大模型矩阵配置</strong>
      <button type="button" :disabled="probing" @click="test">
        {{ probing ? '测试中…' : '测试连通' }}
      </button>
    </header>

    <div class="provider-grid">
      <button
        v-for="item in AI_PROVIDER_PRESETS"
        :key="item.id"
        type="button"
        :class="{ active: draft.provider === item.id }"
        @click="selectProvider(item.id)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="fields">
      <input v-model="draft.endpoint" placeholder="API 端点 URL" type="url" />
      <input
        v-model="draft.apiKey"
        autocomplete="off"
        placeholder="API Key（仅保存在本机）"
        type="password"
      />
      <input v-model="draft.model" placeholder="模型名称（如 deepseek-chat）" type="text" />
      <button class="primary" type="button" @click="save">保存 AI 配置</button>
    </div>

    <p class="boundary">
      数据边界：Key 与账本仅存端侧；对话仅发送本月汇总摘要，不上传完整流水。
      <template v-if="lastProbe">最近探测：{{ lastProbe.message }}</template>
    </p>
  </section>
</template>

<style scoped>
.ai-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

header strong {
  font-size: 0.84rem;
}

header button {
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 0.68rem;
  font-weight: 800;
  cursor: pointer;
}

.provider-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.provider-grid button {
  min-height: 36px;
  border: 0;
  border-radius: 12px;
  background: var(--surface-soft);
  color: var(--text);
  font-size: 0.64rem;
  font-weight: 800;
  cursor: pointer;
}

.provider-grid button.active {
  background: var(--primary);
  color: white;
}

.fields {
  display: grid;
  gap: 8px;
}

input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-soft);
  color: var(--text);
  font-size: 0.74rem;
}

.primary {
  min-height: 42px;
  border: 0;
  border-radius: 12px;
  background: var(--primary);
  color: white;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
}

.boundary {
  margin: 0;
  color: var(--muted);
  font-size: 0.6rem;
  line-height: 1.55;
}
</style>
