import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import { DEFAULT_VEHICLES } from '../constants/default_vehicles'

export class VehicleSeedService {
  constructor(private readonly database: SqliteDatabase) {}

  seed(referenceTime = Date.now()): boolean {
    const completed = this.database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = 'vehicle_reference_data_v1'`,
    )
    if (completed) return false

    this.database.transaction(() => {
      for (const vehicle of DEFAULT_VEHICLES) {
        this.database.run(
          `INSERT OR IGNORE INTO vehicles (
            id, name, vehicle_type, license_plate, vin_last_four,
            initial_mileage, current_mileage, fuel_unit,
            created_at, updated_at, version, is_deleted
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
          [
            vehicle.id,
            vehicle.name,
            vehicle.vehicleType,
            vehicle.licensePlate,
            vehicle.vinLastFour,
            vehicle.initialMileage,
            vehicle.currentMileage,
            vehicle.fuelUnit,
            referenceTime,
            referenceTime,
          ],
        )
      }

      this.seedSampleFuelLogs(referenceTime)
      this.seedSampleMaintenance(referenceTime)

      this.database.run(
        `INSERT INTO user_settings (setting_key, setting_value, updated_at)
         VALUES ('vehicle_reference_data_v1', 'true', ?)`,
        [referenceTime],
      )
    })
    return true
  }

  private seedSampleFuelLogs(referenceTime: number): void {
    const samples = [
      {
        id: 'fuel:seed:1',
        date: new Date(2026, 3, 12, 10, 0).getTime(),
        odometer: 56020,
        volume: 48.2,
        unitPrice: 792,
        totalAmount: 38174,
        grade: '95#',
      },
      {
        id: 'fuel:seed:2',
        date: new Date(2026, 5, 8, 18, 30).getTime(),
        odometer: 56560,
        volume: 45.6,
        unitPrice: 805,
        totalAmount: 36708,
        grade: '95#',
      },
      {
        id: 'fuel:seed:3',
        date: new Date(2026, 8, 20, 9, 15).getTime(),
        odometer: 57120,
        volume: 50.1,
        unitPrice: 818,
        totalAmount: 40982,
        grade: '95#',
      },
    ]

    for (const sample of samples) {
      this.database.run(
        `INSERT OR IGNORE INTO fuel_logs (
          id, vehicle_id, transaction_id, fuel_date, odometer, volume,
          unit_price, total_amount, fuel_grade, is_full,
          created_at, updated_at, version, is_deleted
        ) VALUES (?, 'vehicle:enclave', NULL, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, 0)`,
        [
          sample.id,
          sample.date,
          sample.odometer,
          sample.volume,
          sample.unitPrice,
          sample.totalAmount,
          sample.grade,
          referenceTime,
          referenceTime,
        ],
      )
    }
  }

  private seedSampleMaintenance(referenceTime: number): void {
    this.database.run(
      `INSERT OR IGNORE INTO maintenance_logs (
        id, vehicle_id, service_date, mileage, service_shop, items_summary,
        cost, next_service_mileage, created_at, updated_at, version, is_deleted
      ) VALUES (
        'maint:seed:1', 'vehicle:enclave', '2026-04-12', 56018,
        '别克-贵州广物君豪(贵阳乌当店)', '机油机滤、空调滤芯、车辆体检',
        128800, 61000, ?, ?, 1, 0
      )`,
      [referenceTime, referenceTime],
    )
  }
}
