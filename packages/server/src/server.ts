// ─── CMS Server ──────────────────────────────────────────────────────────────
// REST + WebSocket server. From Proposals 01, 04, 06, 07, 09.

import type { Schema } from '@cms/schema'
import type { StorageAdapter } from './storage.js'
import type { DatabaseAdapter } from './database.js'
import { ContentService } from './content-service.js'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'

const require = createRequire(import.meta.url)

export interface ServerConfig {
  schema: Schema
  database: DatabaseAdapter
  storage: StorageAdapter
  editorUrl?: string
  corsOrigins?: string[]
}

export interface ServerInstance {
  listen(port: number): Promise<void>
  close(): Promise<void>
  getContentService(): ContentService
  getStorage(): StorageAdapter
}

/**
 * Create the CMS server instance.
 */
export function createServer(config: ServerConfig): ServerInstance {
  const contentService = new ContentService(config.database)
  const { schema, storage } = config
  let server: any = null

  return {
    async listen(port: number) {
      const { createServer: createHttpServer } = await import('node:http')
      const httpServer = createHttpServer((req, res) => {
        handleRequest(req, res, { schema, contentService, storage, corsOrigins: config.corsOrigins })
      })

      // WebSocket upgrade for draft sync
      httpServer.on('upgrade', (req, socket, head) => {
        if (req.url === '/api/live') {
          handleWebSocket(req, socket, head)
        }
      })

      server = httpServer
      await new Promise<void>((resolve) => httpServer.listen(port, resolve))
      console.log(`  API: http://localhost:${port}/api/content`)
    },

    async close() {
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
      await config.database.close()
    },

    getContentService() {
      return contentService
    },

    getStorage() {
      return storage
    },
  }
}

// ─── Request Router ──────────────────────────────────────────────────────────

async function handleRequest(
  req: any,
  res: any,
  ctx: {
    schema: Schema
    contentService: ContentService
    storage: StorageAdapter
    corsOrigins?: string[]
  },
): Promise<void> {
  const url = new URL(req.url, `http://localhost`)
  const path = url.pathname

  // CORS
  const origin = req.headers.origin
  if (ctx.corsOrigins && origin && ctx.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  try {
    // ─── Content API ──────────────────────────────────────────────────────
    if (path.startsWith('/api/content/')) {
      await handleContentApi(req, res, url, ctx)
      return
    }

    // ─── Media / Assets ──────────────────────────────────────────────────
    if (path.startsWith('/api/assets')) {
      await handleAssetApi(req, res, url, ctx)
      return
    }

    // ─── Image Transforms ────────────────────────────────────────────────
    if (path.startsWith('/media/')) {
      await handleMediaRequest(req, res, url, ctx)
      return
    }

    // ─── URL Resolution ──────────────────────────────────────────────────
    if (path === '/api/resolve') {
      await handleResolve(req, res, url, ctx)
      return
    }

    // ─── Preview Token Validation ────────────────────────────────────────
    if (path === '/api/preview/validate') {
      await handlePreviewValidate(req, res, url, ctx)
      return
    }

    // ─── 404 ─────────────────────────────────────────────────────────────
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found' }))
  } catch (error: any) {
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: error.message }))
  }
}

// ─── Content API Handler ──────────────────────────────────────────────────────

