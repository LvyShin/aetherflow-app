import type { TransactionView } from '../../transactions/models/transaction'

export type VehicleType = 'ICE' | 'EV' | 'PHEV' | 'MOTO' | 'EBIKE'
export type FuelUnit = 'L' | 'kWh'
export type VehicleSubView = 'COST' | 'MAINT'
export type VehiclePeriodMode = 'MONTH' | 'YEAR' | 'ALL'

export interface VehicleEntity {
  id: string
  name: string
  vehicleType: VehicleType
  licensePlate: string
  vinLastFour: string
  initialMileage: number
  currentMileage: number
  fuelUnit: FuelUnit
  createdAt: number
  updatedAt: number
  version: number
}

export interface VehicleDraft {
  name: string
  vehicleType: VehicleType
  licensePlate: string
  vinLastFour: string
  initialMileage: number
  currentMileage: number
  fuelUnit: FuelUnit
}

export interface FuelLogEntity {
  id: string
  vehicleId: string
  remark?: string
  transactionId: string | null
  fuelDate: number
  odometer: number
  /** 加注量：升或度 */
  volume: number
  /** 单价，单位：分 / 升或度 */
  unitPrice: number
  /** 总花费，单位：分 */
  totalAmount: number
  fuelGrade: string
  isFull: boolean
  createdAt: number
  updatedAt: number
  version: number
}

export interface FuelLogDraft {
  vehicleId: string
  remark?: string
  fuelDate: number
  odometer: number
  volume: number
  unitPrice: number
  totalAmount: number
  fuelGrade: string
  isFull: boolean
  transactionId?: string | null
}

export interface MaintenanceLogEntity {
  id: string
  vehicleId: string
  remark?: string
  transactionId?: string | null
  serviceDate: string
  mileage: number
  serviceShop: string
  itemsSummary: string
  /** 维保花费，单位：分 */
  cost: number
  nextServiceMileage: number | null
  createdAt: number
  updatedAt: number
  version: number
}

export interface MaintenanceLogDraft {
  vehicleId: string
  remark?: string
  transactionId?: string | null
  serviceDate: string
  mileage: number
  serviceShop: string
  itemsSummary: string
  cost: number
  nextServiceMileage?: number | null
}

export interface VehicleCostSummary {
  /** 按原流水 ID 编辑，不复制已关联补能、维保的流水。 */
  expenses: TransactionView[]
  expenseYears: number[]
  totalCost: number
  expenseCount: number
  fuelCost: number
  fuelVolume: number
  averageConsumption: number | null
  ranks: Array<{ label: string; amount: number; count: number }>
  /** 按载具汇总；单车模式下通常仅一项 */
  vehicleRanks: Array<{ vehicleId: string; label: string; amount: number; count: number }>
  yearCompare: Array<{ year: number; amount: number }>
}
