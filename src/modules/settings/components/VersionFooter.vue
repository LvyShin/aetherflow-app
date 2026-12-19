<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { App } from '@capacitor/app'
import { version } from '../../../../package.json'
import { getPlatformName } from '../../../shared/platform/native_runtime'

const platform = getPlatformName()
const versionText = ref(`v${version}`)

onMounted(async () => {
  if (platform === 'web') return
  try {
    const info = await App.getInfo()
    versionText.value = `v${info.version} (${info.build})`
  } catch {
    // 原生版本不可用时回退至前端构建版本。
  }
})
</script>

<template>
  <footer class="version-footer">
    <span class="version">以太记账 · {{ versionText }}</span>
  </footer>
</template>

<style scoped>
.version-footer { display: grid; gap: 10px; }
.version {
  justify-self: center;
  padding: 0 16px;
  color: var(--muted-strong);
  font-size: 0.72rem;
}
</style>
