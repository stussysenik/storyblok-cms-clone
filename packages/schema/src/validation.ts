// ─── Validation Engine ──────────────────────────────────────────────────────
// From Proposals 03 + 10. Validates document data against schema.

import type { Schema, Collection, FieldDefinition, ValidationRule } from './types.js'

export interface ValidationError {
  field: string
  message: string
  code: string
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationError[]
}

/**
 * Validate a document against its collection schema.
 */
export function validateDocument(
  schema: Schema,
  collectionName: string,
  data: Record<string, unknown>,
): ValidationResult {
  const collection = schema.collections[collectionName]
  if (!collection) {
    return { valid: false, errors: [{ field: '', message: `Unknown collection: ${collectionName}`, code: 'unknown_collection' }] }
  }

  const errors: ValidationError[] = []
  validateFields(collection.fields, data, '', schema, errors)
  return { valid: errors.length === 0, errors }
}

function validateFields(
  fields: Record<string, FieldDefinition>,
  data: Record<string, unknown>,
  pathPrefix: string,
  schema: Schema,
  errors: ValidationError[],
): void {
  for (const [key, field] of Object.entries(fields)) {
    const path = pathPrefix ? `${pathPrefix}.${key}` : key
    const value = data[key]

    // Required check
    if (field.required && (value === undefined || value === null)) {
      errors.push({ field: path, message: `${field.name || key} is required`, code: 'required' })
      continue
    }

    // Skip further validation if value is null/undefined and not required
    if (value === undefined || value === null) continue

    // Type-specific validation
    validateFieldType(field, value, path, errors)

    // Custom validation rules
    if (field.validation) {
      validateRules(field.validation, value, path, field.name || key, schema, errors)
    }
  }
}

function validateFieldType(
  field: FieldDefinition,
  value: unknown,
  path: string,
  errors: ValidationError[],
): void {
  switch (field.type) {
    case 'string':
    case 'text':
    case 'slug':
      if (typeof value !== 'string') {
        errors.push({ field: path, message: `Expected string, got ${typeof value}`, code: 'type_mismatch' })
      }
      break
    case 'number':
      if (typeof value !== 'number') {
        errors.push({ field: path, message: `Expected number, got ${typeof value}`, code: 'type_mismatch' })
      }
      break
    case 'boolean':
      if (typeof value !== 'boolean') {
        errors.push({ field: path, message: `Expected boolean, got ${typeof value}`, code: 'type_mismatch' })
      }
      break
    case 'email':
      if (typeof value !== 'string' || !value.includes('@')) {
        errors.push({ field: path, message: 'Invalid email address', code: 'invalid_email' })
      }
      break
    case 'url':
      if (typeof value !== 'string' || !value.match(/^https?:\/\//)) {
        errors.push({ field: path, message: 'Invalid URL', code: 'invalid_url' })
      }
      break
    case 'date':
      if (typeof value !== 'string' || isNaN(Date.parse(value))) {
        errors.push({ field: path, message: 'Invalid date', code: 'invalid_date' })
      }
      break
    case 'datetime':
      if (typeof value !== 'string' || isNaN(Date.parse(value))) {
        errors.push({ field: path, message: 'Invalid datetime', code: 'invalid_datetime' })
      }
      break
    case 'object':
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        validateFields(field.fields, value as Record<string, unknown>, path, { collections: {} } as Schema, errors)
      } else {
        errors.push({ field: path, message: 'Expected object', code: 'type_mismatch' })
      }
      break
    case 'array':
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          validateFieldType(field.of, value[i], `${path}[${i}]`, errors)
        }
      } else {
        errors.push({ field: path, message: 'Expected array', code: 'type_mismatch' })
      }
      break
    case 'blocks':
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          const block = value[i] as Record<string, unknown>
          if (!block._type || typeof block._type !== 'string') {
            errors.push({ field: `${path}[${i}]`, message: 'Block missing _type', code: 'missing_type' })
            continue
          }
          const variant = field.of.find(b => b.name === block._type)
          if (!variant) {
            errors.push({ field: `${path}[${i}]`, message: `Unknown block type: ${block._type}`, code: 'unknown_block' })
            continue
          }
          validateFields(variant.fields, block, `${path}[${i}]`, { collections: {} } as Schema, errors)
        }
      } else {
        errors.push({ field: path, message: 'Expected array of blocks', code: 'type_mismatch' })
      }
      break
    case 'reference':
      if (typeof value !== 'object' || value === null || !('_ref' in value)) {
        errors.push({ field: path, message: 'Expected reference object with _ref', code: 'invalid_reference' })
      }
      break
    case 'image':
    case 'file':
      if (typeof value !== 'object' || value === null || !('asset' in value)) {
        errors.push({ field: path, message: 'Expected asset reference', code: 'invalid_asset' })
      }
      break
    case 'link':
      if (typeof value !== 'object' || value === null || !('type' in value)) {
        errors.push({ field: path, message: 'Expected link object with type', code: 'invalid_link' })
      }
      break
    case 'geopoint':
      if (typeof value !== 'object' || value === null || !('lat' in value) || !('lng' in value)) {
        errors.push({ field: path, message: 'Expected geopoint with lat/lng', code: 'invalid_geopoint' })
      }
      break
    case 'blockText':
      if (!Array.isArray(value)) {
        errors.push({ field: path, message: 'Expected blockText array', code: 'type_mismatch' })
      }
      break
    case 'custom':
      // Custom validation handled via rules
      break
  }
}

function validateRules(
  rules: ValidationRule[],
  value: unknown,
  path: string,
  fieldName: string,
  schema: Schema,
  errors: ValidationError[],
): void {
  for (const rule of rules) {
    switch (rule.type) {
      case 'min':
        if (typeof value === 'string' && value.length < rule.value) {
          errors.push({ field: path, message: `${fieldName} must be at least ${rule.value} characters`, code: 'min' })
        } else if (typeof value === 'number' && value < rule.value) {
          errors.push({ field: path, message: `${fieldName} must be at least ${rule.value}`, code: 'min' })
        }
        break
      case 'max':
        if (typeof value === 'string' && value.length > rule.value) {
          errors.push({ field: path, message: `${fieldName} must be at most ${rule.value} characters`, code: 'max' })
        } else if (typeof value === 'number' && value > rule.value) {
          errors.push({ field: path, message: `${fieldName} must be at most ${rule.value}`, code: 'max' })
        }
        break
      case 'regex':
        if (typeof value === 'string' && !new RegExp(rule.value).test(value)) {
          errors.push({ field: path, message: `${fieldName} does not match pattern`, code: 'regex' })
        }
        break
      case 'email':
        if (typeof value === 'string' && !value.includes('@')) {
          errors.push({ field: path, message: `${fieldName} must be a valid email`, code: 'email' })
        }
        break
      case 'url':
        if (typeof value === 'string' && !value.match(/^https?:\/\/.+/)) {
          errors.push({ field: path, message: `${fieldName} must be a valid URL`, code: 'url' })
        }
        break
      case 'itemsMin':
        if (Array.isArray(value) && value.length < rule.value) {
          errors.push({ field: path, message: `${fieldName} must have at least ${rule.value} items`, code: 'items_min' })
        }
        break
      case 'itemsMax':
        if (Array.isArray(value) && value.length > rule.value) {
          errors.push({ field: path, message: `${fieldName} must have at most ${rule.value} items`, code: 'items_max' })
        }
        break
      case 'fn':
        // Custom validation functions are resolved at runtime via the validation registry
        // At schema-validation time, we skip them (they run on the server)
        break
    }
  }
}
