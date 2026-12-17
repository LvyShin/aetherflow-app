import type { RouteRecordRaw } from 'vue-router'

export const categoriesRoute: RouteRecordRaw = {
  path: '/settings/categories',
  name: 'Categories',
  component: () => import('../../modules/categories/views/CategoryIndex.vue'),
  meta: {
    title: '记账分类管理',
    showBack: true,
    backTo: '/settings',
    backLabel: '设置',
  },
}
