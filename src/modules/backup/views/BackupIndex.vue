<script setup lang="ts">
import { ref } from 'vue'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import {
  buildBackupFileName,
  buildLedgerFileName,
  decodeBackupJsonToSnapshot,
  encodeSnapshotToBackupJson,
} from '../services/backup_codec'
import { downloadTextFile, readTextFile } from '../services/download_helper'
import { exportFullSnapshot, restoreFullBackup } from '../services/full_data'

const store = useTransactionStore()
const busy = ref(false)
const message = ref('')
const error = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

async function exportFullBackup(): Promise<void> {
  await runAction(async () => {
    const snapshot = await exportFullSnapshot()
    const content = encodeSnapshotToBackupJson(snapshot)
    const fileName = buildBackupFileName()
    await downloadTextFile(fileName, content, 'application/json')
    message.value = `已导出完整备份：${fileName}`
  })
}

async function exportLedgerJson(): Promise<void> {
  await runAction(async () => {
    const content = await store.exportLedgerJson()
    const fileName = buildLedgerFileName()
    await downloadTextFile(fileName, content, 'application/json')
    message.value = `已导出流水账本：${fileName}`
  })
}

function openRestorePicker(): void {
  error.value = ''
  message.value = ''
  fileInput.value?.click()
}

async function handleRestoreFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (
    !window.confirm(
      '恢复备份会覆盖当前记账、随礼借贷、车主模式和本机设置。请确认已导出最新备份。是否继续？',
    )
  ) {
    return
  }

  await runAction(async () => {
    const raw = await readTextFile(file)
    const snapshot = decodeBackupJsonToSnapshot(raw)
    await restoreFullBackup(snapshot)
    message.value = `已从 ${file.name} 恢复全部模块数据`
  })
}

async function runAction(action: () => Promise<void>): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await action()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '操作失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="backup-page">
    <section class="intro-card">
      <span class="eyebrow">数据安全</span>
      <h2>备份、导出与恢复</h2>
      <p>
        完整备份包含记账、个人随礼、个人借贷、车主模式和本机设置，可用于一键恢复。流水 JSON 便于查阅和迁移，不能直接用于完整恢复。
      </p>
    </section>

    <section class="action-list">
      <button class="action-item" type="button" :disabled="busy" @click="exportFullBackup">
        <span class="item-icon">⇪</span>
        <span>
          <strong>导出完整备份</strong>
          <small>包含记账、随礼借贷、车主模式和本机设置</small>
        </span>
        <b>›</b>
      </button>
      <button class="action-item" type="button" :disabled="busy" @click="exportLedgerJson">
        <span class="item-icon">{ }</span>
        <span>
          <strong>导出流水 JSON</strong>
          <small>账户、分类与流水明细（金额单位：分）</small>
        </span>
        <b>›</b>
      </button>
      <button class="action-item" type="button" :disabled="busy" @click="openRestorePicker">
        <span class="item-icon">↺</span>
        <span>
          <strong>从完整备份恢复</strong>
          <small>覆盖当前全部模块数据，请先确认已备份</small>
        </span>
        <b>›</b>
      </button>
    </section>

    <input
      ref="fileInput"
      accept="application/json,.json"
      class="hidden-input"
      type="file"
      @change="handleRestoreFile"
    />

    <p v-if="busy" class="status">正在处理…</p>
    <p v-else-if="message" class="status success">{{ message }}</p>
    <p v-if="error" class="status error">{{ error }}</p>
  </div>
</template>

<style scoped>
.backup-page {
  display: grid;
  gap: 14px;
  margin-top: 4px;
}

.intro-card {
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.eyebrow {
  color: var(--primary);
  font-size: 0.64rem;
  font-weight: 800;
}

h2 {
  margin: 7px 0 6px;
  font-size: 1.12rem;
}

p {
  margin: 0;
  color: var(--muted);
  font-size: 0.7rem;
  line-height: 1.65;
}

.action-list {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.action-item {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) auto;
  gap: 11px;
  align-items: center;
  width: 100%;
  padding: 14px 16px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.action-item:last-child {
  border-bottom: 0;
}

.action-item:disabled {
  opacity: 0.55;
  cursor: wait;
}

.item-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.9rem;
  font-weight: 800;
}

.action-item > span:nth-child(2) {
  display: grid;
  gap: 3px;
}

.action-item strong {
  font-size: 0.78rem;
}

.action-item small {
  color: var(--muted);
  font-size: 0.62rem;
}

.action-item b {
  color: var(--muted);
  font-weight: 500;
}

.hidden-input {
  display: none;
}

.status {
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--surface-soft);
  color: var(--muted-strong);
  font-size: 0.68rem;
  line-height: 1.5;
}

.status.success {
  color: var(--income);
}

.status.error {
  color: #c8504f;
  background: rgba(200, 80, 79, 0.08);
}
</style>
