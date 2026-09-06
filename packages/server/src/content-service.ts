// ─── Content Service ─────────────────────────────────────────────────────────
// Core document CRUD + publishing workflow + versions + preview tokens.
// From Proposals 01, 06, 07.

import type { DatabaseAdapter } from './database.js'

export interface DocumentRecord {
  id: string
  collection: string
  published: Record<string, unknown> | null
  draft: Record<string, unknown> | null
  published_at: string | null
  draft_updated_at: string | null
  next_publish_at: string | null
  next_unpublish_at: string | null
}

export interface VersionRecord {
  id: string
  document_id: string
  collection: string
  data: Record<string, unknown>
  published_at: string
  published_by: string | null
  label: string | null
}

export interface ContentQuery {
  filter?: Record<string, string>
  sort?: string
  page?: number
  pageSize?: number
  fields?: string
  expand?: string
  locale?: string
  previewToken?: string
  editMode?: boolean
}

export class ContentService {
  constructor(private db: DatabaseAdapter) {}

  // ─── Document CRUD ──────────────────────────────────────────────────────

  async getDocument(collection: string, id: string, options: { draft?: boolean } = {}): Promise<DocumentRecord | null> {
    const rows = await this.db.query(
      'SELECT * FROM documents WHERE collection = ? AND id = ?',
      [collection, id],
    )
    if (rows.length === 0) return null
    const row = rows[0]
    const doc: DocumentRecord = {
      id: row.id as string,
      collection: row.collection as string,
      published: row.published ? JSON.parse(row.published as string) : null,
      draft: row.draft ? JSON.parse(row.draft as string) : null,
      published_at: row.published_at as string | null,
      draft_updated_at: row.draft_updated_at as string | null,
      next_publish_at: row.next_publish_at as string | null,
      next_unpublish_at: row.next_unpublish_at as string | null,
    }
    return doc
  }

  async createDocument(collection: string, id: string, data: Record<string, unknown>): Promise<DocumentRecord> {
    await this.db.execute(
      'INSERT INTO documents (id, collection, draft, draft_updated_at) VALUES (?, ?, ?, ?)',
      [id, collection, JSON.stringify(data), new Date().toISOString()],
    )
    return (await this.getDocument(collection, id))!
  }

  async updateDraft(collection: string, id: string, data: Record<string, unknown>): Promise<DocumentRecord | null> {
    const existing = await this.getDocument(collection, id)
    if (!existing) return null

    const merged = { ...existing.draft, ...data }
    await this.db.execute(
      'UPDATE documents SET draft = ?, draft_updated_at = ? WHERE collection = ? AND id = ?',
      [JSON.stringify(merged), new Date().toISOString(), collection, id],
    )
    return this.getDocument(collection, id)
  }

  async patchDraft(collection: string, id: string, patches: Record<string, unknown>): Promise<DocumentRecord | null> {
    const existing = await this.getDocument(collection, id)
    if (!existing) {
      // Create new document
      return this.createDocument(collection, id, patches)
    }
    const merged = deepMerge(existing.draft ?? {}, patches)
    await this.db.execute(
      'UPDATE documents SET draft = ?, draft_updated_at = ? WHERE collection = ? AND id = ?',
      [JSON.stringify(merged), new Date().toISOString(), collection, id],
    )
    return this.getDocument(collection, id)
  }

  async deleteDocument(collection: string, id: string): Promise<boolean> {
    const result = await this.db.execute(
      'DELETE FROM documents WHERE collection = ? AND id = ?',
      [collection, id],
    )
    return result.changes > 0
  }

  // ─── Collection Listing (with filtering, sorting, pagination) ──────────

