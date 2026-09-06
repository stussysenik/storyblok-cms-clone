// ─── Codegen Command ──────────────────────────────────────────────────────────
// Generates TypeScript types from schema. From Proposal 02.

import { resolve } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { generateTypes } from '@cms/schema'

export async function codegenCommand(_args: string[]) {
  const configPath = resolve(process.cwd(), 'cms.config.ts')

  // Load config
  const configModule = await import(configPath)
  const schema = configModule.default?.schema ?? configModule.schema

  if (!schema) {
    console.error('  ✗ No schema found in cms.config.ts')
    process.exit(1)
  }

  // Generate types
  const types = generateTypes(schema)

  // Write output
  await mkdir(resolve(process.cwd(), 'schema'), { recursive: true })
  await writeFile(resolve(process.cwd(), 'schema/types.ts'), types)

  console.log('  ✓ Generated schema/types.ts')
}
