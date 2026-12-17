export const BACKUP_FORMAT = 'aetherflow-backup' as const
export const BACKUP_VERSION = 1 as const

export interface AetherBackupDocument {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  amountUnit: 'cents'
  exportedAt: string
  snapshotBase64: string
}

export interface BackupActionResult {
  fileName: string
  byteLength: number
}
