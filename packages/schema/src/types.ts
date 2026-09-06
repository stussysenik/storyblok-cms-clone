// ─── Core Schema Types ───────────────────────────────────────────────────────

/** All built-in field type identifiers */
export type FieldType =
  | 'string' | 'text' | 'number' | 'boolean'
  | 'date' | 'datetime' | 'email' | 'url' | 'slug'
  | 'image' | 'file' | 'link' | 'geopoint'
  | 'blockText'
  | 'object' | 'array' | 'blocks' | 'reference'

/** Comparison operators for conditional fields and filtering */
export type ComparisonOp = 'eq' | 'ne' | 'in' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'exists'

/** A validation rule — either built-in or custom */
export type ValidationRule =
  | { type: 'min'; value: number }
  | { type: 'max'; value: number }
  | { type: 'regex'; value: string }
  | { type: 'email' }
  | { type: 'url' }
  | { type: 'unique' }
  | { type: 'itemsMin'; value: number }
  | { type: 'itemsMax'; value: number }
  | { type: 'fn'; name: string; message?: string }

/** Access control for a field (roles that can read/write) */
export interface FieldAccess {
  read?: string[]
  update?: string[]
  create?: string[]
}

/** Conditional visibility config */
export interface ConditionalConfig {
  field: string
  operator: ComparisonOp
  value: unknown
}

/** Common config shared by all field types */
export interface BaseFieldConfig {
  name?: string
  required?: boolean
  description?: string
  defaultValue?: unknown
  localized?: boolean
  conditional?: ConditionalConfig
  validation?: ValidationRule[]
  access?: FieldAccess
}

// ─── Individual Field Definitions ───────────────────────────────────────────

export interface StringField extends BaseFieldConfig { type: 'string' }
export interface TextField extends BaseFieldConfig { type: 'text' }
export interface NumberField extends BaseFieldConfig { type: 'number' }
export interface BooleanField extends BaseFieldConfig { type: 'boolean' }
export interface DateField extends BaseFieldConfig { type: 'date' }
export interface DateTimeField extends BaseFieldConfig { type: 'datetime' }
export interface EmailField extends BaseFieldConfig { type: 'email' }
export interface UrlField extends BaseFieldConfig { type: 'url' }

export interface SlugField extends BaseFieldConfig {
  type: 'slug'
  from?: string  // field path to auto-generate from
}

export interface ImageField extends BaseFieldConfig {
  type: 'image'
  crops?: Array<{ name: string; aspectRatio?: string; width?: number; height?: number }>
  hotspot?: boolean
  altRequired?: boolean
}

export interface FileField extends BaseFieldConfig {
  type: 'file'
}

export interface LinkField extends BaseFieldConfig {
  type: 'link'
  enableTargetBlank?: boolean
  enableNoFollow?: boolean
}

export interface GeopointField extends BaseFieldConfig {
  type: 'geopoint'
}

export interface BlockTextField extends BaseFieldConfig {
  type: 'blockText'
}

export interface ObjectField extends BaseFieldConfig {
  type: 'object'
  fields: Record<string, FieldDefinition>
}

export interface ArrayField extends BaseFieldConfig {
  type: 'array'
  of: FieldDefinition
}

export interface BlocksField extends BaseFieldConfig {
  type: 'blocks'
  of: BlockType[]
}

export interface ReferenceField extends BaseFieldConfig {
  type: 'reference'
  to: string | string[]
  onDelete?: 'nullify' | 'cascade' | 'restrict'
}

/** Union of all field definitions */
export type FieldDefinition =
  | StringField | TextField | NumberField | BooleanField
  | DateField | DateTimeField | EmailField | UrlField | SlugField
  | ImageField | FileField | LinkField | GeopointField | BlockTextField
  | ObjectField | ArrayField | BlocksField | ReferenceField
  | CustomField

/** A custom field type registered via defineFieldType (Proposal 10) */
export interface CustomField extends BaseFieldConfig {
  type: 'custom'
  customTypeName: string
}

// ─── Blocks ────────────────────────────────────────────────────────────────

export interface BlockType {
  name: string
  fields: Record<string, FieldDefinition>
  validate?: (block: Record<string, unknown>) => { field: string; message: string } | null
}

export interface BlockUnion {
  type: 'blockUnion'
  variants: BlockType[]
}

// ─── Collections ───────────────────────────────────────────────────────────

export interface Collection {
  name: string
  fields: Record<string, FieldDefinition>
  system?: boolean
  reusable?: boolean
}

// ─── Schema ────────────────────────────────────────────────────────────────

export interface SchemaConfig {
  collections: Record<string, Collection>
  fields?: Record<string, unknown>  // custom field types
  validations?: Record<string, unknown>  // custom validations
}

export interface Schema {
  collections: Record<string, Collection>
  customFields: Map<string, unknown>
  customValidations: Map<string, unknown>
}
