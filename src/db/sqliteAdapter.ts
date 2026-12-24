import { invoke, isTauri } from '@tauri-apps/api/core'

/** Returns true only inside the packaged Tauri desktop runtime. */
export function isSqliteRuntime(): boolean {
  return isTauri()
}

type StoreName = 'categories' | 'subjects' | 'records' | 'settings' | 'resources' | 'courseResources'
type SqlParameter = string | number | boolean | null
interface SqlStatement {
  sql: string
  params: SqlParameter[]
}
interface SqlRow {
  data_json?: string
  count?: number
}

const TABLES: Record<StoreName, { table: string; key: string }> = {
  categories: { table: 'categories', key: 'id' },
  subjects: { table: 'subjects', key: 'id' },
  records: { table: 'records', key: 'id' },
  settings: { table: 'settings', key: 'key' },
  resources: { table: 'resources', key: 'id' },
  courseResources: { table: 'course_resources', key: 'id' },
}

const INDEX_COLUMNS: Partial<Record<StoreName, Record<string, string>>> = {
  subjects: { 'by-exam-type': 'exam_type', 'by-category': 'category_id' },
  records: { 'by-date': 'date', 'by-subject': 'subject_id' },
  courseResources: { 'by-subject': 'subject_id', 'by-resource': 'resource_id' },
}

async function selectRows<T extends SqlRow = SqlRow>(sql: string, params: SqlParameter[] = []): Promise<T[]> {
  return invoke<T[]>('sqlite_select', { query: sql, params })
}

async function execute(sql: string, params: SqlParameter[] = []): Promise<void> {
  await invoke<number>('sqlite_execute', { query: sql, params })
}

function parseRows<T>(rows: SqlRow[]): T[] {
  return rows.map((row) => {
    if (typeof row.data_json !== 'string') {
      throw new Error('SQLite kaydı okunamadı: data_json alanı bulunamadı.')
    }
    return JSON.parse(row.data_json) as T
  })
}

function getKey(store: StoreName, value: unknown): string {
  if (!value || typeof value !== 'object') throw new Error('SQLite kaydı geçersiz.')
  const key = (value as Record<string, unknown>)[TABLES[store].key]
  if (typeof key !== 'string' || !key) throw new Error(`SQLite ${store} kaydı için anahtar bulunamadı.`)
  return key
}

function statementForWrite(store: StoreName, value: unknown, insertOnly: boolean): SqlStatement {
  const key = getKey(store, value)
  const json = JSON.stringify(value)
  let sql: string
  let params: SqlParameter[]

  switch (store) {
    case 'categories':
      sql = insertOnly
        ? 'INSERT INTO categories (id, data_json) VALUES ($1, $2)'
        : 'INSERT INTO categories (id, data_json) VALUES ($1, $2) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json'
      params = [key, json]
      break
    case 'subjects': {
      const row = value as { categoryId?: string; examType?: string }
      sql = insertOnly
        ? 'INSERT INTO subjects (id, category_id, exam_type, data_json) VALUES ($1, $2, $3, $4)'
        : 'INSERT INTO subjects (id, category_id, exam_type, data_json) VALUES ($1, $2, $3, $4) ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, exam_type = excluded.exam_type, data_json = excluded.data_json'
      params = [key, row.categoryId ?? null, row.examType ?? null, json]
      break
    }
    case 'records': {
      const row = value as { date: string; subjectId: string }
      sql = insertOnly
        ? 'INSERT INTO records (id, date, subject_id, data_json) VALUES ($1, $2, $3, $4)'
        : 'INSERT INTO records (id, date, subject_id, data_json) VALUES ($1, $2, $3, $4) ON CONFLICT(id) DO UPDATE SET date = excluded.date, subject_id = excluded.subject_id, data_json = excluded.data_json'
      params = [key, row.date, row.subjectId, json]
      break
    }
    case 'settings':
      sql = insertOnly
        ? 'INSERT INTO settings (key, data_json) VALUES ($1, $2)'
        : 'INSERT INTO settings (key, data_json) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET data_json = excluded.data_json'
      params = [key, json]
      break
    case 'resources':
      sql = insertOnly
        ? 'INSERT INTO resources (id, data_json) VALUES ($1, $2)'
        : 'INSERT INTO resources (id, data_json) VALUES ($1, $2) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json'
      params = [key, json]
      break
    case 'courseResources': {
      const row = value as { resourceId: string; subjectId: string }
      sql = insertOnly
        ? 'INSERT INTO course_resources (id, resource_id, subject_id, data_json) VALUES ($1, $2, $3, $4)'
        : 'INSERT INTO course_resources (id, resource_id, subject_id, data_json) VALUES ($1, $2, $3, $4) ON CONFLICT(id) DO UPDATE SET resource_id = excluded.resource_id, subject_id = excluded.subject_id, data_json = excluded.data_json'
      params = [key, row.resourceId, row.subjectId, json]
      break
    }
  }
  return { sql, params }
}

function rangeWhereColumn(column: string, query: unknown): { where: string; params: SqlParameter[] } {
  if (typeof query === 'object' && query !== null && 'lower' in query && 'upper' in query) {
    const range = query as IDBKeyRange
    const conditions: string[] = []
    const params: SqlParameter[] = []
    if (range.lower !== undefined && range.lower !== null) {
      params.push(String(range.lower))
      conditions.push(`${column} ${range.lowerOpen ? '>' : '>='} $${params.length}`)
    }
    if (range.upper !== undefined && range.upper !== null) {
      params.push(String(range.upper))
      conditions.push(`${column} ${range.upperOpen ? '<' : '<='} $${params.length}`)
    }
    return { where: conditions.length ? conditions.join(' AND ') : '1 = 1', params }
  }
  return { where: `${column} = $1`, params: [String(query)] }
}

