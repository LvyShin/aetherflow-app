<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useTransactionStore } from '../../transactions/stores/use_transaction_store'
import BalanceBackgroundPicker from '../components/BalanceBackgroundPicker.vue'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'

const store = useSettingsStore()
const transactionStore = useTransactionStore()
const { features } = storeToRefs(store)

onMounted(() => {
  void store.initialize()
})

async function onPrivacyDefault(value: boolean): Promise<void> {
  await store.patchFeatures({ privacyMaskDefault: value })
  if (value && !transactionStore.privacyMode) transactionStore.togglePrivacy()
}
</script>

<template>
  <div class="page">
    <BalanceBackgroundPicker />
    <section class="list-card">
      <SettingsToggleRow
        :model-value="features.cardServiceRecommend"
        description="首页卡片展示服务推荐入口"
        title="记账卡片服务推荐"
        @update:model-value="(value) => store.patchFeatures({ cardServiceRecommend: value })"
      />
      <SettingsToggleRow
        :model-value="features.smsQuickEntry"
        description="预留短信快捷记账入口（原生版生效）"
        title="短信快捷记账入口"
        @update:model-value="(value) => store.patchFeatures({ smsQuickEntry: value })"
      />
      <SettingsToggleRow
        :model-value="features.dailyReportEntry"
        description="预留日报分析快捷入口"
        title="日报分析快捷入口"
        @update:model-value="(value) => store.patchFeatures({ dailyReportEntry: value })"
      />
      <SettingsToggleRow
        :model-value="features.batchCategoryEdit"
        description="修改记账单分类时，可批量修改相同备注的记账单至同一分类"
        title="批量修改账单类型"
        @update:model-value="(value) => store.patchFeatures({ batchCategoryEdit: value })"
      />
      <SettingsToggleRow
        :model-value="features.aiFabEnabled"
        description="记账首页快捷入口，根据记账记录提供账单分析"
        title="AI 账单助手悬浮球"
        @update:model-value="(value) => store.patchFeatures({ aiFabEnabled: value })"
      />
      <SettingsToggleRow
        :model-value="features.privacyMaskDefault"
        description="启动后默认遮罩首页金额"
        title="默认开启金额隐私遮罩"
        @update:model-value="onPrivacyDefault"
      />
    </section>
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 12px;
}

.list-card {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}
</style>
