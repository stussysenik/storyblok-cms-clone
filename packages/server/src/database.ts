// ─── Database Layer ─────────────────────────────────────────────────────────
// SQLite for dev, Postgres for prod. Proposal 01.

import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export interface DatabaseAdapter {
  query(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>
  execute(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowid: number }>
  transaction<T>(fn: (db: DatabaseAdapter) => Promise<T>): Promise<T>
  close(): Promise<void>
}

/**
 * SQLite implementation using the built-in node:sqlite module (Node 23+).
 */
export class SqliteDatabase implements DatabaseAdapter {
  private db: any

  constructor(dbPath: string) {
    // Use node:sqlite (built-in, Node 23+)
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')
    this.db = new DatabaseSync(dbPath)
  }

  async query(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
    const stmt = this.db.prepare(sql)
    return stmt.all(...params) as Record<string, unknown>[]
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ changes: number; lastInsertRowid: number }> {
    const stmt = this.db.prepare(sql)
    const result = stmt.run(...params)
    return { changes: result.changes, lastInsertRowid: Number(result.lastInsertRowid) }
  }

  async transaction<T>(fn: (db: DatabaseAdapter) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN')
    try {
      const result = await fn(this)
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  async close(): Promise<void> {
    this.db.close()
  }

  /** Initialize the schema — create tables if they don't exist */
  async initialize(_schema: SchemaDefinition): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        collection TEXT NOT NULL,
        published TEXT,
        draft TEXT,
        published_at TEXT,
        draft_updated_at TEXT,
        next_publish_at TEXT,
        next_unpublish_at TEXT
      );

      CREATE TABLE IF NOT EXISTS versions (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        collection TEXT NOT NULL,
        data TEXT NOT NULL,
        published_at TEXT NOT NULL,
        published_by TEXT,
        label TEXT,
        FOREIGN KEY (document_id) REFERENCES documents(id)
      );

      CREATE TABLE IF NOT EXISTS preview_tokens (
        token TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        collection TEXT NOT NULL,
        created_by TEXT,
        expires_at TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'editor',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents(collection);
      CREATE INDEX IF NOT EXISTS idx_versions_document ON versions(document_id);
      CREATE INDEX IF NOT EXISTS idx_preview_tokens_expires ON preview_tokens(expires_at);
    `)
  }
}

export interface SchemaDefinition {
  collections: Record<string, { fields: Record<string, unknown> }>
}
