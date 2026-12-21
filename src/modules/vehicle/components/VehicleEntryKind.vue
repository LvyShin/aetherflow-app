<script setup lang="ts">
const categoryId = defineModel<string>({ required: true })
defineProps<{
  label: string
  options: Array<{ id: string; label: string }>
  editing?: boolean
}>()
</script>

<template>
  <label class="kind">
    {{ label }} ⇄
    <select v-model="categoryId" aria-label="费用类型">
      <option v-if="!editing" value="">补能（加油 / 充电）</option>
      <option v-for="item in options" :key="item.id" :value="item.id">
        {{ item.label }}{{ !editing && ['燃油费', '充电费'].includes(item.label) ? '（仅金额）' : '' }}
      </option>
    </select>
  </label>
</template>

<style scoped>
.kind {
  position: relative;
  max-width: 52%;
  margin-left: -18px;
  padding: 12px 16px 12px 18px;
  border-radius: 0 24px 24px 0;
  background: var(--primary);
  color: white;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.kind select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.kind:focus-within { outline: 2px solid var(--text); }
</style>
