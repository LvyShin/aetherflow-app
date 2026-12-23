<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import AppHeader from './shared/components/AppHeader.vue'
import AppToast from './shared/components/AppToast.vue'
import BottomNavigation from './shared/components/BottomNavigation.vue'
import { useAppToast } from './shared/composables/use_app_toast'
import AiChatSheet from './modules/ai/components/AiChatSheet.vue'
import FloatingAiFab from './modules/ai/components/FloatingAiFab.vue'
import { startNativeIntegrations } from './modules/auto_accounting/services/auto_accounting_runtime'
import { useSettingsStore } from './modules/settings/stores/use_settings_store'
import TransactionEditorSheet from './modules/transactions/components/editor/TransactionEditorSheet.vue'
import { useTransactionEditorStore } from './modules/transactions/stores/use_transaction_editor_store'
import { useTransactionStore } from './modules/transactions/stores/use_transaction_store'

const transactionStore = useTransactionStore()
const settingsStore = useSettingsStore()
const editorStore = useTransactionEditorStore()
const { accounts, categories } = storeToRefs(transactionStore)
const { open, transaction, saving } = storeToRefs(editorStore)
const toast = useAppToast()
const cachedViews = ['TransactionIndex', 'ReportIndex', 'VehicleIndex', 'SettingsIndex']

onMounted(() => {
  void transactionStore.initialize()
  void settingsStore.initialize().then(() => startNativeIntegrations())
  window.addEventListener('aetherflow-toast', onNativeToast as EventListener)
})

function onNativeToast(event: CustomEvent<string>): void {
  if (event.detail) toast.show(event.detail)
}

async function saveTransaction(draft: Parameters<typeof editorStore.save>[0]): Promise<void> {
  try {
    toast.show(await editorStore.save(draft))
  } catch (reason) {
    toast.show(reason instanceof Error ? reason.message : '流水保存失败')
  }
}
</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <main class="app-main">
      <RouterView v-slot="{ Component }">
        <KeepAlive :include="cachedViews">
          <component :is="Component" />
        </KeepAlive>
      </RouterView>
    </main>
    <BottomNavigation @record="editorStore.openCreate" />
    <TransactionEditorSheet
      :accounts="accounts"
      :categories="categories"
      :open="open"
      :saving="saving"
      :transaction="transaction"
      @close="editorStore.close"
      @save="saveTransaction"
    />
    <FloatingAiFab />
    <AiChatSheet />
    <AppToast :message="toast.message.value" />
  </div>
</template>
