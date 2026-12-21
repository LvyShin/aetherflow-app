<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatCentsPlain } from '../../../shared/utils/money'
import type { ReportTrendPoint } from '../models/report'
import { buildTrendAxis } from '../services/trend_axis'

type ChartPoint = ReportTrendPoint & { completed?: number }

const props = defineProps<{
  points: ChartPoint[]
  accent?: 'expense' | 'income'
  title?: string
  segments?: { completed: string; outstanding: string }
  privacyMode?: boolean
}>()

const selected = ref<ChartPoint>()
const peak = computed(() => props.points.reduce<ChartPoint | undefined>(
  (best, point) => !best || point.amount > best.amount ? point : best, undefined,
))
const current = computed(() => selected.value ?? peak.value)
const axis = computed(() => buildTrendAxis(peak.value?.amount ?? 0))
const flowLabel = computed(() => props.accent === 'income' ? '收入' : '支出')
const heading = computed(() => props.title ?? `${flowLabel.value}走势`)
const amountText = (amount: number) => props.privacyMode ? '****' : formatCentsPlain(amount)
const plot = ref<HTMLElement>()
const scrollable = ref(false)
let observer: ResizeObserver | undefined

function layoutPlot(): void {
  const container = plot.value
  if (!container?.clientWidth) return
  // 按最长金额计算可容纳的完整列数，防止首尾金额在小屏上被截断。
  const labels = Array.from(container.querySelectorAll('b'))
  const minimum = Math.max(44, ...labels.map(label => label.offsetWidth + 12))
  const visible = Math.max(1, Math.min(labels.length, Math.floor(container.clientWidth / minimum)))
  container.style.setProperty('--column-width', `${container.clientWidth / visible}px`)
  scrollable.value = labels.length > visible
  // 优先让最近有收支的日期可见，避免月初或月末连续空白柱遮住有效数据。
  const bars = container.querySelectorAll<HTMLElement>('.has-amount')
  const last = container.querySelector<HTMLElement>('[aria-pressed="true"]') ?? bars[bars.length - 1]
  container.scrollLeft = last ? last.offsetLeft + last.offsetWidth - container.clientWidth : 0
}

onMounted(() => {
  if (!plot.value) return
  observer = new ResizeObserver(layoutPlot)
  observer.observe(plot.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.points, () => { selected.value = undefined })
watch([() => props.points, () => props.privacyMode], layoutPlot, { flush: 'post' })

function pointLabel(point: ReportTrendPoint): string {
  return /^\d+$/.test(point.label) ? `${point.label}日` : point.label
}

function pointDescription(point: ChartPoint): string {
  const total = `${pointLabel(point)}，${props.segments ? '合计' : flowLabel.value} ${amountText(point.amount)} 元`
  if (!props.segments) return total
  const completed = point.completed ?? 0
  return `${total}，${props.segments.completed} ${amountText(completed)} 元，${props.segments.outstanding} ${amountText(point.amount - completed)} 元`
}
</script>

<template>
  <section class="trend-card">
    <header>
      <strong>{{ heading }}</strong>
      <span v-if="current" aria-live="polite">
        {{ selected ? '选中' : '峰值' }} ¥{{ amountText(current.amount) }} · {{ pointLabel(current) }}
      </span>
    </header>
    <div v-if="segments && current" class="legend" aria-live="polite">
      <span>{{ segments.completed }} ¥{{ amountText(current.completed ?? 0) }}</span>
      <span>{{ segments.outstanding }} ¥{{ amountText(current.amount - (current.completed ?? 0)) }}</span>
    </div>
    <div class="axis-caption">
      <span>{{ segments ? '金额（元）· 点按柱条查看分项' : `${flowLabel}金额（元）` }}</span>
      <span v-if="scrollable">左右滑动查看更多</span>
    </div>
    <div class="chart">
      <div class="axis" aria-hidden="true">
        <span v-for="tick in axis.ticks" :key="tick">{{ privacyMode ? '' : tick }}</span>
      </div>
      <div ref="plot" class="plot" role="group" :aria-label="`${heading}柱状图`">
        <div class="bars" :class="accent" :style="{ '--step': `${100 / (axis.ticks.length - 1)}%` }">
          <button
            v-for="point in points"
            :key="point.key"
            type="button"
            :class="{ 'has-amount': point.amount > 0 }"
            :aria-label="pointDescription(point)"
            :aria-pressed="selected?.key === point.key"
            @click="selected = selected?.key === point.key ? undefined : point"
          >
            <b>¥{{ amountText(point.amount) }}</b>
            <i :style="{ height: `${point.amount / axis.max * 100}%` }">
              <span v-if="segments && point.amount" :style="{ height: `${(point.completed ?? 0) / point.amount * 100}%` }" />
            </i>
            <small>{{ pointLabel(point) }}</small>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.trend-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background: var(--surface);
}

header, .axis-caption {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

header strong {
  font-size: 0.86rem;
}

header span, .axis-caption {
  color: var(--muted);
  font-size: 0.64rem;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: .72rem;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.legend span::before {
  content: '';
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 5px;
  border-radius: 3px;
  background: var(--primary);
}
.legend span:first-child::before, .bars i span { background: var(--income); }

.chart {
  --plot-height: 144px;
  --label-space: 24px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  font-size: 0.64rem;
  font-variant-numeric: tabular-nums;
}

.axis {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: var(--plot-height);
  margin-top: var(--label-space);
  padding-right: 7px;
  border-right: 1px solid var(--line);
  color: var(--muted-strong);
  line-height: 0;
  text-align: right;
}

.plot {
  position: relative;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  padding: var(--label-space) 0 26px;
  scrollbar-width: thin;
}

.bars {
  --bar-color: var(--primary);
  display: flex;
  width: max-content;
  min-width: 100%;
  height: var(--plot-height);
  box-shadow: 0 1px var(--line);
  background: repeating-linear-gradient(var(--line) 0 1px, transparent 1px var(--step));
}

.bars.income { --bar-color: var(--income); }

.bars button {
  position: relative;
  display: flex;
  flex: 0 0 var(--column-width, auto);
  scroll-snap-align: start;
  flex-direction: column;
  min-width: 44px;
  align-items: center;
  justify-content: flex-end;
  border: 0;
  padding: 0 5px;
  background: transparent;
  cursor: pointer;
}

.bars b {
  flex: none;
  margin-bottom: 4px;
  font-weight: 600;
  white-space: nowrap;
  color: var(--muted);
}

.bars .has-amount b { color: var(--text); }

.bars i {
  display: flex;
  align-items: flex-end;
  overflow: hidden;
  flex: none;
  width: min(70%, 26px);
  border-radius: 5px 5px 0 0;
  background: var(--bar-color);
}
.bars i span { width: 100%; }

.bars button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--bar-color) 14%, transparent);
}

.bars small {
  position: absolute;
  top: calc(100% + 6px);
  color: var(--muted-strong);
  white-space: nowrap;
  font-size: 0.63rem;
}
</style>
