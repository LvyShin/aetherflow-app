<script setup lang="ts">
import { ref } from 'vue'
import {
  balanceBackground,
  resetBalanceBackground,
  setBalanceBackground,
} from '../../../shared/platform/balance_background'

const input = ref<HTMLInputElement>()
const busy = ref(false)
const error = ref('')

async function changeBackground(file?: File): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    if (file) await setBalanceBackground(file)
    else resetBalanceBackground()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '更换背景失败，请重试'
  } finally {
    busy.value = false
  }
}

function onFileChange(): void {
  const file = input.value?.files?.[0]
  if (!file || !input.value) return
  input.value.value = ''
  void changeBackground(file)
}
</script>

<template>
  <section class="background-picker" aria-label="记账顶部卡片背景">
    <div class="preview">
      <img v-if="balanceBackground" :src="balanceBackground" alt="当前记账卡片背景" />
      <span v-else>默认</span>
    </div>
    <div class="content">
      <strong>记账顶部卡片背景</strong>
      <small>仅保存在本机，建议横图（JPG、PNG、WebP，最大 12 MB）</small>
      <input ref="input" type="file" hidden accept="image/jpeg,image/png,image/webp" @change="onFileChange" />
      <div class="actions">
        <button type="button" :disabled="busy" @click="input?.click()">
          {{ busy ? '处理中…' : balanceBackground ? '更换图片' : '选择图片' }}
        </button>
        <button v-if="balanceBackground" type="button" :disabled="busy" @click="changeBackground()">恢复默认</button>
      </div>
      <small v-if="error" role="alert">{{ error }}</small>
    </div>
  </section>
</template>

<style scoped>
.background-picker {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
  margin-top: 4px;
}
.preview {
  display: grid;
  place-items: center;
  flex: 0 0 30%;
  aspect-ratio: 2;
  overflow: hidden;
  border-radius: 12px;
  color: #89672f;
  background: linear-gradient(135deg, #fff8e9, #ffedca);
  font-size: 0.7rem;
}
:root[data-theme='dark'] .preview {
  color: #ffe8ba;
  background: linear-gradient(135deg, #3b2e17, #2a210f);
}
img { display: block; width: 100%; height: 100%; object-fit: cover; }
.content { display: grid; gap: 4px; font-size: 0.78rem; }
small { color: var(--muted-strong); font-size: 0.65rem; line-height: 1.5; }
[role='alert'] { color: var(--danger); }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
button {
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.72rem;
  cursor: pointer;
}
button + button { color: var(--muted-strong); background: var(--surface-soft); }
</style>
