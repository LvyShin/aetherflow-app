import type { AppSettingsSnapshot } from '../models/settings'

export interface SettingsRepository {
  initialize(): Promise<void>
  loadSnapshot(): Promise<AppSettingsSnapshot>
  saveSnapshot(snapshot: AppSettingsSnapshot): Promise<void>
  getRaw(key: string): Promise<string | null>
  setRaw(key: string, value: string): Promise<void>
}
