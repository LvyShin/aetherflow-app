import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { bootstrapNativeShell } from './shared/platform/native_bootstrap'
import { initializeTheme } from './shared/platform/appearance'
import './styles/index.css'

const stopTheme = initializeTheme()
if (import.meta.hot) import.meta.hot.dispose(stopTheme)
void bootstrapNativeShell()

createApp(App).use(createPinia()).use(router).mount('#app')
