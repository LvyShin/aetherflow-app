import { App } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isNativePlatform } from './native_runtime'

/**
 * Capacitor 原生壳初始化：状态栏与返回键。
 * Web 端为空操作，保证浏览器开发不受影响。
 */
export async function bootstrapNativeShell(): Promise<void> {
  if (!isNativePlatform()) return

  try {
    await StatusBar.setStyle({ style: Style.Light })
  } catch {
    // 部分模拟器可能不支持状态栏插件
  }

  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back()
      return
    }
    void App.exitApp()
  })
}
