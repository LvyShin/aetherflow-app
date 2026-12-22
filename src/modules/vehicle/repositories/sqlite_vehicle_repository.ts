import type { SqlValue } from 'sql.js'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import type { SqliteDatabase } from '../../../database/sqlite/sqlite_database'
import { VEHICLE_SCHEMA_SQL } from '../database/schema'
import { VehicleSeedService } from '../database/seed_service'
import type {
  FuelLogDraft,
  FuelLogEntity,
  MaintenanceLogDraft,
  MaintenanceLogEntity,
  VehicleDraft,
  VehicleEntity,
} from '../models/vehicle'
import {
  vehicleLogKey,
  type VehicleImportDraft,
  type VehicleImportPreview,
  type VehicleImportResult,
} from '../services/vehicle_import'
import type { VehicleRepository } from './vehicle_repository'

export class SqliteVehicleRepository implements VehicleRepository {
  private readonly session: SharedSqliteSession

  constructor(locateWasm?: () => string) {
    this.session = SharedSqliteSession.getInstance(locateWasm)
    this.session.registerBootstrapper((database) => this.bootstrap(database))
  }

  async initialize(): Promise<void> {
    await this.session.initialize()
  }

  async listVehicles(): Promise<VehicleEntity[]> {
    const rows = this.getDatabase().query<{
      id: string
      name: string
      vehicle_type: VehicleEntity['vehicleType']
      license_plate: string | null
      vin_last_four: string | null
      initial_mileage: number
      current_mileage: number
      fuel_unit: VehicleEntity['fuelUnit']
      created_at: number
      updated_at: number
      version: number
    }>(
      `SELECT *
       FROM vehicles
       WHERE is_deleted = 0
       ORDER BY created_at, name`,
    )
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      vehicleType: row.vehicle_type,
      licensePlate: row.license_plate ?? '',
      vinLastFour: row.vin_last_four ?? '',
      initialMileage: row.initial_mileage,
      currentMileage: row.current_mileage,
      fuelUnit: row.fuel_unit,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
    }))
  }

  async createVehicle(draft: VehicleDraft): Promise<string> {
    const id = crypto.randomUUID()
    const now = Date.now()
    this.getDatabase().run(
      `INSERT INTO vehicles (
        id, name, vehicle_type, license_plate, vin_last_four,
        initial_mileage, current_mileage, fuel_unit,
        created_at, updated_at, version, is_deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
      [
        id,
        draft.name.trim(),
        draft.vehicleType,
        draft.licensePlate.trim(),
        draft.vinLastFour.trim(),
        draft.initialMileage,
        draft.currentMileage,
        draft.fuelUnit,
        now,
        now,
      ],
    )
    await this.persist()
    return id
  }

  async updateVehicle(id: string, draft: VehicleDraft): Promise<void> {
    this.getDatabase().run(
      `UPDATE vehicles
       SET name = ?, vehicle_type = ?, license_plate = ?, vin_last_four = ?,
           initial_mileage = ?, current_mileage = ?, fuel_unit = ?,
           updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [
        draft.name.trim(),
        draft.vehicleType,
        draft.licensePlate.trim(),
        draft.vinLastFour.trim(),
        draft.initialMileage,
        draft.currentMileage,
        draft.fuelUnit,
        Date.now(),
        id,
      ],
    )
    await this.persist()
  }

  async deleteVehicle(id: string): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.getDatabase().run(
        `UPDATE vehicles
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE id = ? AND is_deleted = 0`,
        [now, id],
      )
      this.getDatabase().run(
        `UPDATE fuel_logs
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE vehicle_id = ? AND is_deleted = 0`,
        [now, id],
      )
      this.getDatabase().run(
        `UPDATE maintenance_logs
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE vehicle_id = ? AND is_deleted = 0`,
        [now, id],
      )
    })
    await this.persist()
  }

  async clearAllVehicleData(): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.getDatabase().run(
        `UPDATE vehicles
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE is_deleted = 0`,
        [now],
      )
      this.getDatabase().run(
        `UPDATE fuel_logs
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE is_deleted = 0`,
        [now],
      )
      this.getDatabase().run(
        `UPDATE maintenance_logs
         SET is_deleted = 1, updated_at = ?, version = version + 1
         WHERE is_deleted = 0`,
        [now],
      )
    })
    await this.persist()
  }

  async importVehicleLogs(preview: VehicleImportPreview): Promise<VehicleImportResult> {
    const { vehicleId, kind, rows, errors, duplicates } = preview
    if (errors.length) throw new Error('请先修正文件中的错误')
    const database = this.getDatabase()
    const ids: string[] = []
    const now = Date.now()
    let latestYear: number | null = null
    const [vehicle] = database.query<{
      current_mileage: number
      updated_at: number
      version: number
      fuel_unit: string
    }>(
      `SELECT current_mileage, updated_at, version, fuel_unit FROM vehicles WHERE id = ? AND is_deleted = 0`,
      [vehicleId],
    )
    if (!vehicle || (kind === 'fuel' && vehicle.fuel_unit !== preview.fuelUnit)) {
      throw new Error('载具已删除或补能单位已变更，请重新选择')
    }

    database.transaction(() => {
      // 预览后可能有新的手工记录；在同一事务里再次查重，只追加已确认的新行。
      const existing = kind === 'fuel'
        ? this.queryFuelLogs('SELECT * FROM fuel_logs WHERE vehicle_id = ? AND is_deleted = 0', [vehicleId])
        : this.queryMaintenanceLogs('SELECT * FROM maintenance_logs WHERE vehicle_id = ? AND is_deleted = 0', [vehicleId])
      const seen = new Set(existing.map(vehicleLogKey))
      let maxMileage = vehicle.current_mileage
      for (const { line, draft } of rows) {
        if (draft.vehicleId !== vehicleId || ('fuelDate' in draft) !== (kind === 'fuel')) {
          throw new Error(`第 ${line} 行载具或记录类型不匹配`)
        }
        const key = vehicleLogKey(draft)
        if (seen.has(key)) continue
        seen.add(key)
        ids.push(this.insertLog(draft, now))
        const year = 'fuelDate' in draft
          ? new Date(draft.fuelDate).getFullYear()
          : Number(draft.serviceDate.slice(0, 4))
        latestYear = Math.max(year, latestYear ?? 0)
        maxMileage = Math.max(maxMileage, 'fuelDate' in draft ? draft.odometer : draft.mileage)
      }
      if (ids.length) this.bumpVehicleMileage(vehicleId, maxMileage, now)
    })

    if (ids.length) {
      try {
        await this.persist()
      } catch (reason) {
        // 快照在 SQL 提交之后保存。失败只撤销本批未被修改的数据，不覆盖其他模块的写入。
        const table = kind === 'fuel' ? 'fuel_logs' : 'maintenance_logs'
        database.transaction(() => {
          for (const id of ids) database.run(`DELETE FROM ${table} WHERE id = ? AND version = 1`, [id])
          database.run(
            `UPDATE vehicles SET current_mileage = ?, updated_at = ?, version = ?
             WHERE id = ? AND version = ?`,
            [vehicle.current_mileage, vehicle.updated_at, vehicle.version, vehicleId, vehicle.version + 1],
          )
        })
        throw reason
      }
    }
    return { imported: ids.length, skipped: duplicates.length + rows.length - ids.length, latestYear }
  }

  async listFuelLogs(vehicleId: string): Promise<FuelLogEntity[]> {
    return this.queryFuelLogs(
      `SELECT *
       FROM fuel_logs
       WHERE is_deleted = 0 AND vehicle_id = ?
       ORDER BY fuel_date DESC, created_at DESC`,
      [vehicleId],
    )
  }

  async listAllFuelLogs(): Promise<FuelLogEntity[]> {
    return this.queryFuelLogs(
      `SELECT *
       FROM fuel_logs
       WHERE is_deleted = 0
       ORDER BY fuel_date DESC, created_at DESC`,
    )
  }

  async createFuelLog(draft: FuelLogDraft): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.insertLog(draft, now)
      this.bumpVehicleMileage(draft.vehicleId, draft.odometer, now)
    })
    await this.persist()
  }

  async updateFuelLog(id: string, draft: FuelLogDraft): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.getDatabase().run(
        `UPDATE fuel_logs
         SET fuel_date = ?, odometer = ?, volume = ?, unit_price = ?,
             total_amount = ?, fuel_grade = ?, is_full = ?, remark = ?,
             updated_at = ?, version = version + 1
         WHERE id = ? AND is_deleted = 0`,
        [
          draft.fuelDate,
          draft.odometer,
          draft.volume,
          Math.round(draft.unitPrice),
          Math.round(draft.totalAmount),
          draft.fuelGrade.trim(),
          draft.isFull ? 1 : 0,
          draft.remark?.trim() ?? '',
          now,
          id,
        ],
      )
      this.getDatabase().run(
        `UPDATE vehicles
         SET current_mileage = CASE
           WHEN current_mileage < ? THEN ?
           ELSE current_mileage
         END,
         updated_at = ?, version = version + 1
         WHERE id = ? AND is_deleted = 0`,
        [draft.odometer, draft.odometer, now, draft.vehicleId],
      )
    })
    await this.persist()
  }

  async linkFuelLogTransaction(id: string, transactionId: string | null): Promise<void> {
    this.getDatabase().run(
      `UPDATE fuel_logs
       SET transaction_id = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [transactionId, Date.now(), id],
    )
    await this.persist()
  }

  async deleteFuelLog(id: string): Promise<void> {
    this.getDatabase().run(
      `UPDATE fuel_logs
       SET is_deleted = 1, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [Date.now(), id],
    )
    await this.persist()
  }

  async listMaintenanceLogs(vehicleId: string): Promise<MaintenanceLogEntity[]> {
    return this.queryMaintenanceLogs(
      `SELECT *
       FROM maintenance_logs
       WHERE is_deleted = 0 AND vehicle_id = ?
       ORDER BY service_date DESC, created_at DESC`,
      [vehicleId],
    )
  }

  async listAllMaintenanceLogs(): Promise<MaintenanceLogEntity[]> {
    return this.queryMaintenanceLogs(
      `SELECT *
       FROM maintenance_logs
       WHERE is_deleted = 0
       ORDER BY service_date DESC, created_at DESC`,
    )
  }

  async createMaintenanceLog(draft: MaintenanceLogDraft): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.insertLog(draft, now)
      this.bumpVehicleMileage(draft.vehicleId, draft.mileage, now)
    })
    await this.persist()
  }

  private insertLog(draft: VehicleImportDraft, now: number): string {
    const id = crypto.randomUUID()
    if ('fuelDate' in draft) {
      this.getDatabase().run(
        `INSERT INTO fuel_logs (
          id, vehicle_id, transaction_id, fuel_date, odometer, volume,
          unit_price, total_amount, fuel_grade, is_full, remark,
          created_at, updated_at, version, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
        [
          id, draft.vehicleId, draft.transactionId ?? null, draft.fuelDate, draft.odometer,
          draft.volume, Math.round(draft.unitPrice), Math.round(draft.totalAmount),
          draft.fuelGrade.trim(), draft.isFull ? 1 : 0, draft.remark?.trim() ?? '', now, now,
        ],
      )
    } else {
      this.getDatabase().run(
        `INSERT INTO maintenance_logs (
          id, vehicle_id, service_date, mileage, service_shop, items_summary,
          cost, next_service_mileage, remark, transaction_id, created_at, updated_at, version, is_deleted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
        [
          id,
          draft.vehicleId,
          draft.serviceDate,
          draft.mileage,
          draft.serviceShop.trim(),
          draft.itemsSummary.trim(),
          Math.round(draft.cost),
          draft.nextServiceMileage ?? null,
          draft.remark?.trim() ?? '',
          draft.transactionId ?? null,
          now,
          now,
        ],
      )
    }
    return id
  }

  async updateMaintenanceLog(id: string, draft: MaintenanceLogDraft): Promise<void> {
    const now = Date.now()
    this.getDatabase().transaction(() => {
      this.getDatabase().run(
        `UPDATE maintenance_logs
         SET service_date = ?, mileage = ?, service_shop = ?, items_summary = ?,
             cost = ?, next_service_mileage = ?, remark = ?, updated_at = ?, version = version + 1
         WHERE id = ? AND is_deleted = 0`,
        [
          draft.serviceDate,
          draft.mileage,
          draft.serviceShop.trim(),
          draft.itemsSummary.trim(),
          Math.round(draft.cost),
          draft.nextServiceMileage ?? null,
          draft.remark?.trim() ?? '',
          now,
          id,
        ],
      )
      this.bumpVehicleMileage(draft.vehicleId, draft.mileage, now)
    })
    await this.persist()
  }

  async deleteMaintenanceLog(id: string): Promise<void> {
    this.getDatabase().run(
      `UPDATE maintenance_logs
       SET is_deleted = 1, updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [Date.now(), id],
    )
    await this.persist()
  }

  private bumpVehicleMileage(vehicleId: string, mileage: number, now: number): void {
    this.getDatabase().run(
      `UPDATE vehicles
       SET current_mileage = CASE
         WHEN current_mileage < ? THEN ?
         ELSE current_mileage
       END,
       updated_at = ?, version = version + 1
       WHERE id = ? AND is_deleted = 0`,
      [mileage, mileage, now, vehicleId],
    )
  }

  private bootstrap(database: SqliteDatabase): boolean {
    // 种子标记依赖 user_settings；若流水仓储尚未引导，这里兜底建表。
    database.execute(`
      CREATE TABLE IF NOT EXISTS user_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `)
    database.execute(VEHICLE_SCHEMA_SQL)
    let migrated = false
    for (const table of ['fuel_logs', 'maintenance_logs']) {
      const columns = database.query<{ name: string }>(`PRAGMA table_info(${table})`)
      for (const column of ['remark', 'transaction_id']) {
        if (columns.some((row) => row.name === column)) continue
        database.execute(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`)
        migrated = true
      }
    }
    return new VehicleSeedService(database).seed() || migrated
  }

  private queryFuelLogs(sql: string, params: SqlValue[] = []): FuelLogEntity[] {
    const rows = this.getDatabase().query<{
      id: string
      vehicle_id: string
      transaction_id: string | null
      fuel_date: number
      odometer: number
      volume: number
      unit_price: number
      total_amount: number
      fuel_grade: string | null
      remark: string | null
      is_full: number
      created_at: number
      updated_at: number
      version: number
    }>(sql, params)
    return rows.map((row) => ({
      id: row.id,
      vehicleId: row.vehicle_id,
      transactionId: row.transaction_id,
      fuelDate: row.fuel_date,
      odometer: row.odometer,
      volume: row.volume,
      unitPrice: row.unit_price,
      totalAmount: row.total_amount,
      fuelGrade: row.fuel_grade ?? '',
      remark: row.remark ?? '',
      isFull: Boolean(row.is_full),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
    }))
  }

  private queryMaintenanceLogs(sql: string, params: SqlValue[] = []): MaintenanceLogEntity[] {
    const rows = this.getDatabase().query<{
      id: string
      vehicle_id: string
      service_date: string
      mileage: number
      service_shop: string
      items_summary: string
      remark: string | null
      transaction_id: string | null
      cost: number
      next_service_mileage: number | null
      created_at: number
      updated_at: number
      version: number
    }>(sql, params)
    return rows.map((row) => ({
      id: row.id,
      vehicleId: row.vehicle_id,
      serviceDate: row.service_date,
      mileage: row.mileage,
      serviceShop: row.service_shop,
      itemsSummary: row.items_summary,
      remark: row.remark ?? '',
      transactionId: row.transaction_id,
      cost: row.cost,
      nextServiceMileage: row.next_service_mileage,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
    }))
  }

  private getDatabase(): SqliteDatabase {
    return this.session.getDatabase()
  }

  private async persist(): Promise<void> {
    await this.session.persist()
  }
}
