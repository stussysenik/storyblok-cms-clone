// ─── Field Inspector ─────────────────────────────────────────────────────────
// Renders the form for the currently-selected field. From Proposal 01.

import React from 'react'
import { getWidget } from '../index.js'

interface FieldInspectorProps {
  selection: {
    fieldPath: string
    fieldType: string
    value: unknown
    docId: string
  } | null
  onChange: (fieldPath: string, value: unknown) => void
}

export function FieldInspector({ selection, onChange }: FieldInspectorProps) {
  if (!selection) {
    return React.createElement('div', {
      style: { textAlign: 'center', padding: '40px 20px', color: '#666' },
    },
      React.createElement('p', {}, 'Click a field on the page to edit it'),
    )
  }

  const { fieldPath, fieldType, value } = selection

  // Get the widget for this field type
  const Widget = getWidget(fieldType)

  return React.createElement('div', { style: { maxWidth: '400px', margin: '0 auto' } },
    React.createElement('div', { style: { marginBottom: '16px' } },
      React.createElement('label', { style: { display: 'block', fontSize: '12px', textTransform: 'uppercase', color: '#999', marginBottom: '4px' } }, fieldPath),
      React.createElement('div', { style: { fontSize: '10px', color: '#666' } }, `Type: ${fieldType}`),
    ),
    Widget
      ? React.createElement(Widget, {
          value,
          onChange: (newValue: unknown) => onChange(fieldPath, newValue),
          field: { type: fieldType } as any,
          disabled: false,
          error: null,
        })
      : React.createElement('div', { style: { padding: '12px', background: '#2a2a4a', borderRadius: '6px' } },
          `No widget for type: ${fieldType}`,
        ),
  )
}
