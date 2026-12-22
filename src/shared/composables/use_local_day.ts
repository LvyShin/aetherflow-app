import { App } from '@capacitor/app'
import { onScopeDispose, ref } from 'vue'
import { isNativePlatform } from '../platform/native_runtime'

/** 在当前作用域内维护本地今日零点，恢复前台时直接跳到实际日期。 */
export function useLocalDay() {
  const today = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  function refresh(): number {
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth()
    const day = now.getDate()
    today.value = new Date(year, month, day).getTime()
    if (typeof window !== 'undefined') {
      clearTimeout(timer)
      // 按下一次当地零点重新排程，夏令时切换日不一定有 24 小时。
      const tomorrow = new Date(year, month, day + 1)
      timer = setTimeout(refresh, tomorrow.getTime() - now.getTime())
    }
    return now.getTime()
  }

  refresh()
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    const listener = isNativePlatform()
      ? App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) refresh()
        }).catch(() => null)
      : null

    onScopeDispose(() => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
      void listener?.then((handle) => handle?.remove())
    })
  }

  return { today, refresh }
}
