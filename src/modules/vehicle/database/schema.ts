export const VEHICLE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    license_plate TEXT,
    vin_last_four TEXT,
    initial_mileage REAL DEFAULT 0,
    current_mileage REAL DEFAULT 0,
    fuel_unit TEXT DEFAULT 'L',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER DEFAULT 1,
    is_deleted INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS fuel_logs (
    id TEXT PRIMARY KEY,
    vehicle_id TEXT NOT NULL,
    transaction_id TEXT,
    fuel_date INTEGER NOT NULL,
    odometer REAL NOT NULL,
    volume REAL NOT NULL,
    unit_price INTEGER NOT NULL,
    total_amount INTEGER NOT NULL,
    fuel_grade TEXT,
    remark TEXT,
    is_full INTEGER DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER DEFAULT 1,
    is_deleted INTEGER DEFAULT 0,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id)
  );

  CREATE TABLE IF NOT EXISTS maintenance_logs (
    id TEXT PRIMARY KEY,
    vehicle_id TEXT NOT NULL,
    transaction_id TEXT,
    remark TEXT,
    service_date TEXT NOT NULL,
    mileage REAL NOT NULL,
    service_shop TEXT NOT NULL,
    items_summary TEXT NOT NULL,
    cost INTEGER DEFAULT 0,
    next_service_mileage REAL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER DEFAULT 1,
    is_deleted INTEGER DEFAULT 0,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id)
  );

  CREATE INDEX IF NOT EXISTS idx_fuel_logs_vehicle
    ON fuel_logs(is_deleted, vehicle_id, fuel_date DESC);
  CREATE INDEX IF NOT EXISTS idx_maintenance_logs_vehicle
    ON maintenance_logs(is_deleted, vehicle_id, service_date DESC);
`
