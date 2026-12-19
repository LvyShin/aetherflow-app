import { createRouter, createWebHistory } from 'vue-router'
import { backupRoute } from './modules/backup'
import { billImportRoute } from './modules/bill_import'
import { categoriesRoute } from './modules/categories'
import { personalRoutes, reportsRoute } from './modules/reports'
import { settingsRoute } from './modules/settings'
import {
  autoAccountingRoute,
  featuresRoute,
  notificationsRoute,
} from './modules/settings_extra'
import { transactionSearchRoute, transactionsRoute } from './modules/transactions'
import { vehicleRoute } from './modules/vehicle'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/transactions' },
    transactionsRoute,
    transactionSearchRoute,
    reportsRoute,
    ...personalRoutes,
    vehicleRoute,
    settingsRoute,
    billImportRoute,
    backupRoute,
    categoriesRoute,
    autoAccountingRoute,
    notificationsRoute,
    featuresRoute,
    { path: '/:pathMatch(.*)*', redirect: '/transactions' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
