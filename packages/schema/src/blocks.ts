// ─── Block Factory ──────────────────────────────────────────────────────────
// From Proposals 01 + 05. Blocks are named, typed components.

import type { BlockType, BlockUnion, FieldDefinition } from './types.js'

/**
 * Define a single block type (e.g., "hero", "gallery", "text").
 * Each block instance gets a stable `_key` identity.
 */
export function define(
  name: string,
  fields: Record<string, FieldDefinition>,
  validate?: BlockType['validate'],
): BlockType {
  return { name, fields, validate }
}

/**
 * Create a union of block types for a blocks field.
 * This is the "dynamic zone" — an ordered array of typed components.
 */
export function union(variants: BlockType[]): BlockUnion {
  return { type: 'blockUnion', variants }
}

export const blocks = { define, union }
