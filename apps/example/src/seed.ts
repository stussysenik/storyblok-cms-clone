// ─── Seed Script ──────────────────────────────────────────────────────────────
// Creates sample content demonstrating the schema.

import { SqliteDatabase, createLocalStorage, createServer } from '@cms/server'
import { schema } from './schema.js'

async function main() {
  console.log('  Seeding database...\n')

  const db = new SqliteDatabase('./storage/cms.db')
  await db.initialize(schema)
  const storage = createLocalStorage('./storage/media', '/media')
  const server = createServer({ schema, database: db, storage })

  const content = server.getContentService()

  // Create users
  await content.createDocument('users', 'user_1', {
    name: 'Jane Smith',
    email: 'jane@example.com',
    bio: 'Technical writer and developer advocate.',
  })
  console.log('  ✓ Created user: Jane Smith')

  await content.createDocument('users', 'user_2', {
    name: 'John Doe',
    email: 'john@example.com',
    bio: 'Full-stack developer.',
  })
  console.log('  ✓ Created user: John Doe')

  // Create pages
  await content.createDocument('pages', 'home', {
    title: 'Welcome to Our Site',
    slug: 'home',
    description: 'The homepage of our amazing website.',
    featured: true,
    hero: { _type: 'image', asset: { _ref: 'placeholder' }, alt: 'Hero image' },
    tags: ['featured', 'landing'],
    blocks: [
      {
        _type: 'hero',
        _key: 'a1b2c3',
        headline: 'Build Something Amazing',
        subheadline: 'Our platform helps you create beautiful content.',
        background: null,
        cta: { type: 'external', url: '/signup' },
      },
      {
        _type: 'text',
        _key: 'd4e5f6',
        body: [
          {
            _type: 'block',
            style: 'normal',
            children: [{ _type: 'span', text: 'This is rich structured text, not HTML.', marks: [] }],
          },
        ],
      },
      {
        _type: 'gallery',
        _key: 'g7h8i9',
        title: 'Our Work',
        images: [],
        layout: 'grid',
      },
    ],
  })
  console.log('  ✓ Created page: home')

  await content.createDocument('pages', 'about', {
    title: 'About Us',
    slug: 'about',
    description: 'Learn more about our company.',
    address: { street: '123 Main St', city: 'San Francisco', country: 'USA' },
    tags: ['company'],
    blocks: [],
  })
  console.log('  ✓ Created page: about')

  // Create posts
  await content.createDocument('posts', 'getting-started', {
    title: 'Getting Started with Our CMS',
    slug: 'getting-started',
    excerpt: 'A quick guide to setting up your first project.',
    author: { _type: 'reference', _ref: 'user_1' },
    category: 'tech',
    tags: ['cms', 'tutorial'],
    publishedAt: '2025-01-15',
    body: [
      {
        _type: 'block',
        style: 'h1',
        children: [{ _type: 'span', text: 'Getting Started', marks: ['strong'] }],
      },
      {
        _type: 'block',
        style: 'normal',
        children: [{ _type: 'span', text: 'Welcome to the CMS. This is your first post.', marks: [] }],
      },
    ],
  })
  console.log('  ✓ Created post: getting-started')

  await content.createDocument('posts', 'visual-editing', {
    title: 'Visual Editing Explained',
    slug: 'visual-editing',
    excerpt: 'How the bridge connects editor to page.',
    author: { _type: 'reference', _ref: 'user_2' },
    category: 'design',
    tags: ['visual-editing', 'bridge'],
    publishedAt: '2025-02-01',
    body: [],
  })
  console.log('  ✓ Created post: visual-editing')

  // Publish the home page
  await content.publish('pages', 'home')
  console.log('  ✓ Published page: home')

  console.log('\n  Seed complete! Start the server with: npm run dev\n')
  await db.close()
}

main().catch(console.error)
