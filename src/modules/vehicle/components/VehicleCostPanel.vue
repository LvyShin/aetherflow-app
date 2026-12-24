<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TransactionView } from '../../transactions/models/transaction'
import { expenseLabel } from '../services/vehicle_expense'
import { formatCents, formatCentsPlain } from '../../../shared/utils/money'
import type { FuelLogEntity, VehicleCostSummary, VehiclePeriodMode } from '../models/vehicle'
import VehicleSharePanel from './VehicleSharePanel.vue'

const props = defineProps<{
  periodMode: VehiclePeriodMode
  selectedYear: number
  selectedMonth: number
  years: number[]
  summary: VehicleCostSummary
  fuelUnitLabel: string
  fuelLogs: FuelLogEntity[]
  isGlobalScope: boolean
  vehicleNames: Record<string, string>
  vehicleFuelUnits?: Record<string, string>
}>()

const emit = defineEmits<{
  'update:periodMode': [mode: VehiclePeriodMode]
  'update:selectedYear': [year: number]
  'update:selectedMonth': [month: number]
  selectExpense: [expense: TransactionView]
  addFuel: []
  bindBills: []
  selectFuel: [log: FuelLogEntity]
}>()

type CostRecord = {
  id: string
  at: number
  title: string
  day: string
  icon: string
  amount: number
  hint: string
  expense?: TransactionView
  fuel?: FuelLogEntity
}

const pageSize = 10
const visibleCount = ref(pageSize)
watch(() => [props.summary.expenses, props.fuelLogs], () => { visibleCount.value = pageSize })

