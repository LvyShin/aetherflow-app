<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import AppIcon from '../../../shared/components/AppIcon.vue'
import BaseSheet from '../../../shared/components/BaseSheet.vue'
import { formatCents } from '../../../shared/utils/money'
import type { VehicleEntity } from '../models/vehicle'
import {
  importLabels,
  maxImportRows,
  previewVehicleImport,
  type VehicleImportKind,
  type VehicleImportPreview,
  type VehicleImportResult,
} from '../services/vehicle_import'
import {
  downloadVehicleTemplate,
  maxImportMiB,
  readVehicleFile,
  type VehicleTemplateFormat,
} from '../services/vehicle_import_file'
import { useVehicleStore } from '../stores/use_vehicle_store'

const props = defineProps<{ vehicle: VehicleEntity }>()
const emit = defineEmits<{ close: [] }>()
const store = useVehicleStore()
const kind = ref<VehicleImportKind>(store.subView === 'MAINT' ? 'maintenance' : 'fuel')
const picker = ref<HTMLInputElement>()
const fileName = ref('')
const preview = shallowRef<VehicleImportPreview>()
const result = ref<VehicleImportResult>()
const error = ref('')
const busy = ref('')
const page = ref(0)
const pageSize = 10
const visibleRows = computed(() =>
  preview.value?.rows.slice(page.value * pageSize, (page.value + 1) * pageSize),
)

function reset(): void {
  fileName.value = ''
  preview.value = undefined
  result.value = undefined
  error.value = ''
  page.value = 0
}

watch([kind, () => props.vehicle.id, () => props.vehicle.fuelUnit], reset)

function close(): void {
  if (!busy.value) emit('close')
}

async function download(format: VehicleTemplateFormat): Promise<void> {
  error.value = ''
  busy.value = '正在准备模板…'
  try {
    await downloadVehicleTemplate(kind.value, props.vehicle.fuelUnit, format)
  } catch {
    error.value = '未保存模板，请重新下载或在系统分享菜单中选择保存。'
  } finally {
    busy.value = ''
  }
}

async function selectFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  reset()
  const vehicle = props.vehicle
  fileName.value = file.name
  busy.value = '正在校验文件…'
  try {
    const lines = await readVehicleFile(file)
    if (vehicle.id !== props.vehicle.id || vehicle.fuelUnit !== props.vehicle.fuelUnit) return
    const existing = kind.value === 'fuel' ? store.fuelLogs : store.maintenanceLogs
    preview.value = previewVehicleImport(vehicle, kind.value, lines, existing)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '读取文件失败，请检查文件内容'
  } finally {
    busy.value = ''
  }
}

