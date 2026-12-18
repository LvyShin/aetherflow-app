import { registerPlugin } from '@capacitor/core'
import type { AutoAccountingPlugin } from './definitions'

const AutoAccounting = registerPlugin<AutoAccountingPlugin>('AutoAccounting', {
  web: () => import('./web').then((module) => new module.AutoAccountingWeb()),
})

export * from './definitions'
export { AutoAccounting }
