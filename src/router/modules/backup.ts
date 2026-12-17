import type { RouteRecordRaw } from 'vue-router'

export const backupRoute: RouteRecordRaw = {
  path: '/settings/backup',
  name: 'Backup',
  component: () => import('../../modules/backup/views/BackupIndex.vue'),
  meta: {
    title: '备份与恢复',
    showBack: true,
    backTo: '/settings',
    backLabel: '设置',
  },
}
