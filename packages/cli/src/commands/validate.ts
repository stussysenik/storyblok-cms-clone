// ─── Validate Command ─────────────────────────────────────────────────────────
// Validates schema for CI. From Proposal 02.

import { resolve } from 'node:path'

export async function validateCommand(_args: string[]) {
  const configPath = resolve(process.cwd(), 'cms.config.ts')

  try {
    // Dynamic import validates the schema at module load time
    const configModule = await import(configPath)
    const config = configModule.default ?? configModule
    const schema = config.schema

    if (!schema) {
      console.error('  ✗ No schema found')
      process.exit(1)
    }

    const collectionCount = Object.keys(schema.collections).length
    let fieldCount = 0
    for (const collection of Object.values(schema.collections as Record<string, any>)) {
      fieldCount += Object.keys(collection.fields).length
    }

    console.log(`  ✓ Schema valid (${collectionCount} collections, ${fieldCount} fields)`)
    process.exit(0)
  } catch (error: any) {
    console.error(`  ✗ Schema invalid: ${error.message}`)
    process.exit(1)
  }
}
