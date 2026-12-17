<script setup lang="ts">
defineProps<{
  title: string
  description?: string
  modelValue: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()
</script>

<template>
  <label class="toggle-row" :class="{ disabled }">
    <span class="copy">
      <strong>{{ title }}</strong>
      <small v-if="description">{{ description }}</small>
    </span>
    <input
      type="checkbox"
      :checked="modelValue"
      :disabled="disabled"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
  </label>
</template>

<style scoped>
.toggle-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}

.toggle-row:last-child {
  border-bottom: 0;
}

.toggle-row.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}

strong {
  font-size: 0.78rem;
}

small {
  color: var(--muted);
  font-size: 0.62rem;
  line-height: 1.45;
}

input {
  width: 18px;
  height: 18px;
  accent-color: var(--primary);
}
</style>
