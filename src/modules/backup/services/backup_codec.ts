import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  type AetherBackupDocument,
} from '../models/backup'

export function encodeSnapshotToBackupJson(snapshot: Uint8Array): string {
  const document: AetherBackupDocument = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    amountUnit: 'cents',
    exportedAt: new Date().toISOString(),
    snapshotBase64: bytesToBase64(snapshot),
  }
  return JSON.stringify(document, null, 2)
}

export function decodeBackupJsonToSnapshot(raw: string): Uint8Array {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('备份文件不是有效的 JSON')
  }

  if (!isBackupDocument(parsed)) {
    throw new Error('备份文件格式不受支持，请选择 AetherFlow 完整备份')
  }
  if (parsed.version > BACKUP_VERSION) {
    throw new Error(`备份版本 ${parsed.version} 高于当前应用，请先升级应用`)
  }
  if (!parsed.snapshotBase64) {
    throw new Error('备份文件缺少数据库快照')
  }

  try {
    return base64ToBytes(parsed.snapshotBase64)
  } catch {
    throw new Error('备份快照内容损坏，无法解码')
  }
}

export function buildBackupFileName(now = new Date()): string {
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('')
  return `aetherflow-backup-${stamp}.json`
}

export function buildLedgerFileName(now = new Date()): string {
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('')
  return `aetherflow-ledger-${stamp}.json`
}

function isBackupDocument(value: unknown): value is AetherBackupDocument {
  if (!value || typeof value !== 'object') return false
  const document = value as Partial<AetherBackupDocument>
  return (
    document.format === BACKUP_FORMAT &&
    typeof document.version === 'number' &&
    document.amountUnit === 'cents' &&
    typeof document.exportedAt === 'string' &&
    typeof document.snapshotBase64 === 'string'
  )
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x2000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}
