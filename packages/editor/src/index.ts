// ─── @cms/editor — Editor UI Components ──────────────────────────────────────
// The editing interface. Renders in an iframe, communicates via postMessage.
// From Proposals 01 + 10.

import React from 'react'
import type { FieldDefinition } from '@cms/schema'
import type { ProtocolMessage } from '@cms/bridge'

export { EditorRoot } from './components/EditorRoot.js'
export { FieldInspector } from './components/FieldInspector.js'
export { DocumentTree } from './components/DocumentTree.js'
export { PublishControls } from './components/PublishControls.js'
export { MediaLibrary } from './components/MediaLibrary.js'
export { Toolbar } from './components/Toolbar.js'

// ─── Field Widget Registry ───────────────────────────────────────────────────

export interface FieldWidgetProps<T = unknown> {
  value: T
  onChange: (value: T) => void
  field: FieldDefinition
  disabled: boolean
  error: string | null
}

export type FieldWidget<T = unknown> = React.ComponentType<FieldWidgetProps<T>>

const widgetRegistry = new Map<string, FieldWidget>()

/** Register a widget for a field type */
export function registerWidget(type: string, widget: FieldWidget): void {
  widgetRegistry.set(type, widget)
}

/** Get the widget for a field type */
export function getWidget(type: string): FieldWidget | undefined {
  return widgetRegistry.get(type)
}

// ─── Built-in Widgets ────────────────────────────────────────────────────────

function StringWidget({ value, onChange, disabled }: FieldWidgetProps<string>) {
  return React.createElement('input', {
    type: 'text',
    value: value ?? '',
    onChange: (e: any) => onChange(e.target.value),
    disabled,
    style: { width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '4px' },
  })
}

function TextWidget({ value, onChange, disabled }: FieldWidgetProps<string>) {
  return React.createElement('textarea', {
    value: value ?? '',
    onChange: (e: any) => onChange(e.target.value),
    disabled,
    rows: 4,
    style: { width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '4px' },
  })
}

function NumberWidget({ value, onChange, disabled }: FieldWidgetProps<number>) {
  return React.createElement('input', {
    type: 'number',
    value: value ?? 0,
    onChange: (e: any) => onChange(Number(e.target.value)),
    disabled,
    style: { width: '100%', padding: '8px', border: '1px solid #ddd', borderRadius: '4px' },
  })
}

function BooleanWidget({ value, onChange, disabled }: FieldWidgetProps<boolean>) {
  return React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
    React.createElement('input', {
      type: 'checkbox',
      checked: value ?? false,
      onChange: (e: any) => onChange(e.target.checked),
      disabled,
    }),
    'Yes',
  )
}

function ImageWidget({ value, disabled }: FieldWidgetProps<any>) {
  return React.createElement('div', { style: { padding: '16px', border: '2px dashed #ddd', borderRadius: '4px', textAlign: 'center' } },
    value?.asset ? React.createElement('img', { src: value.asset.url, style: { maxWidth: '200px' } }) : 'No image',
    disabled ? null : React.createElement('button', { style: { display: 'block', margin: '8px auto' } }, 'Upload'),
  )
}

// Register built-in widgets
registerWidget('string', StringWidget as FieldWidget)
registerWidget('text', TextWidget as FieldWidget)
registerWidget('number', NumberWidget as FieldWidget)
registerWidget('boolean', BooleanWidget as FieldWidget)
registerWidget('image', ImageWidget as FieldWidget)
registerWidget('email', StringWidget as FieldWidget)
registerWidget('url', StringWidget as FieldWidget)
registerWidget('date', StringWidget as FieldWidget)
registerWidget('datetime', StringWidget as FieldWidget)
registerWidget('slug', StringWidget as FieldWidget)
