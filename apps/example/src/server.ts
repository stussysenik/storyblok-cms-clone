// ─── Example Server ───────────────────────────────────────────────────────────
// Demonstrates the full server setup with all proposals wired together.

import { SqliteDatabase, createServer, createLocalStorage } from '@cms/server'
import { Scheduler } from '@cms/server'
import { schema } from './schema.js'

async function main() {
  const port = Number(process.env.PORT) || 3001

  console.log('\n  CMS Example Server v0.1.0\n')

  // Initialize database with SQLite
  const db = new SqliteDatabase('./storage/cms.db')
  await db.initialize(schema)

  // Initialize local file storage for media
  const storage = createLocalStorage('./storage/media', '/media')

  // Create and start the CMS server
  const server = createServer({ schema, database: db, storage })
  await server.listen(port)

  // Start the scheduler for scheduled publishes
  const scheduler = new Scheduler(server.getContentService())
  scheduler.start()

  console.log('  ✓ Schema validated (3 collections, 18+ field types)')
  console.log('  ✓ Database ready (sqlite: ./storage/cms.db)')
  console.log('  ✓ Media storage ready (./storage/media)')
  console.log('')
  console.log(`  API:        http://localhost:${port}/api/content`)
  console.log(`  Editor:     http://localhost:${port}/editor`)
  console.log(`  Media:      http://localhost:${port}/media/:key`)
  console.log('')
  console.log('  Example queries:')
  console.log(`    curl http://localhost:${port}/api/content/pages`)
  console.log(`    curl http://localhost:${port}/api/content/pages/home`)
  console.log(`    curl "http://localhost:${port}/api/content/posts?category=tech"`)
  console.log(`    curl "http://localhost:${port}/api/content/posts?sort=publishedAt:desc"`)
  console.log(`    curl -X POST http://localhost:${port}/api/content/pages/home/publish`)
  console.log('')

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n  Shutting down...')
    scheduler.stop()
    await server.close()
    process.exit(0)
  })
}

main().catch(console.error)
