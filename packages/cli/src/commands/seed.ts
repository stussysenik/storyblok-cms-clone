// ─── Seed Command ─────────────────────────────────────────────────────────────
// Runs a seed script against the API. From Proposal 02.

import { resolve } from 'node:path'

export async function seedCommand(args: string[]) {
  const scriptPath = args[0]
  if (!scriptPath) {
    console.error('  Usage: npx @cms seed <script>')
    process.exit(1)
  }

  const script = await import(resolve(process.cwd(), scriptPath))

  if (typeof script.default === 'function') {
    await script.default()
    console.log('  ✓ Seed complete')
  } else if (typeof script.seed === 'function') {
    await script.seed()
    console.log('  ✓ Seed complete')
  } else {
    console.error('  ✗ Seed script must export a default function or named "seed"')
    process.exit(1)
  }
}
