// ─── @cms/client — Framework-agnostic SDK ────────────────────────────────────
// From Proposal 07. Thin client for fetching content from any framework.

export interface ClientConfig {
  apiUrl: string
  defaultExpand?: string
  defaultLocale?: string
}

export interface GetOptions {
  expand?: string
  fields?: string
  locale?: string
  draft?: boolean
}

export interface ListOptions {
  filter?: Record<string, string>
  sort?: string
  page?: number
  pageSize?: number
  fields?: string
  expand?: string
  locale?: string
}

export interface ListResult<T = Record<string, unknown>> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface CmsClient {
  get<T = Record<string, unknown>>(collection: string, id: string, options?: GetOptions): Promise<T>
  list<T = Record<string, unknown>>(collection: string, options?: ListOptions): Promise<ListResult<T>>
  subscribe(collection: string, id: string, callback: (doc: Record<string, unknown>) => void): () => void
  create(collection: string, id: string, data: Record<string, unknown>): Promise<Record<string, unknown>>
  update(collection: string, id: string, data: Record<string, unknown>): Promise<Record<string, unknown>>
  delete(collection: string, id: string): Promise<void>
  publish(collection: string, id: string): Promise<Record<string, unknown>>
  resolveUrl(url: string): Promise<{ collection: string; id: string }>
}

export function createClient(config: ClientConfig): CmsClient {
  const { apiUrl } = config

  async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(`${apiUrl}${path}`, {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...options,
    })
    if (!response.ok) {
      throw new Error(`CMS API error: ${response.status} ${response.statusText}`)
    }
    return response.json()
  }

  function buildQuery(options: GetOptions | ListOptions): string {
    const params = new URLSearchParams()
    const opts = options as Record<string, unknown>

    if (opts.expand) params.set('expand', String(opts.expand))
    if (opts.fields) params.set('fields', String(opts.fields))
    if (opts.locale) params.set('locale', String(opts.locale))
    if (opts.draft) params.set('edit', '1')
    if (opts.filter) {
      for (const [key, value] of Object.entries(opts.filter as Record<string, string>)) {
        params.set(`filter__${key}`, value)
      }
    }
    if ('sort' in opts && opts.sort) params.set('sort', String(opts.sort))
    if ('page' in opts && opts.page) params.set('page', String(opts.page))
    if ('pageSize' in opts && opts.pageSize) params.set('pageSize', String(opts.pageSize))

    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  return {
    async get<T>(collection: string, id: string, options: GetOptions = {}): Promise<T> {
      const query = buildQuery(options)
      const result = await request<{ data: Record<string, unknown>; _meta: Record<string, unknown> }>(
        `/api/content/${collection}/${id}${query}`,
      )
      // Attach _meta to the data object
      return { ...result.data, _meta: result._meta } as T
    },

    async list<T>(collection: string, options: ListOptions = {}): Promise<ListResult<T>> {
      const query = buildQuery(options)
      const result = await request<{ data: Record<string, unknown>[]; _meta: { total: number; page: number; pageSize: number } }>(
        `/api/content/${collection}${query}`,
      )
      return {
        items: result.data as T[],
        total: result._meta.total,
        page: result._meta.page,
        pageSize: result._meta.pageSize,
      }
    },

    subscribe(collection: string, id: string, callback: (doc: Record<string, unknown>) => void): () => void {
      const wsUrl = apiUrl.replace(/^http/, 'ws')
      const ws = new WebSocket(`${wsUrl}/api/live`)

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'draft.updated' && msg.payload.collection === collection && msg.payload.documentId === id) {
          callback(msg.payload.data)
        }
      }

      return () => ws.close()
    },

    async create(collection: string, id: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
      return request(`/api/content/${collection}`, {
        method: 'POST',
        body: JSON.stringify({ id, ...data }),
      })
    },

    async update(collection: string, id: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
      return request(`/api/content/${collection}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      })
    },

    async delete(collection: string, id: string): Promise<void> {
      await request(`/api/content/${collection}/${id}`, { method: 'DELETE' })
    },

    async publish(collection: string, id: string): Promise<Record<string, unknown>> {
      return request(`/api/content/${collection}/${id}/publish`, { method: 'POST' })
    },

    async resolveUrl(url: string): Promise<{ collection: string; id: string }> {
      return request(`/api/resolve?url=${encodeURIComponent(url)}`)
    },
  }
}
