// ─── Field Factory Functions ─────────────────────────────────────────────────
// These are the `defineField.*` functions from Proposals 01 + 03.

import type {
  FieldDefinition,
  StringField, TextField, NumberField, BooleanField,
  DateField, DateTimeField, EmailField, UrlField, SlugField,
  ImageField, FileField, LinkField, GeopointField, BlockTextField,
  ObjectField, ArrayField, BlocksField, ReferenceField,
  BaseFieldConfig, ImageField as ImageFieldType,
} from './types.js'

// Helper to build a field with common config applied
function makeField<T extends FieldDefinition>(type: T['type'], config: object = {}): T {
  return { type, ...config } as T
}

export const defineField = {
  /** Single-line text */
  string(config: Omit<StringField, 'type'> = {}): StringField {
    return makeField<StringField>('string', config)
  },

  /** Multi-line plain text (no formatting) */
  text(config: Omit<TextField, 'type'> = {}): TextField {
    return makeField<TextField>('text', config)
  },

  /** Integer or float */
  number(config: Omit<NumberField, 'type'> = {}): NumberField {
    return makeField<NumberField>('number', config)
  },

  /** True/false */
  boolean(config: Omit<BooleanField, 'type'> = {}): BooleanField {
    return makeField<BooleanField>('boolean', config)
  },

  /** ISO 8601 date (YYYY-MM-DD) */
  date(config: Omit<DateField, 'type'> = {}): DateField {
    return makeField<DateField>('date', config)
  },

  /** ISO 8601 datetime */
  datetime(config: Omit<DateTimeField, 'type'> = {}): DateTimeField {
    return makeField<DateTimeField>('datetime', config)
  },

  /** Validated email string */
  email(config: Omit<EmailField, 'type'> = {}): EmailField {
    return makeField<EmailField>('email', config)
  },

  /** Validated URL string */
  url(config: Omit<UrlField, 'type'> = {}): UrlField {
    return makeField<UrlField>('url', config)
  },

  /** URL-safe identifier, auto-generated from another field */
  slug(config: Omit<SlugField, 'type'> = {}): SlugField {
    return makeField<SlugField>('slug', config)
  },

  /** Image with alt text, focal point, and crops (Proposal 04) */
  image(config: Omit<ImageField, 'type'> = {}): ImageField {
    return makeField<ImageField>('image', {
      hotspot: true,
      altRequired: true,
      ...config,
    })
  },

  /** Generic file asset (any type) */
  file(config: Omit<FileField, 'type'> = {}): FileField {
    return makeField<FileField>('file', config)
  },

  /** Link: internal reference, external URL, or email (Proposal 03) */
  link(config: Omit<LinkField, 'type'> = {}): LinkField {
    return makeField<LinkField>('link', {
      enableTargetBlank: true,
      ...config,
    })
  },

  /** Latitude + longitude */
  geopoint(config: Omit<GeopointField, 'type'> = {}): GeopointField {
    return makeField<GeopointField>('geopoint', config)
  },

  /** Structured rich text (not HTML) — Portable-Text-style (Proposal 03) */
  blockText(config: Omit<BlockTextField, 'type'> = {}): BlockTextField {
    return makeField<BlockTextField>('blockText', config)
  },

  /** Inline group of fields (no separate collection) */
  object(config: Omit<ObjectField, 'type'>): ObjectField {
    return makeField<ObjectField>('object', config)
  },

  /** Ordered, homogeneous list */
  array(config: Omit<ArrayField, 'type'>): ArrayField {
    return makeField<ArrayField>('array', config)
  },

  /** Typed union — dynamic zone (Proposal 05) */
  blocks(config: Omit<BlocksField, 'type'>): BlocksField {
    return makeField<BlocksField>('blocks', config)
  },

  /** Reference to another document with integrity options (Proposal 03) */
  reference(config: Omit<ReferenceField, 'type'>): ReferenceField {
    return makeField<ReferenceField>('reference', {
      onDelete: 'nullify',
      ...config,
    })
  },

  /** Custom field type registered via defineFieldType (Proposal 10) */
  custom(customTypeName: string, config: Omit<BaseFieldConfig, 'type'> = {}): FieldDefinition {
    return { type: 'custom', customTypeName, ...config } as FieldDefinition
  },
}
