<script setup lang="ts">
defineProps<{ saving: boolean }>()
const emit = defineEmits<{ press: [key: string]; save: [] }>()
</script>

<template>
  <div class="keypad" aria-label="金额键盘">
    <button type="button" @click="emit('press', '1')">1</button>
    <button type="button" @click="emit('press', '2')">2</button>
    <button type="button" @click="emit('press', '3')">3</button>
    <button class="keypad-secondary" type="button" @click="emit('press', 'del')">⌫</button>

    <button type="button" @click="emit('press', '4')">4</button>
    <button type="button" @click="emit('press', '5')">5</button>
    <button type="button" @click="emit('press', '6')">6</button>
    <button class="keypad-secondary" type="button" @click="emit('press', 'clear')">清空</button>

    <button type="button" @click="emit('press', '7')">7</button>
    <button type="button" @click="emit('press', '8')">8</button>
    <button type="button" @click="emit('press', '9')">9</button>
    <button class="save-key" type="button" :disabled="saving" @click="emit('save')">
      {{ saving ? '保存中' : '保存' }}
    </button>

    <button type="button" @click="emit('press', '0')">0</button>
    <button type="button" @click="emit('press', '.')">.</button>
    <button type="button" @click="emit('press', '00')">00</button>
  </div>
</template>

<style scoped>
.keypad {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 4px;
}

button {
  min-height: 44px;
  border: 0;
  border-radius: 12px;
  background: var(--surface-soft);
  color: var(--text);
  cursor: pointer;
  font-size: 1.05rem;
  font-weight: 750;
}

button:active {
  transform: translateY(1px);
  filter: brightness(0.97);
}

.keypad-secondary {
  color: var(--muted-strong);
  font-size: 0.72rem;
  font-weight: 800;
}

.save-key {
  grid-row: span 2;
  background: var(--primary);
  color: white;
  box-shadow: 0 8px 18px rgba(56, 85, 224, 0.28);
  font-size: 0.86rem;
  font-weight: 850;
}

.save-key:disabled {
  opacity: 0.7;
  cursor: wait;
}
</style>
