// ─── @cms/svelte — Svelte Adapter ─────────────────────────────────────────────
// Thin wrapper around the bridge for Svelte. From Proposal 01.

export { createBridge } from '@cms/bridge'
export type { BridgeConfig, BridgeInstance } from '@cms/bridge'
export { createClient } from '@cms/client'

/**
 * Generate data-* attributes for a field. Use with Svelte's spread syntax:
 *
 * ```svelte
 * <h1 {...$field(doc, 'title')}>{doc.title}</h1>
 * ```
 */
export function field(
  doc: Record<string, unknown>,
  path: string,
): Record<string, string> {
  const docId = (doc as any).id ?? (doc as any)._id ?? ''
  return {
    'data-cms-doc': docId,
    'data-cms-field': `${docId}.${path}`,
    'data-cms-field-type': inferFieldType(doc, path),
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
    if ((value as any).asset) return 'image'
    return 'object'
  }
  return 'string'
}

/**
 * Svelte action for the bridge. Use in onMount:
 *
 * ```svelte
 * <script>
 *   import { bridge } from '@cms/svelte'
 *   const bridgeInstance = bridge({ apiUrl: 'http://localhost:3001' })
 * </script>
 * ```
 */
export async function bridge(config: any) {
  const { createBridge } = await import('@cms/bridge')
  return createBridge(config)
}
