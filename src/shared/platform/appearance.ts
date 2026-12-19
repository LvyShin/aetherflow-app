import { computed, ref, watchEffect } from 'vue'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isNativePlatform } from './native_runtime'

export const themeLabels = { system: '跟随系统', light: '浅色', dark: '深色' } as const
export type ThemeMode = keyof typeof themeLabels

const themeKey = 'aetherflow:theme'
export const themeMode = ref<ThemeMode>('system')
const systemDark = ref(false)
export const currentTheme = computed(() => themeMode.value === 'system'
  ? (systemDark.value ? 'dark' : 'light')
  : themeMode.value)

export function setTheme(mode: ThemeMode): void {
  themeMode.value = mode
  try {
    localStorage.setItem(themeKey, mode)
  } catch {
    // 存储受限时仍可切换当前会话的主题。
  }
}

export function initializeTheme(): () => void {
  try {
    const saved = localStorage.getItem(themeKey)
    themeMode.value = saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    themeMode.value = 'system'
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const syncSystem = () => { systemDark.value = media.matches }
  syncSystem()
  media.addEventListener('change', syncSystem)
  const stop = watchEffect(() => {
    const dark = currentTheme.value === 'dark'
    const root = document.documentElement
    root.dataset.theme = currentTheme.value
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim()
    if (isNativePlatform()) {
      void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {
        // 部分模拟器不提供状态栏插件，不影响页面主题。
      })
    }
  })
  return () => {
    stop()
    media.removeEventListener('change', syncSystem)
  }
}
