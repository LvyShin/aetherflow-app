import type { RouteRecordRaw } from 'vue-router'

export const reportsRoute: RouteRecordRaw = {
  path: '/reports',
  name: 'Reports',
  component: () => import('../../modules/reports/views/ReportIndex.vue'),
  meta: { title: '收支报表' },
}

// 使用平级查询参数，保证 Capacitor 相对资源路径在刷新详情后仍可加载。
export function reportYear(value: unknown): number | null {
  return typeof value === 'string' && /^[1-9]\d{3}$/.test(value) ? Number(value) : null
}
