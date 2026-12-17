import { IndexedDbSnapshotStore } from '../persistence/indexed_db_snapshot_store'
import { SqliteDatabase } from './sqlite_database'

type Bootstrapper = (database: SqliteDatabase) => boolean

/**
 * 全应用共享同一份 SQLite 内存库与 IndexedDB 快照，避免多仓储各自打开互相覆盖。
 */
export class SharedSqliteSession {
  private static instance: SharedSqliteSession | null = null

  private database: SqliteDatabase | null = null
  private locateWasm?: () => string
  private readonly snapshotStore = new IndexedDbSnapshotStore()
  private readonly bootstrappers = new Set<Bootstrapper>()

  private constructor(locateWasm?: () => string) {
    this.locateWasm = locateWasm
  }

  static getInstance(locateWasm?: () => string): SharedSqliteSession {
    if (!SharedSqliteSession.instance) {
      SharedSqliteSession.instance = new SharedSqliteSession(locateWasm)
    } else if (locateWasm && !SharedSqliteSession.instance.database) {
      SharedSqliteSession.instance.locateWasm = locateWasm
    }
    return SharedSqliteSession.instance
  }

  /** 测试场景可重置单例。 */
  static resetForTests(): void {
    SharedSqliteSession.instance = null
  }

  registerBootstrapper(bootstrapper: Bootstrapper): void {
    this.bootstrappers.add(bootstrapper)
  }

  async initialize(): Promise<SqliteDatabase> {
    let createdFresh = false
    if (!this.database) {
      const snapshot = await this.snapshotStore.load()
      createdFresh = !snapshot
      this.database = await SqliteDatabase.create(snapshot, this.locateWasm)
      this.database.execute('PRAGMA foreign_keys = ON')
    }

    let dirty = createdFresh
    for (const bootstrapper of this.bootstrappers) {
      if (bootstrapper(this.database)) dirty = true
    }
    if (dirty) await this.persist()
    return this.database
  }

  getDatabase(): SqliteDatabase {
    if (!this.database) throw new Error('SQLite 数据库尚未初始化')
    return this.database
  }

  async persist(): Promise<void> {
    await this.snapshotStore.save(this.getDatabase().export())
  }

  async replaceSnapshot(snapshot: Uint8Array): Promise<void> {
    if (!(snapshot instanceof Uint8Array) || snapshot.byteLength === 0) {
      throw new Error('备份文件无效或为空')
    }
    await this.snapshotStore.save(snapshot)
    this.database = null
    await this.initialize()
  }

  exportSnapshot(): Uint8Array {
    return this.getDatabase().export()
  }
}
