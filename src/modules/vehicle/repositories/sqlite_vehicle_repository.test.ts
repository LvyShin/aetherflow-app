import 'fake-indexeddb/auto'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { SharedSqliteSession } from '../../../database/sqlite/shared_sqlite_session'
import { SqliteVehicleRepository } from './sqlite_vehicle_repository'

describe('SqliteVehicleRepository seed cleanup', () => {
  beforeEach(() => {
    SharedSqliteSession.resetForTests()
  })

  it('does not seed demo vehicles on fresh install', async () => {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const repository = new SqliteVehicleRepository(() => wasmPath)
    await repository.initialize()
    expect(await repository.listVehicles()).toEqual([])
    expect(await repository.listAllFuelLogs()).toEqual([])
    expect(await repository.listAllMaintenanceLogs()).toEqual([])
  })
})