  async listDocuments(collection: string, query: ContentQuery = {}): Promise<{
    items: DocumentRecord[]
    total: number
    page: number
    pageSize: number
  }> {
    const page = query.page ?? 1
    const pageSize = query.pageSize ?? 25
    const offset = (page - 1) * pageSize

    let whereClause = 'WHERE collection = ?'
    const params: unknown[] = [collection]

    // Apply filters
    if (query.filter) {
      for (const [key, value] of Object.entries(query.filter)) {
        const [field, op = 'eq'] = key.split('__')
        switch (op) {
          case 'eq':
            whereClause += ` AND json_extract(draft, '$.${field}') = ?`
            params.push(value)
            break
          case 'ne':
            whereClause += ` AND json_extract(draft, '$.${field}') != ?`
            params.push(value)
            break
          case 'gt':
            whereClause += ` AND json_extract(draft, '$.${field}') > ?`
            params.push(Number(value))
            break
          case 'gte':
            whereClause += ` AND json_extract(draft, '$.${field}') >= ?`
            params.push(Number(value))
            break
          case 'lt':
            whereClause += ` AND json_extract(draft, '$.${field}') < ?`
            params.push(Number(value))
            break
          case 'lte':
            whereClause += ` AND json_extract(draft, '$.${field}') <= ?`
            params.push(Number(value))
            break
          case 'in':
            whereClause += ` AND json_extract(draft, '$.${field}') IN (${value.split(',').map(() => '?').join(',')})`
            params.push(...value.split(','))
            break
          case 'contains':
            whereClause += ` AND json_extract(draft, '$.${field}') LIKE ?`
            params.push(`%${value}%`)
            break
          case 'exists':
            if (value === 'true') {
              whereClause += ` AND json_extract(draft, '$.${field}') IS NOT NULL`
            } else {
              whereClause += ` AND json_extract(draft, '$.${field}') IS NULL`
            }
            break
        }
      }
    }

    // Sort
    let orderClause = 'ORDER BY draft_updated_at DESC'
    if (query.sort) {
      const [field, dir] = query.sort.split(':')
      orderClause = `ORDER BY json_extract(draft, '$.${field}') ${dir === 'desc' ? 'DESC' : 'ASC'}`
    }

    const countRows = await this.db.query(
      `SELECT COUNT(*) as count FROM documents ${whereClause}`,
      params,
    )
    const total = (countRows[0]?.count as number) ?? 0

    const rows = await this.db.query(
      `SELECT * FROM documents ${whereClause} ${orderClause} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )

    const items = rows.map(row => ({
      id: row.id as string,
      collection: row.collection as string,
      published: row.published ? JSON.parse(row.published as string) : null,
      draft: row.draft ? JSON.parse(row.draft as string) : null,
      published_at: row.published_at as string | null,
      draft_updated_at: row.draft_updated_at as string | null,
      next_publish_at: row.next_publish_at as string | null,
      next_unpublish_at: row.next_unpublish_at as string | null,
    }))

    return { items, total, page, pageSize }
  }

  // ─── Publishing Workflow (Proposal 06) ─────────────────────────────────

  async publish(collection: string, id: string, userId?: string): Promise<DocumentRecord | null> {
    return this.db.transaction(async () => {
      const doc = await this.getDocument(collection, id)
      if (!doc || !doc.draft) return null

      // Archive current published to versions
      if (doc.published) {
        const versionId = crypto.randomUUID()
        await this.db.execute(
          'INSERT INTO versions (id, document_id, collection, data, published_at, published_by) VALUES (?, ?, ?, ?, ?, ?)',
          [versionId, id, collection, JSON.stringify(doc.published), doc.published_at || new Date().toISOString(), userId ?? null],
        )
      }

      // Promote draft → published
      await this.db.execute(
        'UPDATE documents SET published = draft, published_at = ?, draft = NULL, draft_updated_at = NULL, next_publish_at = NULL WHERE collection = ? AND id = ?',
        [new Date().toISOString(), collection, id],
      )
      return this.getDocument(collection, id)
    })
  }

  async unpublish(collection: string, id: string): Promise<DocumentRecord | null> {
    await this.db.execute(
      'UPDATE documents SET published = NULL, published_at = NULL WHERE collection = ? AND id = ?',
      [collection, id],
    )
    return this.getDocument(collection, id)
  }

  async discardDraft(collection: string, id: string): Promise<DocumentRecord | null> {
    await this.db.execute(
      'UPDATE documents SET draft = NULL, draft_updated_at = NULL WHERE collection = ? AND id = ?',
      [collection, id],
    )
    return this.getDocument(collection, id)
  }

  async rollback(collection: string, id: string, versionId: string): Promise<DocumentRecord | null> {
    const versions = await this.db.query(
      'SELECT * FROM versions WHERE document_id = ? AND id = ?',
      [id, versionId],
    )
    if (versions.length === 0) return null

    const versionData = JSON.parse(versions[0].data as string)
    await this.db.execute(
      'UPDATE documents SET draft = ?, draft_updated_at = ? WHERE collection = ? AND id = ?',
      [JSON.stringify(versionData), new Date().toISOString(), collection, id],
    )
    return this.getDocument(collection, id)
  }

  // ─── Versions ──────────────────────────────────────────────────────────

  async getVersions(collection: string, id: string): Promise<VersionRecord[]> {
    const rows = await this.db.query(
      'SELECT * FROM versions WHERE collection = ? AND document_id = ? ORDER BY published_at DESC',
      [collection, id],
    )
    return rows.map(row => ({
      id: row.id as string,
      document_id: row.document_id as string,
      collection: row.collection as string,
      data: JSON.parse(row.data as string),
      published_at: row.published_at as string,
      published_by: row.published_by as string | null,
      label: row.label as string | null,
    }))
  }

  async getVersion(collection: string, id: string, versionId: string): Promise<VersionRecord | null> {
    const versions = await this.getVersions(collection, id)
    return versions.find(v => v.id === versionId) ?? null
  }

  // ─── Scheduling (Proposal 06) ──────────────────────────────────────────

  async schedule(collection: string, id: string, schedule: { publishAt?: string; unpublishAt?: string }): Promise<void> {
    await this.db.execute(
      'UPDATE documents SET next_publish_at = ?, next_unpublish_at = ? WHERE collection = ? AND id = ?',
      [schedule.publishAt ?? null, schedule.unpublishAt ?? null, collection, id],
    )
  }

  async cancelSchedule(collection: string, id: string): Promise<void> {
    await this.db.execute(
      'UPDATE documents SET next_publish_at = NULL, next_unpublish_at = NULL WHERE collection = ? AND id = ?',
      [collection, id],
    )
  }

  /** Get all documents with schedules that are due. Called by the scheduler worker. */
  async getDueSchedules(): Promise<DocumentRecord[]> {
    const now = new Date().toISOString()
    const rows = await this.db.query(
      'SELECT * FROM documents WHERE (next_publish_at IS NOT NULL AND next_publish_at <= ?) OR (next_unpublish_at IS NOT NULL AND next_unpublish_at <= ?)',
      [now, now],
    )
    return rows.map(row => ({
      id: row.id as string,
      collection: row.collection as string,
      published: row.published ? JSON.parse(row.published as string) : null,
      draft: row.draft ? JSON.parse(row.draft as string) : null,
      published_at: row.published_at as string | null,
      draft_updated_at: row.draft_updated_at as string | null,
      next_publish_at: row.next_publish_at as string | null,
      next_unpublish_at: row.next_unpublish_at as string | null,
    }))
  }

  // ─── Preview Tokens (Proposal 06 + 09) ─────────────────────────────────

  async createPreviewToken(collection: string, id: string, userId: string | null, expiresIn: string): Promise<{ token: string; expiresAt: string }> {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')

    const ttl = parseDuration(expiresIn)
    const expiresAt = new Date(Date.now() + ttl).toISOString()

    await this.db.execute(
      'INSERT INTO preview_tokens (token, document_id, collection, created_by, expires_at) VALUES (?, ?, ?, ?, ?)',
      [token, id, collection, userId, expiresAt],
    )
    return { token, expiresAt }
  }

  async validatePreviewToken(token: string): Promise<{ collection: string; id: string } | null> {
    const rows = await this.db.query(
      'SELECT * FROM preview_tokens WHERE token = ?',
      [token],
    )
    if (rows.length === 0) return null

    const expiresAt = rows[0].expires_at as string
    if (new Date(expiresAt) < new Date()) {
      // Token expired — clean it up
      await this.db.execute('DELETE FROM preview_tokens WHERE token = ?', [token])
      return null
    }

    return {
      collection: rows[0].collection as string,
      id: rows[0].document_id as string,
    }
  }

  async revokePreviewToken(token: string): Promise<void> {
    await this.db.execute('DELETE FROM preview_tokens WHERE token = ?', [token])
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  const result = { ...target }
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof result[key] === 'object' && result[key] !== null && !Array.isArray(result[key])) {
      result[key] = deepMerge(result[key] as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

function parseDuration(input: string): number {
  const match = input.match(/^(\d+)([smhdw])$/)
  if (!match) return 24 * 60 * 60 * 1000  // default 24h
  const [, num, unit] = match
  const multipliers: Record<string, number> = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 }
  return Number(num) * (multipliers[unit] ?? 3600000)
}
