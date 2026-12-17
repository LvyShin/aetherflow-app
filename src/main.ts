import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { bootstrapNativeShell } from './shared/platform/native_bootstrap'
import './styles/index.css'

void bootstrapNativeShell()

createApp(App).use(createPinia()).use(router).mount('#app')
