// ─── @cms/react — React Adapter ──────────────────────────────────────────────
// Thin wrapper around the bridge for ergonomic React use. From Proposal 01.

import { createBridge, type BridgeConfig, type BridgeInstance } from '@cms/bridge'
import { createClient, type CmsClient } from '@cms/client'
import { useEffect, useRef, useState, useCallback } from 'react'

// Re-export for convenience
export { createBridge } from '@cms/bridge'
export type { BridgeConfig, BridgeInstance, FieldSelection } from '@cms/bridge'
export { createClient } from '@cms/client'

/**
 * Generate the data-* attributes for a field on a document.
 * Use this in your JSX to annotate elements for visual editing.
 *
 * ```tsx
 * <h1 {...field(doc, 'title')}>{doc.title}</h1>
 * ```
 */
export function field(
  doc: Record<string, unknown>,
  path: string,
): { 'data-cms-doc': string; 'data-cms-field': string; 'data-cms-field-type': string } {
  const docId = (doc as any).id ?? (doc as any)._id ?? ''
  const fieldType = inferFieldType(doc, path)
  return {
    'data-cms-doc': docId,
    'data-cms-field': `${docId}.${path}`,
    'data-cms-field-type': fieldType,
  }
}

/**
 * Generate block annotation attributes.
 */
export function block(
  docId: string,
  blockType: string,
  blockKey: string,
): { 'data-cms-block': string; 'data-cms-doc': string } {
  return {
    'data-cms-block': `${blockType}:${blockKey}`,
    'data-cms-doc': docId,
  }
}

function inferFieldType(doc: Record<string, unknown>, path: string): string {
  const value = path.split('.').reduce<any>((obj, key) => obj?.[key], doc)
  if (value === null || value === undefined) return 'string'
  if (typeof value === 'string') return 'string'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'object') {
    if ((value as any)._type === 'image') return 'image'
    if ((value as any)._type === 'reference') return 'reference'
    if ((value as any).asset) return 'image'
    return 'object'
  }
  return 'string'
}

// ─── React Hooks (Proposal 07) ───────────────────────────────────────────────

export interface UseDocumentOptions {
  expand?: string
  locale?: string
}

export interface UseDocumentResult<T = Record<string, unknown>> {
  data: T | null
  loading: boolean
  error: Error | null
  refetch: () => Promise<void>
}

/**
 * Fetch a single document with live updates.
 * Auto-switches to draft in edit/preview mode.
 */
export function useDocument<T = Record<string, unknown>>(
  collection: string,
  id: string,
  options: UseDocumentOptions = {},
): UseDocumentResult<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const clientRef = useRef<CmsClient | null>(null)

  const fetchDoc = useCallback(async () => {
    try {
      setLoading(true)
      const client = clientRef.current ?? (clientRef.current = createClient({
        apiUrl: (window as any).__CMS_API_URL__ ?? 'http://localhost:3001',
      }))

      const isEdit = new URLSearchParams(window.location.search).has('edit')
      const result = await client.get(collection, id, {
        ...options,
        draft: isEdit,
      })
      setData(result as T)
      setError(null)
    } catch (e: any) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [collection, id, options.expand, options.locale])

  useEffect(() => {
    fetchDoc()
  }, [fetchDoc])

  return { data, loading, error, refetch: fetchDoc }
}

export interface UseCollectionOptions {
  filter?: Record<string, string>
  sort?: string
  pageSize?: number
  fields?: string
  locale?: string
}

export interface UseCollectionResult<T = Record<string, unknown>> {
  data: T[]
  loading: boolean
  error: Error | null
  total: number
  refetch: () => Promise<void>
}

/**
 * Fetch a collection of documents with filtering.
 */
export function useCollection<T = Record<string, unknown>>(
  collection: string,
  options: UseCollectionOptions = {},
): UseCollectionResult<T> {
  const [data, setData] = useState<T[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const clientRef = useRef<CmsClient | null>(null)

  const fetchDocs = useCallback(async () => {
    try {
      setLoading(true)
      const client = clientRef.current ?? (clientRef.current = createClient({
        apiUrl: (window as any).__CMS_API_URL__ ?? 'http://localhost:3001',
      }))

      const result = await client.list(collection, options)
      setData(result.items as T[])
      setTotal(result.total)
      setError(null)
    } catch (e: any) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [collection, JSON.stringify(options)])

  useEffect(() => {
    fetchDocs()
  }, [fetchDocs])

  return { data, loading, error, total, refetch: fetchDocs }
}

/**
 * Hook to initialize the bridge in a React app.
 */
export function useBridge(config: Omit<BridgeConfig, 'onUpdate'> & {
  onUpdate?: (doc: Record<string, unknown>) => void
}): BridgeInstance | null {
  const bridgeRef = useRef<BridgeInstance | null>(null)

  useEffect(() => {
    if (bridgeRef.current) return

    bridgeRef.current = createBridge({
      ...config,
      onUpdate: config.onUpdate ?? (() => {}),
    })

    return () => {
      bridgeRef.current?.destroy()
      bridgeRef.current = null
    }
  }, [config.apiUrl, config.enabled])

  return bridgeRef.current
}
