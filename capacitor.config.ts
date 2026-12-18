import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.aetherflow.wallet',
  appName: '以太记账',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#f4f6f9',
    },
    StatusBar: {
      style: 'DEFAULT',
    },
    LocalNotifications: {
      iconColor: '#2F6BFF',
    },
  },
}

export default config
