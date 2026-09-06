#!/usr/bin/env node
// ─── @cms/cli — Command Line Interface ───────────────────────────────────────
// From Proposal 02. The entry point for all developer interaction.

import { initCommand } from './commands/init.js'
import { devCommand } from './commands/dev.js'
import { codegenCommand } from './commands/codegen.js'
import { validateCommand } from './commands/validate.js'
import { seedCommand } from './commands/seed.js'

const args = process.argv.slice(2)
const command = args[0]

async function main() {
  switch (command) {
    case 'init':
      await initCommand(args.slice(1))
      break
    case 'dev':
      await devCommand(args.slice(1))
      break
    case 'codegen':
      await codegenCommand(args.slice(1))
      break
    case 'validate':
      await validateCommand(args.slice(1))
      break
    case 'seed':
      await seedCommand(args.slice(1))
      break
    case 'build':
      await codegenCommand(args.slice(1))
      console.log('Build complete')
      break
    default:
      console.log(`
  CMS CLI v0.1.0

  Usage:
    npx @cms/init <project>     Scaffold a new CMS project
    npx @cms dev                Start dev server (API + editor + schema watch)
    npx @cms codegen            Generate TypeScript types from schema
    npx @cms validate           Validate schema (exit 0/1 for CI)
    npx @cms seed <script>      Run a seed script against the API
    npx @cms build              Validate + generate types

  Options:
    --port <number>             Port for dev server (default: 3001)
    --config <path>             Path to cms.config.ts (default: ./cms.config.ts)
      `)
      process.exit(command ? 1 : 0)
  }
}

main().catch((error) => {
  console.error('Error:', error.message)
  process.exit(1)
})
