// ─── Init Command ─────────────────────────────────────────────────────────────
// Scaffolds a new CMS project. From Proposal 02.

import { mkdir, writeFile, access } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export async function initCommand(args: string[]) {
  const projectName = args[0] ?? 'my-cms'
  const targetDir = resolve(process.cwd(), projectName)

  // Check if directory exists
  try {
    await access(targetDir)
    console.error(`Directory ${projectName} already exists`)
    process.exit(1)
  } catch {
    // Good — doesn't exist
  }

  console.log(`\n  Creating CMS project: ${projectName}\n`)

  // Create directory structure
  await mkdir(join(targetDir, 'schema'), { recursive: true })
  await mkdir(join(targetDir, 'storage'), { recursive: true })
  await mkdir(join(targetDir, 'blocks'), { recursive: true })

  // package.json
  await writeFile(join(targetDir, 'package.json'), JSON.stringify({
    name: projectName,
    version: '0.1.0',
    type: 'module',
    scripts: {
      dev: 'cms dev',
      build: 'cms build',
      codegen: 'cms codegen',
      validate: 'cms validate',
    },
    dependencies: {
      '@cms/server': '^0.1.0',
      '@cms/schema': '^0.1.0',
      '@cms/bridge': '^0.1.0',
      '@cms/react': '^0.1.0',
    },
  }, null, 2))

  // cms.config.ts
  await writeFile(join(targetDir, 'cms.config.ts'), `import { defineConfig } from '@cms/schema'
import { pages } from './schema/pages.js'
import { posts } from './schema/posts.js'

export default defineConfig({
  collections: { pages, posts },
  database: {
    type: 'sqlite',
    url: './storage/cms.db',
  },
  storage: {
    type: 'local',
    dir: './storage/media',
    publicUrl: '/media',
  },
  editor: {
    url: '/editor',
  },
})
`)

  // schema/pages.ts
  await writeFile(join(targetDir, 'schema/pages.ts'), `import { defineCollection, defineField, blocks } from '@cms/schema'

export const pages = defineCollection({
  name: 'pages',
  fields: {
    title: defineField.string({ required: true, name: 'Title' }),
    slug: defineField.slug({ from: 'title', name: 'Slug' }),
    hero: defineField.image({ name: 'Hero Image' }),
    blocks: defineField.blocks({
      name: 'Content Blocks',
      of: [
        blocks.define('hero', {
          headline: defineField.string({ required: true }),
          background: defineField.image(),
        }),
        blocks.define('text', {
          body: defineField.blockText(),
        }),
        blocks.define('gallery', {
          images: defineField.array({ of: defineField.image() }),
        }),
      ],
    }),
  },
})
`)

  // schema/posts.ts
  await writeFile(join(targetDir, 'schema/posts.ts'), `import { defineCollection, defineField } from '@cms/schema'

export const posts = defineCollection({
  name: 'posts',
  fields: {
    title: defineField.string({ required: true, name: 'Title' }),
    slug: defineField.slug({ from: 'title', name: 'Slug' }),
    excerpt: defineField.text({ name: 'Excerpt' }),
    publishedAt: defineField.date({ name: 'Published Date' }),
    author: defineField.reference({ to: 'users', name: 'Author' }),
    body: defineField.blockText({ name: 'Body' }),
  },
})
`)

  // .gitignore
  await writeFile(join(targetDir, '.gitignore'), `node_modules/
storage/cms.db
storage/media/
schema/types.ts
dist/
`)

  // README
  await writeFile(join(targetDir, 'README.md'), `# ${projectName}

## Getting started

\`\`\`bash
npm install
npx @cms dev
\`\`\`

## Schema

Define content models in \`schema/\`. Run \`npx @cms codegen\` to generate types.

## API

- Content API: \`http://localhost:3001/api/content\`
- Editor: \`http://localhost:3001/editor\`
`)

  console.log(`  ✓ Created ${projectName}/`)
  console.log('  ✓ Schema files (pages.ts, posts.ts)')
  console.log('  ✓ cms.config.ts')
  console.log('  ✓ package.json')
  console.log('')
  console.log('  Next steps:')
  console.log(`    cd ${projectName}`)
  console.log('    npm install')
  console.log('    npx @cms dev')
  console.log('')
}