async function confirmImport(): Promise<void> {
  if (busy.value || !preview.value?.rows.length || preview.value.errors.length) return
  busy.value = '正在导入…'
  error.value = ''
  try {
    result.value = await store.importVehicleLogs(preview.value)
    preview.value = undefined
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '导入失败，请重试'
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <BaseSheet :open="true" label="批量导入车主记录" @close="close">
    <div class="import-sheet">
      <header>
        <div>
          <h2>批量导入</h2>
          <p>{{ vehicle.name }} · {{ vehicle.licensePlate || vehicle.fuelUnit }}</p>
        </div>
        <button class="close" type="button" aria-label="关闭" :disabled="!!busy" @click="close">
          <AppIcon name="close" />
        </button>
      </header>

      <template v-if="result">
        <section role="status">
          <strong>已导入 {{ result.imported }} 条{{ importLabels[kind] }}记录</strong>
          <p>跳过重复 {{ result.skipped }} 条 · 当前里程 {{ vehicle.currentMileage }} km</p>
        </section>
        <button class="primary" type="button" @click="close">完成</button>
      </template>
      <template v-else>
        <div class="buttons">
          <button
            v-for="(label, key) in importLabels"
            :key="key"
            type="button"
            :aria-pressed="kind === key"
            :disabled="!!busy"
            @click="kind = key"
          >
            {{ label }}记录
          </button>
        </div>

        <section>
          <strong>1. 下载并填写模板</strong>
          <p v-if="kind === 'fuel'">
            时间示例：2025-01-15 08:30。加注量单位为 {{ vehicle.fuelUnit }}，是否加满填“是”或“否”，标号/模式可留空。
          </p>
          <p v-else>日期示例：2025-01-15。免费维保填 0，下次建议里程可留空，填写时须大于表显里程。</p>
          <p>保留表头和列顺序。里程填正整数，金额以元为单位，数值最多两位小数。备注选填，最多 200 字。</p>
          <div class="buttons">
            <button type="button" :disabled="!!busy" @click="download('csv')">下载 CSV 模板</button>
            <button type="button" :disabled="!!busy" @click="download('xlsx')">下载 XLSX 模板</button>
          </div>
        </section>

        <section>
          <strong>2. 选择文件并预览</strong>
          <p>UTF-8 CSV 或 XLSX 首张表，最多 {{ maxImportMiB }} MB、{{ maxImportRows }} 条。只追加到当前载具，自动跳过重复记录。</p>
          <input ref="picker" hidden type="file" accept=".csv,.xlsx" @change="selectFile" />
          <button type="button" :disabled="!!busy" @click="picker?.click()">
            {{ fileName ? '重新选择文件' : '选择文件' }}
          </button>
          <p v-if="fileName">{{ fileName }}</p>
        </section>

        <section v-if="preview" aria-live="polite">
          <strong>待导入 {{ preview.rows.length }} · 重复 {{ preview.duplicates.length }} · 错误 {{ preview.errors.length }}</strong>
          <details v-if="preview.duplicates.length">
            <summary>查看重复行号</summary>
            <p class="scroll">{{ preview.duplicates.join('、') }}</p>
          </details>
          <div v-if="preview.errors.length" class="error">
            请修正以下错误后重新选择文件，本次尚未写入。
            <div class="scroll">
              <div v-for="issue in preview.errors" :key="issue.line">第 {{ issue.line }} 行：{{ issue.message }}</div>
            </div>
          </div>
          <div v-for="{ line, draft } in visibleRows" :key="line" class="row">
            <template v-if="'fuelDate' in draft">
              <b>第 {{ line }} 行 · {{ new Date(draft.fuelDate).toLocaleString('zh-CN') }} · ¥{{ formatCents(draft.totalAmount) }}</b>
              <p>{{ draft.odometer }} km · {{ draft.volume }} {{ vehicle.fuelUnit }} × ¥{{ formatCents(draft.unitPrice) }} · {{ draft.fuelGrade }} {{ draft.isFull ? '已满' : '未满' }}</p>
            </template>
            <template v-else>
              <b>第 {{ line }} 行 · {{ draft.serviceDate }} · ¥{{ formatCents(draft.cost) }}</b>
              <p>{{ draft.mileage }} km · {{ draft.serviceShop }} · {{ draft.itemsSummary }}<span v-if="draft.nextServiceMileage"> · 下次 {{ draft.nextServiceMileage }} km</span></p>
            </template>
            <p v-if="draft.remark">备注：{{ draft.remark }}</p>
          </div>
          <div v-if="preview.rows.length > pageSize" class="buttons">
            <button type="button" :disabled="page === 0" @click="page--">上一页</button>
            <span>{{ page + 1 }} / {{ Math.ceil(preview.rows.length / pageSize) }}</span>
            <button type="button" :disabled="(page + 1) * pageSize >= preview.rows.length" @click="page++">下一页</button>
          </div>
        </section>
        <div v-if="error" class="error" role="alert">{{ error }}</div>
        <p v-if="busy" role="status">{{ busy }}</p>
        <button
          v-if="preview"
          class="primary"
          type="button"
          :disabled="!!busy || !!preview.errors.length || !preview.rows.length"
          @click="confirmImport"
        >
          确认导入 {{ preview.rows.length }} 条{{ importLabels[kind] }}记录
        </button>
      </template>
    </div>
  </BaseSheet>
</template>

<style scoped>
.import-sheet, section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  font-size: 0.78rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

header, .buttons {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

h2, p { margin: 0; }
h2 { font-size: 1rem; }
p, summary { color: var(--muted-strong); font-size: 0.72rem; }
summary { cursor: pointer; }

section {
  gap: 8px;
  padding: 12px;
  background: var(--surface);
  border-radius: 16px;
}

button {
  flex: 1;
  min-height: 40px;
  border: 0;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 700;
  cursor: pointer;
}

.close {
  display: grid;
  place-items: center;
  flex: 0 0 36px;
  min-height: 36px;
  border-radius: 50%;
  background: var(--surface);
  color: var(--text);
}

.primary, button[aria-pressed='true'] { background: var(--primary); color: white; }
button:disabled { opacity: 0.55; cursor: default; }
.error { color: var(--danger); }
.scroll { max-height: 140px; overflow-y: auto; }
.row { border-top: 1px solid var(--line); padding-top: 8px; font-size: 0.72rem; }
</style>
