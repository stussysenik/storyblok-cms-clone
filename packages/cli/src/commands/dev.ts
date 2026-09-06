// ─── Dev Command ──────────────────────────────────────────────────────────────
// Starts the dev server with schema watching. From Proposal 02.

import { resolve } from 'node:path'
import { watch } from 'node:fs'
import { SqliteDatabase } from '@cms/server'
import { createServer } from '@cms/server'
import { createLocalStorage } from '@cms/server'
import { generateTypes } from '@cms/schema'
import { writeFile, mkdir } from 'node:fs/promises'

export async function devCommand(args: string[]) {
  const port = Number(args.find((a, i) => args[i - 1] === '--port')) || 3001
  const configPath = args.find((a, i) => args[i - 1] === '--config') || './cms.config.ts'

  console.log('\n  CMS dev server v0.1.0\n')

  // Load config (dynamic import)
  const configModule = await import(resolve(process.cwd(), configPath))
  const config = configModule.default

  // Initialize database
  const db = new SqliteDatabase(config.database.url)
  await db.initialize({ collections: config.collections })

  // Initialize storage
  const storage = createLocalStorage(config.storage.dir, config.storage.publicUrl)

  // Create and start server
  const server = createServer({
    schema: config.schema ?? configModule.schema,
    database: db,
    storage,
  })

  await server.listen(port)

  // Generate types
  const types = generateTypes(config.schema ?? configModule.schema)
  await mkdir(resolve(process.cwd(), 'schema'), { recursive: true })
  await writeFile(resolve(process.cwd(), 'schema/types.ts'), types)

  console.log('  ✓ Schema validated')
  console.log(`  ✓ Database ready (sqlite: ${config.database.url})`)
  console.log(`  ✓ Media storage ready (${config.storage.dir})`)
  console.log('')
  console.log(`  API:        http://localhost:${port}/api/content`)
  console.log(`  Editor:     http://localhost:${port}/editor`)
  console.log('  Types:      watching schema/ for changes...')
  console.log('')
  console.log('  Add to your frontend:')
  console.log('    import { createBridge } from "@cms/bridge"')
  console.log(`    createBridge({ apiUrl: 'http://localhost:${port}' })`)
  console.log('')

  // Watch schema for changes
  const schemaDir = resolve(process.cwd(), 'schema')
  let debounce: ReturnType<typeof setTimeout> | null = null

  watch(schemaDir, { recursive: true }, (_event, filename) => {
    if (!filename?.endsWith('.ts')) return

    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(async () => {
      try {
        // Re-import schema
        const fresh = await import(resolve(process.cwd(), configPath) + '?t=' + Date.now())
        const newTypes = generateTypes(fresh.default.schema ?? fresh.schema)
        await writeFile(resolve(process.cwd(), 'schema/types.ts'), newTypes)
        console.log(`  ✓ Types regenerated (${filename} changed)`)
      } catch (error: any) {
        console.log(`  ✗ Schema error: ${error.message}`)
      }
    }, 500)
  })

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n  Shutting down...')
    await server.close()
    process.exit(0)
  })
}
