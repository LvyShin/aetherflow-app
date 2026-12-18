import { yuanToCents } from '../../../shared/utils/money'
import { buildCategoryId } from '../../categories/constants/default_categories'
import { guessBillCategory } from '../../categories/services/category_guesser'
import type { AccountEntity } from '../../accounts/models/account'
import type { TransactionDraft } from '../../transactions/models/transaction'
import type { VehicleEntity } from '../../vehicle/models/vehicle'
import type { AiAction } from './ai_actions'

export function matchVehicleByName(
  vehicles: VehicleEntity[],
  vehicleName: string,
): VehicleEntity | null {
  const exact = vehicles.find((item) => item.name === vehicleName)
  if (exact) return exact
  const fuzzy = vehicles.find(
    (item) => item.name.includes(vehicleName) || vehicleName.includes(item.name),
  )
  return fuzzy ?? null
}

export function matchAccountByName(
  accounts: AccountEntity[],
  accountName?: string,
): AccountEntity {
  if (accountName) {
    const matched = accounts.find(
      (item) => item.name === accountName || item.name.includes(accountName),
    )
    if (matched) return matched
  }
  return accounts[0] ?? { id: 'account:wechat', name: '微信支付', type: 'WECHAT', sortOrder: 0 }
}

export function parseAiDateToTimestamp(dateText: string | undefined, fallback = Date.now()): number {
  if (!dateText) return fallback
  const normalized = dateText.includes('T') ? dateText : `${dateText}T12:00:00`
  const value = new Date(normalized).getTime()
  return Number.isFinite(value) ? value : fallback
}

export function parseAiDateToDay(dateText: string | undefined): string {
  if (dateText && /^\d{4}-\d{2}-\d{2}/.test(dateText)) {
    return dateText.slice(0, 10)
  }
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function buildTransactionDraftFromAction(
  action: Extract<AiAction, { type: 'create_transaction' }>,
  accounts: AccountEntity[],
): TransactionDraft {
  const account = matchAccountByName(accounts, action.accountName)
  const guess = guessBillCategory(
    `${action.merchant} ${action.remark ?? ''}`,
    action.flowType,
  )
  return {
    accountId: account.id,
    categoryId: guess.categoryId,
    amount: yuanToCents(action.amountYuan),
    flowType: action.flowType,
    transactedAt: parseAiDateToTimestamp(action.date),
    merchant: action.merchant,
    remark: action.remark ?? '',
    sourceTag: 'AI记账',
  }
}

export function buildFuelPayloadFromAction(
  action: Extract<AiAction, { type: 'create_fuel_log' }>,
  vehicle: VehicleEntity,
): {
  fuelDate: number
  odometer: number
  volume: number
  unitPrice: number
  totalAmount: number
  fuelGrade: string
  isFull: boolean
  expenseDraft: TransactionDraft | null
} {
  const totalAmount = yuanToCents(action.totalYuan)
  let unitPriceYuan = action.unitPriceYuan ?? 0
  let volume = action.volume ?? 0

  if (unitPriceYuan <= 0 && volume > 0) {
    unitPriceYuan = action.totalYuan / volume
  }
  if (volume <= 0 && unitPriceYuan > 0) {
    volume = action.totalYuan / unitPriceYuan
  }
  if (unitPriceYuan <= 0) unitPriceYuan = 8
  if (volume <= 0) volume = action.totalYuan / unitPriceYuan

  const fuelGrade =
    action.fuelGrade?.trim() ||
    (vehicle.vehicleType === 'EV' || vehicle.vehicleType === 'PHEV' ? '快充' : '95#')

  const expenseDraft: TransactionDraft | null = action.linkExpense
    ? {
        accountId: 'account:bank',
        categoryId: buildCategoryId('EXPENSE', 'transport', '0'),
        amount: totalAmount,
        flowType: 'EXPENSE',
        transactedAt: parseAiDateToTimestamp(action.date),
        merchant: `${vehicle.name}补能`,
        remark: `AI加油 · ${fuelGrade}`,
        sourceTag: 'AI加油',
        isVehicleExpense: true,
        vehicleId: vehicle.id,
      }
    : null

  return {
    fuelDate: parseAiDateToTimestamp(action.date),
    odometer: Math.round(action.odometer ?? vehicle.currentMileage),
    volume: Math.round(volume * 100) / 100,
    unitPrice: yuanToCents(unitPriceYuan),
    totalAmount,
    fuelGrade,
    isFull: action.isFull ?? true,
    expenseDraft,
  }
}

export function buildMaintenancePayloadFromAction(
  action: Extract<AiAction, { type: 'create_maintenance_log' }>,
  vehicle: VehicleEntity,
): {
  serviceDate: string
  mileage: number
  serviceShop: string
  itemsSummary: string
  cost: number
  nextServiceMileage: number
  expenseDraft: TransactionDraft | null
} {
  const mileage = Math.round(action.mileage ?? vehicle.currentMileage)
  const cost = action.costYuan != null ? yuanToCents(action.costYuan) : 0
  const expenseDraft: TransactionDraft | null =
    action.linkExpense && cost > 0
      ? {
          accountId: 'account:bank',
          categoryId: buildCategoryId('EXPENSE', 'transport', '4'),
          amount: cost,
          flowType: 'EXPENSE',
          transactedAt: parseAiDateToTimestamp(action.serviceDate),
          merchant: action.serviceShop?.trim() || `${vehicle.name}维保`,
          remark: action.itemsSummary,
          sourceTag: 'AI保养',
          isVehicleExpense: true,
          vehicleId: vehicle.id,
        }
      : null

  return {
    serviceDate: parseAiDateToDay(action.serviceDate),
    mileage,
    serviceShop: action.serviceShop?.trim() || '未填写门店',
    itemsSummary: action.itemsSummary,
    cost,
    nextServiceMileage: Math.round(action.nextServiceMileage ?? mileage + 5000),
    expenseDraft,
  }
}