async function handleContentApi(req: any, res: any, url: URL, ctx: any): Promise<void> {
  const parts = url.pathname.replace('/api/content/', '').split('/')
  const collection = parts[0]
  const id = parts[1]
  const action = parts[2]  // publish, unpublish, etc.

  const query = Object.fromEntries(url.searchParams)
  const isEdit = query.edit === '1'
  const previewToken = query.preview

  // Collection listing
  if (!collection) {
    res.writeHead(400)
    res.end(JSON.stringify({ error: 'Collection name required' }))
    return
  }

  // List documents
  if (req.method === 'GET' && !id) {
    const result = await ctx.contentService.listDocuments(collection, {
      filter: parseFilters(query),
      sort: query.sort,
      page: query.page ? Number(query.page) : undefined,
      pageSize: query.pageSize ? Number(query.pageSize) : undefined,
      fields: query.fields,
      locale: query.locale,
    })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      data: result.items.map((doc: any) => ({
        ...(doc.published ?? {}),
        _meta: {
          id: doc.id,
          collection: doc.collection,
          status: doc.published ? 'published' : 'draft',
          updatedAt: doc.published_at,
        },
      })),
      _meta: { total: result.total, page: result.page, pageSize: result.pageSize, hasNext: result.page * result.pageSize < result.total },
    }))
    return
  }

  // Single document
  if (req.method === 'GET' && id && !action) {
    // Validate preview token if present
    if (previewToken) {
      const valid = await ctx.contentService.validatePreviewToken(previewToken)
      if (!valid || valid.id !== id || valid.collection !== collection) {
        res.writeHead(401)
        res.end(JSON.stringify({ error: 'Invalid preview token' }))
        return
      }
    }

    const doc = await ctx.contentService.getDocument(collection, id, { draft: isEdit || !!previewToken })
    if (!doc) {
      res.writeHead(404)
      res.end(JSON.stringify({ error: 'Document not found' }))
      return
    }

    const data = (isEdit || previewToken) ? (doc.draft ?? doc.published) : doc.published
    if (!data) {
      res.writeHead(404)
      res.end(JSON.stringify({ error: 'No published content' }))
      return
    }

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': doc.published ? 'public, max-age=300, stale-while-revalidate=86400' : 'private, no-store',
    })
    res.end(JSON.stringify({
      data,
      _meta: {
        id: doc.id,
        collection: doc.collection,
        locale: query.locale ?? 'en',
        status: doc.published ? 'published' : 'draft',
        updatedAt: doc.published_at,
      },
    }))
    return
  }

  // Create document
  if (req.method === 'POST' && !id) {
    const body = await readJsonBody(req)
    const newId = body.id ?? crypto.randomUUID()
    const doc = await ctx.contentService.createDocument(collection, newId, body)
    res.writeHead(201, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: doc.draft, _meta: { id: newId, collection } }))
    return
  }

  // Update draft (PATCH)
  if (req.method === 'PATCH' && id && !action) {
    const body = await readJsonBody(req)
    const doc = await ctx.contentService.patchDraft(collection, id, body)
    if (!doc) {
      res.writeHead(404)
      res.end(JSON.stringify({ error: 'Document not found' }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: doc.draft, _meta: { id, collection } }))
    return
  }

  // Delete document
  if (req.method === 'DELETE' && id && !action) {
    const deleted = await ctx.contentService.deleteDocument(collection, id)
    res.writeHead(deleted ? 204 : 404)
    res.end()
    return
  }

  // Publishing actions
  if (req.method === 'POST' && id && action === 'publish') {
    const doc = await ctx.contentService.publish(collection, id)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: doc?.published, _meta: { id, collection, published: true } }))
    return
  }

  if (req.method === 'POST' && id && action === 'unpublish') {
    await ctx.contentService.unpublish(collection, id)
    res.writeHead(200)
    res.end(JSON.stringify({ published: false }))
    return
  }

  if (req.method === 'DELETE' && id && action === 'draft') {
    await ctx.contentService.discardDraft(collection, id)
    res.writeHead(200)
    res.end(JSON.stringify({ draft: null }))
    return
  }

  if (req.method === 'POST' && id && action === 'rollback') {
    const body = await readJsonBody(req)
    await ctx.contentService.rollback(collection, id, body.versionId)
    res.writeHead(200)
    res.end(JSON.stringify({ ok: true }))
    return
  }

  if (req.method === 'POST' && id && action === 'schedule') {
    const body = await readJsonBody(req)
    await ctx.contentService.schedule(collection, id, body)
    res.writeHead(200)
    res.end(JSON.stringify({ scheduled: true }))
    return
  }

  if (req.method === 'DELETE' && id && action === 'schedule') {
    await ctx.contentService.cancelSchedule(collection, id)
    res.writeHead(200)
    res.end(JSON.stringify({ cancelled: true }))
    return
  }

  if (req.method === 'POST' && id && action === 'preview-token') {
    const body = await readJsonBody(req)
    const result = await ctx.contentService.createPreviewToken(collection, id, null, body.expiresIn ?? '24h')
    res.writeHead(200)
    res.end(JSON.stringify({ token: result.token, url: `?preview=${result.token}`, expiresAt: result.expiresAt }))
    return
  }

  // Versions
  if (req.method === 'GET' && id && action === 'versions') {
    const versions = await ctx.contentService.getVersions(collection, id)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: versions }))
    return
  }

  if (req.method === 'GET' && id && parts[2] === 'versions' && parts[3]) {
    const version = await ctx.contentService.getVersion(collection, id, parts[3])
    if (!version) {
      res.writeHead(404)
      res.end(JSON.stringify({ error: 'Version not found' }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: version.data, _meta: { id: version.id, publishedAt: version.published_at } }))
    return
  }

  res.writeHead(404)
  res.end(JSON.stringify({ error: 'Unknown endpoint' }))
}

// ─── Asset API ────────────────────────────────────────────────────────────────

