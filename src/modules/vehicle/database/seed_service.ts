import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'

const SEED_VEHICLE_ID = 'vehicle:enclave'
const SEED_VEHICLE_NAME = '昂科威 532T 前驱精英型'
const SEED_FUEL_IDS = ['fuel:seed:1', 'fuel:seed:2', 'fuel:seed:3'] as const
const SEED_MAINT_IDS = ['maint:seed:1'] as const
const CLEANUP_FLAG = 'vehicle_seed_cleanup_v1'

/**
 * 车主模块引导：不再写入演示载具/补能/维保。
 * 对旧安装残留的种子数据做一次清理。
 */
export class VehicleSeedService {
  constructor(private readonly database: SqliteDatabase) {}

  seed(referenceTime = Date.now()): boolean {
    const cleaned = this.cleanupLegacySeedData(referenceTime)
    const marked = this.markSeedDisabled(referenceTime)
    return cleaned || marked
  }

  private markSeedDisabled(referenceTime: number): boolean {
    const completed = this.database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = 'vehicle_reference_data_v1'`,
    )
    if (completed) return false
    this.database.run(
      `INSERT INTO user_settings (setting_key, setting_value, updated_at)
       VALUES ('vehicle_reference_data_v1', 'true', ?)`,
      [referenceTime],
    )
    return true
  }

  private cleanupLegacySeedData(referenceTime: number): boolean {
    const completed = this.database.scalar<number>(
      `SELECT COUNT(*) AS value FROM user_settings
       WHERE setting_key = ?`,
      [CLEANUP_FLAG],
    )
    if (completed) return false

    let changed = false
    this.database.transaction(() => {
      for (const id of SEED_FUEL_IDS) {
        const exists = this.database.scalar<number>(
          `SELECT COUNT(*) AS value FROM fuel_logs WHERE id = ? AND is_deleted = 0`,
          [id],
        )
        if (!exists) continue
        this.database.run(
          `UPDATE fuel_logs
           SET is_deleted = 1, updated_at = ?, version = version + 1
           WHERE id = ? AND is_deleted = 0`,
          [referenceTime, id],
        )
        changed = true
      }

      for (const id of SEED_MAINT_IDS) {
        const exists = this.database.scalar<number>(
          `SELECT COUNT(*) AS value FROM maintenance_logs WHERE id = ? AND is_deleted = 0`,
          [id],
        )
        if (!exists) continue
        this.database.run(
          `UPDATE maintenance_logs
           SET is_deleted = 1, updated_at = ?, version = version + 1
           WHERE id = ? AND is_deleted = 0`,
          [referenceTime, id],
        )
        changed = true
      }

      const seedVehicle = this.database.query<{ name: string }>(
        `SELECT name FROM vehicles WHERE id = ? AND is_deleted = 0`,
        [SEED_VEHICLE_ID],
      )[0]
      if (seedVehicle && seedVehicle.name === SEED_VEHICLE_NAME) {
        const remainingFuel =
          this.database.scalar<number>(
            `SELECT COUNT(*) AS value FROM fuel_logs
             WHERE vehicle_id = ? AND is_deleted = 0`,
            [SEED_VEHICLE_ID],
          ) ?? 0
        const remainingMaint =
          this.database.scalar<number>(
            `SELECT COUNT(*) AS value FROM maintenance_logs
             WHERE vehicle_id = ? AND is_deleted = 0`,
            [SEED_VEHICLE_ID],
          ) ?? 0
        if (remainingFuel === 0 && remainingMaint === 0) {
          this.database.run(
            `UPDATE vehicles
             SET is_deleted = 1, updated_at = ?, version = version + 1
             WHERE id = ? AND is_deleted = 0`,
            [referenceTime, SEED_VEHICLE_ID],
          )
          changed = true
        }
      }

      this.database.run(
        `INSERT INTO user_settings (setting_key, setting_value, updated_at)
         VALUES (?, 'true', ?)`,
        [CLEANUP_FLAG, referenceTime],
      )
    })
    return changed || true
  }
}
