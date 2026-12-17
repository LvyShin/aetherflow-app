import type { VehicleEntity } from '../models/vehicle'

export const DEFAULT_VEHICLES: Array<Omit<VehicleEntity, 'createdAt' | 'updatedAt' | 'version'>> = [
  {
    id: 'vehicle:enclave',
    name: '昂科威 532T 前驱精英型',
    vehicleType: 'ICE',
    licensePlate: '贵A***Q0',
    vinLastFour: '2859',
    initialMileage: 52000,
    currentMileage: 57267,
    fuelUnit: 'L',
  },
]

export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  ICE: '燃油车',
  EV: '纯电车',
  PHEV: '插混车',
  MOTO: '燃油摩托',
  EBIKE: '两轮电动',
}
