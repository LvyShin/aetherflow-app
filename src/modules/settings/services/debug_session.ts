import { readonly, ref } from 'vue'
import { AutoAccounting } from '../../../plugins/auto_accounting'
import { getPlatformName } from '../../../shared/platform/native_runtime'

// 只在当前应用实例内共享，路由切换不丢失，重新加载默认关闭。
const enabled = ref(false)
export const debugEnabled = readonly(enabled)

export async function setDebugSession(value: boolean): Promise<void> {
  if (!value) enabled.value = false
  if (getPlatformName() === 'android') await AutoAccounting.setDebugMode({ enabled: value })
  enabled.value = value
}
