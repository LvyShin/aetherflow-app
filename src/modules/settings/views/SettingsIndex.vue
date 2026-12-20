<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import AiSettingsPanel from './AiSettingsPanel.vue'
import VersionFooter from '../components/VersionFooter.vue'
import { useSettingsStore } from '../stores/use_settings_store'

const settingsStore = useSettingsStore()
const transactionStore = useTransactionStore()
const { autoAccountingDays, monthlyBudgetYuan } = storeToRefs(settingsStore)

const budgetLabel = computed(() =>
  monthlyBudgetYuan.value == null
    ? '未设置'
    : `¥${monthlyBudgetYuan.value.toFixed(2)}`,
)

onMounted(() => {
  void settingsStore.initialize()
})

async function editBudget(): Promise<void> {
  const current = monthlyBudgetYuan.value?.toFixed(2) ?? '6500.00'
  const input = window.prompt('设置月度消费预算（元，清空表示取消预算）', current)
  if (input == null) return
  const trimmed = input.trim()
  if (!trimmed) {
    await settingsStore.setMonthlyBudgetYuan(null)
    return
  }
  const yuan = Number(trimmed)
  if (!Number.isFinite(yuan) || yuan <= 0) {
    window.alert('请输入有效的预算金额')
    return
  }
  await settingsStore.setMonthlyBudgetYuan(yuan)
}

function promptAddToHomeScreen(): void {
  window.alert('请使用手机浏览器打开本页，在菜单中选择「添加到主屏幕 / 桌面」。')
}

function showHelp(): void {
  window.alert('以太记账开源版本，遵循本地优先与端侧隐私规范。')
}

async function resetAllData(): Promise<void> {
  if (!window.confirm('确定彻底清空所有记账与报表数据吗？此操作不可撤销。')) return
  try {
    const ids = transactionStore.transactions.map((item) => item.id)
    if (ids.length > 0) await transactionStore.deleteTransactions(ids)
    window.alert('流水已清空。载具与分类档案仍保留。')
  } catch (reason) {
    window.alert(reason instanceof Error ? reason.message : '清空失败')
  }
}
</script>

<template>
  <div class="settings-page">
    <RouterLink class="hero-card" to="/settings/auto-accounting">
      <div>
        <strong>自动记账设置</strong>
        <small>
          自动记账偏好中，您已累计记账
          <b>{{ autoAccountingDays }}</b>
          天。
        </small>
      </div>
      <span>›</span>
    </RouterLink>

    <section class="list-card">
      <RouterLink class="row" to="/settings/notifications">
        <span>记账通知</span>
        <b>›</b>
      </RouterLink>
      <RouterLink class="row" to="/settings/categories">
        <span>记账分类管理</span>
        <b>›</b>
      </RouterLink>
      <RouterLink class="row" to="/settings/features">
        <span>功能管理</span>
        <b>›</b>
      </RouterLink>
      <button class="row" type="button" @click="editBudget">
        <span>月度预算</span>
        <em>{{ budgetLabel }} ›</em>
      </button>
      <RouterLink class="row" to="/settings/backup">
        <span>备份与恢复</span>
        <b>›</b>
      </RouterLink>
      <RouterLink class="row" to="/settings/import">
        <span>导入数据</span>
        <b>›</b>
      </RouterLink>
      <button class="row" type="button" @click="showHelp">
        <span>帮助与反馈</span>
        <b>›</b>
      </button>
    </section>

    <section class="desktop-card">
      <div>
        <strong>添加记账至桌面</strong>
        <small>创建「记账」桌面图标，记账更快捷</small>
      </div>
      <button type="button" @click="promptAddToHomeScreen">添加</button>
    </section>

    <AiSettingsPanel />

    <button class="danger" type="button" @click="resetAllData">
      彻底清空所有记账与报表数据并置零
    </button>
    <VersionFooter />
  </div>
</template>

<style scoped>
.settings-page {
  display: grid;
  gap: 12px;
  padding-bottom: 12px;
  margin: 4px 0 4px 0;
}

.hero-card,
.list-card,
.desktop-card {
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
  color: inherit;
  text-decoration: none;
}

.hero-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 18px 16px;
  margin-top: 4px;
}

.hero-card strong {
  display: block;
  font-size: 0.95rem;
}

.hero-card small {
  display: block;
  margin-top: 6px;
  color: var(--muted);
  font-size: 0.66rem;
}

.hero-card b {
  color: var(--primary);
}

.hero-card > span,
.row b,
.row em {
  color: var(--muted);
  font-weight: 500;
}

.list-card {
  overflow: hidden;
}

.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 14px 16px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: transparent;
  color: inherit;
  text-align: left;
  text-decoration: none;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}

.row:last-child {
  border-bottom: 0;
}

.row em {
  font-style: normal;
  font-size: 0.72rem;
}

.desktop-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}

.desktop-card strong {
  display: block;
  font-size: 0.8rem;
}

.desktop-card small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 0.62rem;
}

.desktop-card button {
  flex: 0 0 auto;
  min-height: 32px;
  padding: 0 14px;
  border: 1px solid var(--primary);
  border-radius: 999px;
  background: transparent;
  color: var(--primary);
  font-size: 0.68rem;
  font-weight: 800;
  cursor: pointer;
}

.danger {
  min-height: 44px;
  border: 1px solid rgba(231, 79, 89, 0.25);
  border-radius: 16px;
  background: rgba(231, 79, 89, 0.08);
  color: var(--danger);
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
}
</style>
