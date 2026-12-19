import type { RouteRecordRaw } from 'vue-router'

export const reportsRoute: RouteRecordRaw = {
  path: '/reports',
  name: 'Reports',
  component: () => import('../../modules/reports/views/ReportIndex.vue'),
  meta: { title: '收支报表' },
}

const bookMeta = { showBack: true, backTo: '/reports', backLabel: '收支报表' }
export const personalRoutes: RouteRecordRaw[] = [
  {
    path: '/reports-gifts',
    name: 'GiftReport',
    component: () => import('../../modules/reports/views/PersonalReport.vue'),
    meta: { ...bookMeta, title: '人情随礼' },
    props: { loans: false },
  },
  {
    path: '/reports-loans',
    name: 'LoanReport',
    component: () => import('../../modules/reports/views/PersonalReport.vue'),
    meta: { ...bookMeta, title: '个人借贷' },
    props: { loans: true },
  },
]

// 使用平级查询参数，保证 Capacitor 相对资源路径在刷新详情后仍可加载。
export function reportYear(value: unknown): number | null {
  return typeof value === 'string' && /^[1-9]\d{3}$/.test(value) ? Number(value) : null
}
