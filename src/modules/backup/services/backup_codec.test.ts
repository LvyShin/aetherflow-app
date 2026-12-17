import { describe, expect, it } from 'vitest'
import {
  buildBackupFileName,
  decodeBackupJsonToSnapshot,
  encodeSnapshotToBackupJson,
} from './backup_codec'

describe('backup codec', () => {
  it('round-trips a sqlite snapshot through backup json', () => {
    const snapshot = new Uint8Array([1, 2, 3, 250, 255])
    const encoded = encodeSnapshotToBackupJson(snapshot)
    const decoded = decodeBackupJsonToSnapshot(encoded)
    expect([...decoded]).toEqual([1, 2, 3, 250, 255])
    expect(JSON.parse(encoded)).toMatchObject({
      format: 'aetherflow-backup',
      version: 1,
      amountUnit: 'cents',
    })
  })

  it('rejects unsupported backup payloads', () => {
    expect(() => decodeBackupJsonToSnapshot('{"format":"other"}')).toThrow(
      '备份文件格式不受支持',
    )
  })

  it('builds deterministic backup file names', () => {
    expect(buildBackupFileName(new Date(2026, 11, 18, 2, 41, 8))).toBe(
      'aetherflow-backup-20261218-024108.json',
    )
  })
})