function monthDay(timestamp: number): string {
  const date = new Date(timestamp)
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthLabel(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}年${date.getMonth() + 1}月`
}

const costRecords = computed<CostRecord[]>(() => {
  const expenses = props.summary.expenses.map((row) => ({
    id: `expense:${row.id}`,
    at: row.transactedAt,
    title: expenseLabel(row.subcategoryName),
    day: monthDay(row.transactedAt),
    icon: row.categoryIcon || '🚗',
    amount: row.amount,
    hint: [
      props.isGlobalScope ? (props.vehicleNames[row.vehicleId ?? ''] || '未关联载具') : '',
      row.merchant !== expenseLabel(row.subcategoryName) ? row.merchant : '',
    ].filter(Boolean).join(' · '),
    expense: row,
  }))
  const fuels = props.fuelLogs.map((log) => ({
    id: `fuel:${log.id}`,
    at: log.fuelDate,
    title: unitLabel(log.vehicleId) === 'kWh' ? '充电费' : '燃油费',
    day: monthDay(log.fuelDate),
    icon: unitLabel(log.vehicleId) === 'kWh' ? '⚡' : '⛽',
    amount: log.totalAmount,
    hint: [
      props.isGlobalScope ? vehicleLabel(log.vehicleId) : '',
      `${log.odometer.toLocaleString('zh-CN')} 公里`,
    ].filter(Boolean).join(' · '),
    fuel: log,
  }))
  return [...expenses, ...fuels].sort((left, right) => right.at - left.at)
})

const visibleRecords = computed(() => costRecords.value.slice(0, visibleCount.value))
const recordGroups = computed(() => {
  const groups: Array<{ key: string; label: string; items: CostRecord[] }> = []
  for (const item of visibleRecords.value) {
    const key = monthLabel(item.at)
    const current = groups[groups.length - 1]
    if (current?.key === key) current.items.push(item)
    else groups.push({ key, label: key, items: [item] })
  }
  return groups
})

const maxYearAmount = computed(() =>
  Math.max(...props.summary.yearCompare.map((item) => item.amount), 1),
)

function vehicleLabel(vehicleId: string): string {
  return props.vehicleNames[vehicleId] ?? '未知载具'
}

function unitLabel(vehicleId: string): string {
  return props.vehicleFuelUnits?.[vehicleId] ?? props.fuelUnitLabel
}

function selectYear(event: Event): void {
  emit('update:selectedYear', Number((event.target as HTMLSelectElement).value))
}

function selectMonth(event: Event): void {
  emit('update:selectedMonth', Number((event.target as HTMLSelectElement).value))
}
</script>

<template>
  <div class="cost-panel">
    <div class="period-row">
      <div class="period-tabs">
        <button
          type="button"
          :class="{ active: periodMode === 'MONTH' }"
          @click="emit('update:periodMode', 'MONTH')"
        >
          按月统计
        </button>
        <button
          type="button"
          :class="{ active: periodMode === 'YEAR' }"
          @click="emit('update:periodMode', 'YEAR')"
        >
          按年统计
        </button>
        <button
          type="button"
          :class="{ active: periodMode === 'ALL' }"
          @click="emit('update:periodMode', 'ALL')"
        >
          所有记账
        </button>
      </div>
      <select
        v-if="periodMode === 'MONTH'"
        aria-label="统计月份"
        :value="selectedMonth"
        @change="selectMonth"
      >
        <option v-for="month in 12" :key="month" :value="month - 1">{{ month }}月</option>
      </select>
      <select
        v-if="periodMode !== 'ALL'"
        aria-label="统计年份"
        :value="selectedYear"
        @change="selectYear"
      >
        <option v-for="year in years" :key="year" :value="year">{{ year }}年</option>
      </select>
    </div>

    <section class="total-card">
      <span>{{ isGlobalScope ? '全部载具合计 (元)' : '合计花费 (元)' }}</span>
      <strong>¥{{ formatCents(summary.totalCost) }}</strong>
      <small>共有 {{ summary.expenseCount }} 笔支出</small>
    </section>

    <VehicleSharePanel
      v-if="isGlobalScope && summary.vehicleRanks.length > 1"
      :items="summary.vehicleRanks"
      :total-cost="summary.totalCost"
    />

    <section class="fuel-card">
      <header>
        <strong>{{ isGlobalScope ? '补能耗费汇总' : '油耗 / 电耗统计' }}</strong>
      </header>
      <div class="kpi-grid" :class="{ dual: isGlobalScope }">
        <div>
          <b>{{ formatCentsPlain(summary.fuelCost) }}</b>
          <span>累计能耗费(元)</span>
        </div>
        <div v-if="!isGlobalScope">
          <b>{{ summary.fuelVolume.toFixed(2) }}</b>
          <span>累计加注({{ fuelUnitLabel }})</span>
        </div>
        <div v-if="!isGlobalScope">
          <b class="accent">{{ summary.averageConsumption ?? '--' }}</b>
          <span>平均能耗({{ fuelUnitLabel }}/百公里)</span>
        </div>
        <div v-else>
          <b>{{ summary.expenseCount }}</b>
          <span>本周期记账笔数</span>
        </div>
      </div>
    </section>

    <section class="rank-card">
      <header>
        <strong>费用记录</strong>
        <div class="header-actions">
          <button type="button" @click="emit('bindBills')">关联账单</button>
          <button type="button" @click="emit('addFuel')">＋记一笔</button>
        </div>
      </header>
      <div v-if="costRecords.length === 0" class="empty">
        {{ periodMode === 'ALL' ? '暂无费用记录' : '本周期暂无费用记录，可切换年份或查看所有记账' }}
      </div>
      <section v-for="group in recordGroups" :key="group.key" class="month-group">
        <h3>{{ group.label }}</h3>
        <button
          v-for="item in group.items"
          :key="item.id"
          class="cost-row"
          type="button"
          @click="item.expense ? emit('selectExpense', item.expense) : item.fuel && emit('selectFuel', item.fuel)"
        >
          <span class="cost-icon">{{ item.icon }}</span>
          <span class="cost-main">
            <strong>{{ item.title }}</strong>
            <small>{{ item.day }}<template v-if="item.hint"> · {{ item.hint }}</template></small>
          </span>
          <b>¥{{ formatCents(item.amount) }}</b>
        </button>
      </section>
      <button v-if="costRecords.length > visibleCount" class="more" type="button" @click="visibleCount += pageSize">
        显示更多
      </button>
    </section>

    <section class="compare-card">
      <header>
        <strong>年度对比</strong>
      </header>
      <div class="bars">
        <div v-for="item in summary.yearCompare" :key="item.year" class="bar-col">
          <strong>¥{{ formatCents(item.amount) }}</strong>
          <div class="track">
            <i :style="{ height: `${Math.max((item.amount / maxYearAmount) * 100, 4)}%` }" />
          </div>
          <span>{{ item.year }}</span>
        </div>
      </div>
    </section>

    <VehicleSharePanel by-category :items="summary.ranks" :total-cost="summary.totalCost" />
  </div>
</template>

<style scoped>
.cost-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}

.period-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.period-tabs {
  display: flex;
  gap: 14px;
}

.period-tabs button {
  position: relative;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.period-tabs button.active {
  color: var(--primary);
}

.period-tabs button.active::after {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 28px;
  height: 2.5px;
  border-radius: 999px;
  background: var(--primary);
  transform: translateX(-50%);
  content: '';
}

select {
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 0.78rem;
  font-weight: 800;
}

.total-card {
  display: grid;
  gap: 8px;
  padding: 20px;
  border-radius: 24px;
  background: linear-gradient(135deg, #d9eafd 0%, #c9e0fa 100%);
  color: #0f1e36;
}

.total-card span,
.total-card small {
  font-size: 0.7rem;
  opacity: 0.8;
}

.total-card strong {
  font-size: 1.8rem;
  letter-spacing: -0.03em;
}

.fuel-card,
.rank-card,
.compare-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

header strong {
  font-size: 0.86rem;
}

.header-actions {
  display: flex;
  gap: 12px;
}

header button, .more {
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

header span,
.empty,
.kpi-grid span,
.bar-col span {
  color: var(--muted);
  font-size: 0.62rem;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  text-align: center;
}

.kpi-grid.dual {
  grid-template-columns: repeat(2, 1fr);
}

.kpi-grid b {
  display: block;
  margin-bottom: 4px;
  font-size: 1rem;
}

.kpi-grid b.accent {
  color: var(--primary);
}

.month-group {
  display: grid;
  gap: 0;
}

.month-group h3 {
  margin: 4px 0 8px;
  color: var(--muted-strong);
  font-size: 0.78rem;
  font-weight: 750;
}

.cost-row {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  gap: 11px;
  align-items: center;
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-top: 1px solid var(--line);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.cost-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--surface-soft);
  font-size: 1.2rem;
}

.cost-main {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.cost-main strong {
  overflow: hidden;
  font-size: 0.83rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cost-main small {
  color: var(--muted);
  font-size: 0.66rem;
}

.cost-row b {
  font-size: 0.85rem;
}

.empty {
  padding: 12px 0;
  text-align: center;
}

.bars {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  min-height: 160px;
}

.bar-col {
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: 8px;
  justify-items: center;
  min-height: 150px;
}

.bar-col strong {
  font-size: 0.54rem;
  color: var(--muted-strong);
  text-align: center;
  overflow-wrap: anywhere;
}

.track {
  display: flex;
  align-items: flex-end;
  width: 26px;
  height: 110px;
  overflow: hidden;
  border-radius: 10px;
  background: var(--surface-soft);
}

.track i {
  display: block;
  width: 100%;
  border-radius: 10px 10px 0 0;
  background: linear-gradient(180deg, #7b91ff, var(--primary));
}

:root[data-theme='dark'] .total-card {
  background: linear-gradient(135deg, #1a2a47 0%, #162238 100%);
  color: #f3f7ff;
}
</style>
