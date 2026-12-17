import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Capacitor 以 file/https 加载本地资源，需相对路径
  base: './',
  server: {
    host: '127.0.0.1',
    port: 4173,
  },
})
