// ─── Schema Definition ──────────────────────────────────────────────────────
// Top-level schema assembly. From Proposal 01.

import type { Schema, SchemaConfig, Collection, FieldDefinition } from './types.js'

/**
 * Define a content collection (e.g., "pages", "posts").
 * A collection is a named set of fields.
 */
export function defineCollection(config: Collection): Collection {
  return config
}

/**
 * Define the full schema — all collections, custom fields, and validations.
 */
export function defineSchema(config: SchemaConfig): Schema {
  // Auto-create the built-in assets collection (Proposal 04)
  const collections: Record<string, Collection> = {
    assets: {
      name: 'assets',
      system: true,
      fields: {
        filename: { type: 'string', required: true, name: 'Filename' },
        mimeType: { type: 'string', required: true, name: 'MIME Type' },
        size: { type: 'number', required: true, name: 'Size (bytes)' },
        width: { type: 'number', name: 'Width' },
        height: { type: 'number', name: 'Height' },
        duration: { type: 'number', name: 'Duration' },
        title: { type: 'string', localized: true, name: 'Title' },
        alt: { type: 'string', required: true, localized: true, name: 'Alt Text' },
        description: { type: 'text', localized: true, name: 'Description' },
        credit: { type: 'string', name: 'Credit' },
        tags: { type: 'array', of: { type: 'string' }, name: 'Tags' },
        hotspot: {
          type: 'object',
          name: 'Hotspot',
          fields: {
            x: { type: 'number' },
            y: { type: 'number' },
            height: { type: 'number' },
            width: { type: 'number' },
          },
        },
      },
    },
    ...config.collections,
  }

  return {
    collections,
    customFields: new Map(Object.entries(config.fields ?? {})),
    customValidations: new Map(Object.entries(config.validations ?? {})),
  }
}

/**
 * Lookup a field definition by path within a collection.
 * Supports nested paths like "blocks[_key].headline".
 */
export function getFieldAtPath(collection: Collection, path: string): FieldDefinition | null {
  const segments = parseFieldPath(path)
  let current: FieldDefinition | undefined

  for (const segment of segments) {
    if (!current) {
      current = collection.fields[segment]
    } else if (current.type === 'object') {
      current = current.fields[segment]
    } else if (current.type === 'array') {
      current = current.of
    } else if (current.type === 'blocks') {
      // For blocks, look up the field in the matching variant
      const blockMatch = path.match(/blocks\[([^\]]+)\]/)
      // This is a simplification — full implementation needs runtime block type resolution
      return null
    } else {
      return null
    }
  }

  return current ?? null
}

/** Parse a dotted path into segments, preserving bracket notation */
function parseFieldPath(path: string): string[] {
  const segments: string[] = []
  let current = ''
  let depth = 0

  for (const char of path) {
    if (char === '[') {
      if (depth === 0 && current) {
        segments.push(current)
        current = ''
      }
      depth++
    } else if (char === ']') {
      depth--
      if (depth === 0) {
        segments.push(current)
        current = ''
        continue
      }
    } else if (char === '.' && depth === 0) {
      if (current) {
        segments.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (current) segments.push(current)
  return segments
}
