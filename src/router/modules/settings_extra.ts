import type { RouteRecordRaw } from 'vue-router'

export const autoAccountingRoute: RouteRecordRaw = {
  path: '/settings/auto-accounting',
  name: 'AutoAccounting',
  component: () => import('../../modules/settings/views/AutoAccountingView.vue'),
  meta: {
    title: '自动记账设置',
    showBack: true,
    backTo: '/settings',
    backLabel: '设置',
  },
}

export const notificationsRoute: RouteRecordRaw = {
  path: '/settings/notifications',
  name: 'Notifications',
  component: () => import('../../modules/settings/views/NotificationsView.vue'),
  meta: {
    title: '记账通知',
    showBack: true,
    backTo: '/settings',
    backLabel: '设置',
  },
}

export const featuresRoute: RouteRecordRaw = {
  path: '/settings/features',
  name: 'Features',
  component: () => import('../../modules/settings/views/FeaturesView.vue'),
  meta: {
    title: '功能管理',
    showBack: true,
    backTo: '/settings',
    backLabel: '设置',
  },
}
