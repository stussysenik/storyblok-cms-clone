// ─── Example Schema ───────────────────────────────────────────────────────────
// Demonstrates all 18 field types from Proposals 01 + 03.

import { defineSchema, defineCollection, defineField, blocks } from '@cms/schema'

export const pages = defineCollection({
  name: 'pages',
  fields: {
    title: defineField.string({ required: true, name: 'Title' }),
    slug: defineField.slug({ from: 'title', name: 'Slug' }),
    description: defineField.text({ name: 'Description' }),
    featured: defineField.boolean({ name: 'Featured', defaultValue: false }),
    publishedAt: defineField.date({ name: 'Published Date' }),
    updatedAt: defineField.datetime({ name: 'Updated At' }),
    contactEmail: defineField.email({ name: 'Contact Email' }),
    website: defineField.url({ name: 'Website URL' }),
    hero: defineField.image({
      name: 'Hero Image',
      hotspot: true,
      altRequired: true,
      crops: [{ name: 'og', aspectRatio: '16:9' }, { name: 'thumbnail', width: 400 }],
    }),
    attachment: defineField.file({ name: 'Attachment' }),
    cta: defineField.link({ name: 'Call to Action', enableTargetBlank: true }),
    location: defineField.geopoint({ name: 'Location' }),
    intro: defineField.blockText({ name: 'Introduction' }),
    address: defineField.object({
      name: 'Address',
      fields: {
        street: defineField.string({ name: 'Street' }),
        city: defineField.string({ name: 'City' }),
        country: defineField.string({ name: 'Country' }),
      },
    }),
    tags: defineField.array({
      name: 'Tags',
      of: defineField.string(),
      validation: [{ type: 'itemsMin', value: 1 }, { type: 'itemsMax', value: 10 }],
    }),
    relatedPosts: defineField.array({
      name: 'Related Posts',
      of: defineField.reference({ to: 'posts', onDelete: 'nullify' }),
    }),
    blocks: defineField.blocks({
      name: 'Content Blocks',
      of: [
        blocks.define('hero', {
          headline: defineField.string({ required: true, name: 'Headline' }),
          subheadline: defineField.text({ name: 'Subheadline' }),
          background: defineField.image({ name: 'Background' }),
          cta: defineField.link({ name: 'CTA' }),
        }),
        blocks.define('text', {
          body: defineField.blockText({ name: 'Body' }),
        }),
        blocks.define('gallery', {
          title: defineField.string({ name: 'Gallery Title' }),
          images: defineField.array({
            name: 'Images',
            of: defineField.image({ hotspot: true }),
          }),
          layout: defineField.string({ name: 'Layout' }),
        }),
        blocks.define('features', {
          title: defineField.string({ name: 'Section Title' }),
          features: defineField.array({
            name: 'Features',
            of: defineField.object({
              name: 'Feature',
              fields: {
                title: defineField.string({ name: 'Title' }),
                description: defineField.text({ name: 'Description' }),
                icon: defineField.image({ name: 'Icon' }),
              },
            }),
          }),
        }),
      ],
    }),
  },
})

export const posts = defineCollection({
  name: 'posts',
  fields: {
    title: defineField.string({ required: true, name: 'Title' }),
    slug: defineField.slug({ from: 'title', name: 'Slug' }),
    excerpt: defineField.text({ name: 'Excerpt' }),
    author: defineField.reference({
      to: 'users',
      name: 'Author',
      onDelete: 'nullify',
    }),
    category: defineField.string({
      name: 'Category',
      name: 'Category',
      defaultValue: 'general',
    }),
    tags: defineField.array({ name: 'Tags', of: defineField.string() }),
    publishedAt: defineField.date({ name: 'Published Date' }),
    body: defineField.blockText({ name: 'Body' }),
  },
})

export const users = defineCollection({
  name: 'users',
  fields: {
    name: defineField.string({ required: true, name: 'Name' }),
    email: defineField.email({ required: true, name: 'Email' }),
    bio: defineField.text({ name: 'Bio' }),
    avatar: defineField.image({ name: 'Avatar', altRequired: false }),
  },
})

export const schema = defineSchema({
  collections: { pages, posts, users },
})
