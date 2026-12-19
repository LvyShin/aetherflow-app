import { formatCentsPlain } from '../../../shared/utils/money'
import { VEHICLE_TYPE_LABELS } from '../../vehicle/constants/default_vehicles'
import type {
  FuelLogEntity,
  MaintenanceLogEntity,
  VehicleEntity,
} from '../../vehicle/models/vehicle'
import { calculateAverageConsumption } from '../../vehicle/services/automotive_engine'
import { buildVehicleCostSummary } from '../../vehicle/services/vehicle_stats'
import type { TransactionView } from '../../transactions/models/transaction'

export interface VehicleAiVehicleSummary {
  id: string
  name: string
  typeLabel: string
  licensePlate: string
  currentMileage: number
  fuelUnit: string
  yearCostCents: number
  yearFuelCostCents: number
  yearFuelVolume: number
  averageConsumption: number | null
  latestFuelDate: string | null
  latestMaintDate: string | null
  latestMaintShop: string | null
  nextServiceMileage: number | null
  maintDue: boolean
  overdueKm: number
}

export interface VehicleAiSummary {
  vehicleCount: number
  yearTotalCostCents: number
  yearFuelCostCents: number
  vehicles: VehicleAiVehicleSummary[]
  dueMaintenance: Array<{ name: string; overdueKm: number; nextServiceMileage: number }>
  topCostVehicle: { name: string; amountCents: number } | null
}

export function summarizeVehiclesForAi(input: {
  vehicles: VehicleEntity[]
  fuelLogs: FuelLogEntity[]
  maintenanceLogs: MaintenanceLogEntity[]
  transactions: TransactionView[]
  year?: number
}): VehicleAiSummary {
  const year = input.year ?? new Date().getFullYear()
  const vehicleNames = Object.fromEntries(input.vehicles.map((item) => [item.id, item.name]))

  const global = buildVehicleCostSummary({
    transactions: input.transactions,
    fuelLogs: input.fuelLogs,
    maintenanceLogs: input.maintenanceLogs,
    vehicleId: null,
    vehicleNames,
    mode: 'YEAR',
    year,
  })

  const vehicles = input.vehicles.map((vehicle) => {
    const fuelLogs = input.fuelLogs.filter((log) => log.vehicleId === vehicle.id)
    const maintLogs = input.maintenanceLogs
      .filter((log) => log.vehicleId === vehicle.id)
      .sort((left, right) => right.serviceDate.localeCompare(left.serviceDate))
    const yearSummary = buildVehicleCostSummary({
      transactions: input.transactions,
      fuelLogs,
      maintenanceLogs: maintLogs,
      vehicleId: vehicle.id,
      vehicleNames,
      mode: 'YEAR',
      year,
    })
    const latestFuel = [...fuelLogs].sort((left, right) => right.fuelDate - left.fuelDate)[0]
    const latestMaint = maintLogs[0]
    const nextServiceMileage = latestMaint?.nextServiceMileage ?? null
    const overdueKm =
      nextServiceMileage != null ? vehicle.currentMileage - nextServiceMileage : 0
    const maintDue = nextServiceMileage != null && overdueKm >= 0

    return {
      id: vehicle.id,
      name: vehicle.name,
      typeLabel: VEHICLE_TYPE_LABELS[vehicle.vehicleType] ?? vehicle.vehicleType,
      licensePlate: vehicle.licensePlate || '未登记车牌',
      currentMileage: vehicle.currentMileage,
      fuelUnit: vehicle.fuelUnit,
      yearCostCents: yearSummary.totalCost,
      yearFuelCostCents: yearSummary.fuelCost,
      yearFuelVolume: yearSummary.fuelVolume,
      averageConsumption: calculateAverageConsumption(
        fuelLogs.map((log) => ({
          odometer: log.odometer,
          volume: log.volume,
          isFull: log.isFull,
        })),
      ),
      latestFuelDate: latestFuel
        ? new Date(latestFuel.fuelDate).toLocaleDateString('zh-CN')
        : null,
      latestMaintDate: latestMaint?.serviceDate ?? null,
      latestMaintShop: latestMaint?.serviceShop ?? null,
      nextServiceMileage,
      maintDue,
      overdueKm: Math.max(overdueKm, 0),
    }
  })

  const dueMaintenance = vehicles
    .filter((item) => item.maintDue && item.nextServiceMileage != null)
    .map((item) => ({
      name: item.name,
      overdueKm: item.overdueKm,
      nextServiceMileage: item.nextServiceMileage!,
    }))

  const top = [...vehicles].sort((left, right) => right.yearCostCents - left.yearCostCents)[0]

  return {
    vehicleCount: vehicles.length,
    yearTotalCostCents: global.totalCost,
    yearFuelCostCents: global.fuelCost,
    vehicles,
    dueMaintenance,
    topCostVehicle: top
      ? { name: top.name, amountCents: top.yearCostCents }
      : null,
  }
}

export function formatVehicleSummaryLines(summary: VehicleAiSummary, year: number): string[] {
  if (summary.vehicleCount === 0) {
    return ['车主档案：暂无载具。']
  }

  const lines = [
    `车主档案：共 ${summary.vehicleCount} 台载具；${year} 年合计花费 ¥${formatCentsPlain(summary.yearTotalCostCents)}，其中补能耗费 ¥${formatCentsPlain(summary.yearFuelCostCents)}。`,
  ]

  if (summary.topCostVehicle) {
    lines.push(
      `花费最高载具：${summary.topCostVehicle.name}（¥${formatCentsPlain(summary.topCostVehicle.amountCents)}）。`,
    )
  }

  for (const vehicle of summary.vehicles.slice(0, 6)) {
    const consumption =
      vehicle.averageConsumption == null
        ? '油耗/--'
        : `平均能耗 ${vehicle.averageConsumption}${vehicle.fuelUnit}/百公里`
    lines.push(
      [
        `${vehicle.name}（${vehicle.typeLabel} / ${vehicle.licensePlate}）`,
        `里程 ${vehicle.currentMileage} km`,
        `${year}年花费 ¥${formatCentsPlain(vehicle.yearCostCents)}`,
        `补能 ¥${formatCentsPlain(vehicle.yearFuelCostCents)} / ${vehicle.yearFuelVolume}${vehicle.fuelUnit}`,
        consumption,
        vehicle.latestMaintDate
          ? `最近维保 ${vehicle.latestMaintDate}${vehicle.latestMaintShop ? `@${vehicle.latestMaintShop}` : ''}`
          : '暂无维保',
        vehicle.nextServiceMileage != null
          ? `下次建议 ${vehicle.nextServiceMileage} km${vehicle.maintDue ? `（已超 ${vehicle.overdueKm} km）` : ''}`
          : '',
      ]
        .filter(Boolean)
        .join('；'),
    )
  }

  if (summary.dueMaintenance.length > 0) {
    lines.push(
      `维保到期提醒：${summary.dueMaintenance
        .map((item) => `${item.name} 已超建议里程 ${item.overdueKm} km`)
        .join('；')}。`,
    )
  }

  return lines
}
