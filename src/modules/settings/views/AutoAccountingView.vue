<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { AUTO_ACCOUNTING_CHANNELS } from '../constants/default_settings'
import SettingsToggleRow from '../components/SettingsToggleRow.vue'
import { useSettingsStore } from '../stores/use_settings_store'

const store = useSettingsStore()
const { autoAccounting, autoAccountingDays, loading } = storeToRefs(store)

onMounted(() => {
  void store.initialize()
})
</script>

<template>
  <div class="page">
    <section class="hero-card">
      <span>您已累计</span>
      <strong>
        {{ autoAccountingDays }}
        <small>天自动记账</small>
      </strong>
      <div class="badge">本地优先 · 数据不共享第三方</div>
      <p>
        自动记账偏好已开启时，将在具备原生能力后读取并解析收支信息（金额、时间、商户），自动生成账单。
        当前 Web 版仅保存渠道偏好，实际监听需 Phase 4 原生能力。
      </p>
      <SettingsToggleRow
        :model-value="autoAccounting.enabled"
        description="关闭后不再累计自动记账天数偏好"
        title="启用自动记账偏好"
        @update:model-value="store.setAutoAccountingEnabled"
      />
    </section>

    <p class="section-label">来源</p>
    <section class="list-card">
      <div v-if="loading" class="empty">加载中…</div>
      <SettingsToggleRow
        v-for="channel in AUTO_ACCOUNTING_CHANNELS"
        :key="channel.id"
        :description="channel.description"
        :model-value="autoAccounting.channels[channel.id]"
        :title="channel.label"
        @update:model-value="(value) => store.setAutoAccountingChannel(channel.id, value)"
      />
    </section>
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 12px;
}

.hero-card,
.list-card {
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

.hero-card {
  display: grid;
  gap: 10px;
  padding: 20px 16px 8px;
  text-align: center;
}

.hero-card > span {
  color: var(--muted);
  font-size: 0.78rem;
}

.hero-card strong {
  color: var(--primary);
  font-size: 2.6rem;
  letter-spacing: -0.04em;
}

.hero-card strong small {
  margin-left: 4px;
  color: var(--text);
  font-size: 0.95rem;
}

.badge {
  justify-self: center;
  padding: 5px 10px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.62rem;
  font-weight: 700;
}

.hero-card p {
  margin: 0;
  color: var(--muted);
  font-size: 0.66rem;
  line-height: 1.6;
  text-align: left;
}

.section-label {
  margin: 4px 0 0;
  padding: 0 6px;
  color: var(--muted);
  font-size: 0.62rem;
  font-weight: 700;
}

.list-card {
  overflow: hidden;
}

.empty {
  padding: 16px;
  color: var(--muted);
  font-size: 0.7rem;
  text-align: center;
}
</style>