function rangeWhere(store: StoreName, indexName: string, query: unknown): { where: string; params: SqlParameter[] } {
  const column = INDEX_COLUMNS[store]?.[indexName]
  if (!column) throw new Error(`SQLite indeks tanınmıyor: ${store}.${indexName}`)
  return rangeWhereColumn(column, query)
}

async function getAll(store: StoreName): Promise<unknown[]> {
  const table = TABLES[store].table
  return parseRows(await selectRows(`SELECT data_json FROM ${table}`))
}

async function getOne(store: StoreName, key: IDBValidKey): Promise<unknown> {
  const config = TABLES[store]
  const rows = await selectRows(`SELECT data_json FROM ${config.table} WHERE ${config.key} = $1 LIMIT 1`, [String(key)])
  return parseRows(rows)[0]
}

async function getAllFromIndex(store: StoreName, indexName: string, query: unknown): Promise<unknown[]> {
  const table = TABLES[store].table
  const { where, params } = rangeWhere(store, indexName, query)
  const order = store === 'records' && indexName === 'by-date' ? ' ORDER BY date ASC' : ''
  return parseRows(await selectRows(`SELECT data_json FROM ${table} WHERE ${where}${order}`, params))
}

async function countAll(store: StoreName): Promise<number> {
  const rows = await selectRows<{ count: number }>(`SELECT COUNT(*) AS count FROM ${TABLES[store].table}`)
  return Number(rows[0]?.count ?? 0)
}

async function countIndex(store: StoreName, indexName: string, query: unknown): Promise<number> {
  const { where, params } = rangeWhere(store, indexName, query)
  const rows = await selectRows<{ count: number }>(`SELECT COUNT(*) AS count FROM ${TABLES[store].table} WHERE ${where}`, params)
  return Number(rows[0]?.count ?? 0)
}

class SqliteTransaction {
  private statements: SqlStatement[] = []
  private aborted = false
  private finishPromise: Promise<void> | undefined

  objectStore(store: StoreName) {
    const queue = (statement: SqlStatement) => {
      if (this.aborted || this.finishPromise) throw new Error('SQLite işlemi artık yazma kabul etmiyor.')
      this.statements.push(statement)
    }

    return {
      get: (key: IDBValidKey) => getOne(store, key),
      getAll: async (query?: IDBValidKey | IDBKeyRange) => {
        if (query === undefined) return getAll(store)
        const config = TABLES[store]
        const { where, params } = rangeWhereColumn(config.key, query)
        return parseRows(await selectRows(`SELECT data_json FROM ${config.table} WHERE ${where}`, params))
      },
      count: async (query?: IDBValidKey | IDBKeyRange) => {
        if (query === undefined) return countAll(store)
        const config = TABLES[store]
        const { where, params } = rangeWhereColumn(config.key, query)
        const rows = await selectRows<{ count: number }>(`SELECT COUNT(*) AS count FROM ${config.table} WHERE ${where}`, params)
        return Number(rows[0]?.count ?? 0)
      },
      put: async (value: unknown) => { queue(statementForWrite(store, value, false)) },
      add: async (value: unknown) => { queue(statementForWrite(store, value, true)) },
      delete: async (key: IDBValidKey) => {
        queue({ sql: `DELETE FROM ${TABLES[store].table} WHERE ${TABLES[store].key} = $1`, params: [String(key)] })
      },
      clear: async () => { queue({ sql: `DELETE FROM ${TABLES[store].table}`, params: [] }) },
      index: (indexName: string) => ({
        count: (query: unknown) => countIndex(store, indexName, query),
        getAll: (query: unknown) => getAllFromIndex(store, indexName, query),
      }),
    }
  }

  get done(): Promise<void> {
    if (!this.finishPromise) {
      this.finishPromise = this.aborted || this.statements.length === 0
        ? Promise.resolve()
        : invoke<void>('sqlite_batch', { statements: this.statements })
    }
    return this.finishPromise
  }

  abort(): void {
    if (this.finishPromise) return
    this.aborted = true
    this.statements = []
  }
}

/**
 * A small IndexedDB-compatible facade backed by SQLite. Keeping the existing
 * database API means all current pages and services continue to use the same
 * repository functions on web and desktop.
 */
export async function openSqliteDatabaseAdapter(): Promise<unknown> {
  await invoke<void>('sqlite_init')

  const adapter = {
    getAll: (store: StoreName) => getAll(store),
    get: (store: StoreName, key: IDBValidKey) => getOne(store, key),
    getAllFromIndex: (store: StoreName, indexName: string, query: unknown) => getAllFromIndex(store, indexName, query),
    put: async (store: StoreName, value: unknown) => executeStatement(statementForWrite(store, value, false)),
    add: async (store: StoreName, value: unknown) => executeStatement(statementForWrite(store, value, true)),
    delete: async (store: StoreName, key: IDBValidKey) => execute(`DELETE FROM ${TABLES[store].table} WHERE ${TABLES[store].key} = $1`, [String(key)]),
    transaction: (_stores: StoreName | StoreName[], _mode?: IDBTransactionMode) => new SqliteTransaction(),
  }
  return adapter
}

async function executeStatement(statement: SqlStatement): Promise<void> {
  await execute(statement.sql, statement.params)
}