async function handleAssetApi(req: any, res: any, url: URL, ctx: any): Promise<void> {
  if (req.method === 'POST') {
    // Upload asset
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const buffer = Buffer.concat(chunks)
    const key = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`

    const storedUrl = await ctx.storage.put(key, buffer, req.headers['content-type'] ?? 'application/octet-stream')

    res.writeHead(201, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: key,
      filename: url.pathname.split('/').pop() ?? key,
      mimeType: req.headers['content-type'] ?? 'application/octet-stream',
      size: buffer.length,
      url: storedUrl,
    }))
    return
  }

  if (req.method === 'GET') {
    const key = url.pathname.replace('/api/assets/', '')
    const exists = await ctx.storage.exists(key)
    if (!exists) {
      res.writeHead(404)
      res.end(JSON.stringify({ error: 'Asset not found' }))
      return
    }
    const data = await ctx.storage.get(key)
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    res.end(data)
    return
  }

  res.writeHead(404)
  res.end()
}

// ─── Media / Image Transforms ────────────────────────────────────────────────

async function handleMediaRequest(req: any, res: any, url: URL, ctx: any): Promise<void> {
  const key = url.pathname.replace('/media/', '')
  const exists = await ctx.storage.exists(key)
  if (!exists) {
    res.writeHead(404)
    res.end('Not found')
    return
  }

  const original = await ctx.storage.get(key)
  const params = Object.fromEntries(url.searchParams)

  // If no transform params, serve original
  if (Object.keys(params).length === 0) {
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' })
    res.end(original)
    return
  }

  // Apply transforms via sharp (lazy-loaded)
  try {
    const sharpModule = await import(/* @vite-ignore */ 'sharp').catch(() => null)
    if (!sharpModule) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); res.end(original); return }
    const sharp: any = (sharpModule as any).default
    let pipeline = sharp(original)

    if (params.w || params.h) {
      pipeline = pipeline.resize(
        params.w ? Number(params.w) : undefined,
        params.h ? Number(params.h) : undefined,
        { fit: (params.fit as any) ?? 'cover' },
      )
    }

    if (params.fm) {
      switch (params.fm) {
        case 'webp': pipeline = pipeline.webp({ quality: Number(params.q) ?? 80 }); break
        case 'jpeg': pipeline = pipeline.jpeg({ quality: Number(params.q) ?? 80 }); break
        case 'png': pipeline = pipeline.png(); break
        case 'avif': pipeline = pipeline.avif({ quality: Number(params.q) ?? 60 }); break
      }
    }

    const result = await pipeline.toBuffer()
    res.writeHead(200, {
      'Content-Type': params.fm ? `image/${params.fm}` : 'image/jpeg',
      'Cache-Control': 'public, max-age=86400',
    })
    res.end(result)
  } catch {
    // If sharp not available or transform fails, serve original
    res.writeHead(200, { 'Content-Type': 'image/jpeg' })
    res.end(original)
  }
}

// ─── URL Resolution ──────────────────────────────────────────────────────────

async function handleResolve(_req: any, res: any, url: URL, _ctx: any): Promise<void> {
  const targetUrl = url.searchParams.get('url') ?? '/'
  // Simple resolution: /about → pages:about, / → pages:home
  const slug = targetUrl.replace(/^\//, '').replace(/\/$/, '')
  const collection = slug.includes('/') ? slug.split('/')[0] : 'pages'
  const id = slug.includes('/') ? slug.split('/').slice(1).join('/') : (slug || 'home')

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ collection, id }))
}

// ─── Preview Token Validation ─────────────────────────────────────────────────

async function handlePreviewValidate(_req: any, res: any, url: URL, ctx: any): Promise<void> {
  const token = url.searchParams.get('token')
  if (!token) {
    res.writeHead(400)
    res.end(JSON.stringify({ valid: false }))
    return
  }
  const result = await ctx.contentService.validatePreviewToken(token)
  res.writeHead(200)
  res.end(JSON.stringify({ valid: !!result, ...result }))
}

// ─── WebSocket (Draft Sync) ───────────────────────────────────────────────────

const wsClients = new Set<any>()

function handleWebSocket(req: any, socket: any, head: any): void {
  // Minimal WebSocket handshake (no ws library needed for basic functionality)
  const key = req.headers['sec-websocket-key']
  const accept = createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )

  wsClients.add(socket)

  socket.on('close', () => wsClients.add(socket))
  socket.on('error', () => wsClients.delete(socket))
}

/** Broadcast a draft update to all connected WebSocket clients */
export function broadcastDraftUpdate(collection: string, id: string, data: Record<string, unknown>): void {
  const message = JSON.stringify({ type: 'draft.updated', payload: { documentId: id, collection, data } })
  for (const client of wsClients) {
    try {
      client.write(encodeWebSocketFrame(message))
    } catch {
      wsClients.delete(client)
    }
  }
}

function encodeWebSocketFrame(data: string): Buffer {
  const payload = Buffer.from(data)
  const length = payload.length
  let header: Buffer

  if (length < 126) {
    header = Buffer.from([0x81, length])
  } else if (length < 65536) {
    header = Buffer.from([0x81, 126, (length >> 8) & 0xff, length & 0xff])
  } else {
    header = Buffer.from([0x81, 127, ...Array(8).fill(0)])
    header.writeBigUInt64BE(BigInt(length), 2)
  }
  return Buffer.concat([header, payload])
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseFilters(query: Record<string, string>): Record<string, string> {
  const filters: Record<string, string> = {}
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('filter__')) {
      filters[key.replace('filter__', '')] = value
    }
  }
  return filters
}

async function readJsonBody(req: any): Promise<any> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf-8')
  return text ? JSON.parse(text) : {}
}
