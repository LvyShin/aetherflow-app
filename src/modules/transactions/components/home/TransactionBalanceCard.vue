<script setup lang="ts">
import AppIcon from '../../../../shared/components/AppIcon.vue'
import { balanceBackground } from '../../../../shared/platform/balance_background'

defineProps<{
  todayExpense: string
  monthExpense: string
  monthIncome: string
  monthBalance: string
  balanceNegative: boolean
  privacyMode: boolean
}>()

const emit = defineEmits<{ togglePrivacy: [] }>()
</script>

<template>
  <section class="asset-card" :class="{ 'with-image': balanceBackground }" aria-label="本月资产概览">
    <img v-if="balanceBackground" :src="balanceBackground" class="card-image" alt="" />
    <div class="asset-card-head">
      <div>
        <span class="asset-eyebrow">今日支出 (元)</span>
        <strong class="asset-today">¥{{ todayExpense }}</strong>
      </div>
      <button class="privacy-button" :aria-label="privacyMode ? '显示金额' : '隐藏金额'" @click="emit('togglePrivacy')">
        <AppIcon :name="privacyMode ? 'eye-off' : 'eye'" />
      </button>
    </div>
    <div class="asset-summary-grid">
      <div>
        <span>本月支出</span>
        <strong>¥{{ monthExpense }}</strong>
      </div>
      <div>
        <span>本月收入</span>
        <strong>¥{{ monthIncome }}</strong>
      </div>
    </div>
    <div class="asset-balance">
      <span>本月结余</span>
      <strong :class="{ negative: balanceNegative }">{{ balanceNegative ? '-' : '+' }}¥{{ monthBalance }}</strong>
    </div>
  </section>
</template>

<style scoped>
.asset-card {
  position: relative;
  overflow: hidden;
  margin: 4px 0 4px 0;
  padding: 20px;
  border: 1px solid rgba(225, 184, 104, 0.3);
  border-radius: 26px;
  background:
    radial-gradient(circle at 96% 5%, rgba(255, 255, 255, 0.72), transparent 32%),
    linear-gradient(135deg, #fff8e9 0%, #ffedca 100%);
  box-shadow: 0 12px 30px rgba(163, 119, 42, 0.08);
  color: #342718;
}

.asset-card::after {
  position: absolute;
  width: 150px;
  height: 150px;
  right: -52px;
  bottom: -82px;
  border: 1px solid rgba(150, 103, 31, 0.12);
  border-radius: 50%;
  content: "";
}

.asset-card-head,
.asset-balance {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.asset-eyebrow {
  display: block;
  color: #89672f;
  font-size: 0.72rem;
  font-weight: 650;
}

.asset-today {
  display: block;
  margin-top: 4px;
  font-size: 1.85rem;
  letter-spacing: -0.04em;
}

.privacy-button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.58);
  color: #775a2b;
  cursor: pointer;
}

.asset-summary-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 18px;
}

.asset-summary-grid div {
  display: grid;
  gap: 4px;
}

.asset-summary-grid span,
.asset-balance span {
  color: #8d6b33;
  font-size: 0.7rem;
  font-weight: 600;
}

.asset-summary-grid strong {
  font-size: 0.98rem;
  font-weight: 800;
}

.asset-balance {
  position: relative;
  z-index: 1;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid rgba(112, 78, 25, 0.12);
  font-size: 0.78rem;
}

.asset-balance strong {
  color: #197a5d;
}

.asset-balance strong.negative {
  color: #c8504f;
}

:root[data-theme='dark'] .asset-card:not(.with-image) {
  border-color: #493a21;
  background:
    radial-gradient(circle at 96% 5%, rgba(255, 255, 255, 0.08), transparent 32%),
    linear-gradient(135deg, #3b2e17 0%, #2a210f 100%);
  color: #fff0d3;
}

:root[data-theme='dark'] .asset-card:not(.with-image) :is(.asset-eyebrow, .asset-summary-grid span, .asset-balance span) {
  color: #c6a66b;
}

:root[data-theme='dark'] .asset-card:not(.with-image) .asset-balance strong { color: #72dbb4; }
:root[data-theme='dark'] .asset-card:not(.with-image) .asset-balance strong.negative { color: var(--danger); }

:root[data-theme='dark'] .asset-card:not(.with-image) .privacy-button {
  background: rgba(255, 255, 255, 0.08);
  color: #e7c993;
}

.asset-card.with-image {
  isolation: isolate;
  border-color: transparent;
  color: white;
  background: #101828;
}

.card-image {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.38;
  pointer-events: none;
}

.with-image::after { display: none; }
.with-image .asset-eyebrow,
.with-image .asset-summary-grid span,
.with-image .asset-balance span,
.with-image .privacy-button { color: white; }
.with-image .privacy-button { background: rgb(0 0 0 / 24%); }
.with-image .asset-balance { border-color: rgb(255 255 255 / 32%); }
.with-image .asset-balance strong {
  padding: 3px 8px;
  border-radius: 8px;
  background: rgb(0 0 0 / 44%);
  color: #98ffdc;
}
.with-image .asset-balance strong.negative { color: #ffbaba; }
</style>
