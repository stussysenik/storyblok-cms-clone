// ─── Document Tree ────────────────────────────────────────────────────────────
// Outline of the page's block structure. Reorderable. From Proposal 01 + 05.

import React from 'react' // eslint-disable-line

interface DocumentTreeProps {
  document: Record<string, unknown>
  onSelect: (fieldPath: string) => void
  onMove: (blockKey: string, toIndex: number) => void
}

export function DocumentTree({ document, onSelect, onMove }: DocumentTreeProps) {
  const blocks = (document as any).blocks as any[] | undefined

  if (!blocks || blocks.length === 0) {
    return React.createElement('div', { style: { textAlign: 'center', padding: '40px', color: '#666' } }, 'No blocks')
  }

  return React.createElement('div', { style: { maxWidth: '400px', margin: '0 auto' } },
    React.createElement('h3', { style: { fontSize: '14px', marginBottom: '12px' } }, 'Document Blocks'),
    React.createElement('div', {},
      ...blocks.map((block, index) =>
        React.createElement('div', {
          key: block._key,
          style: {
            padding: '8px 12px', marginBottom: '4px',
            background: '#2a2a4a', borderRadius: '4px',
            cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
          },
          onClick: () => onSelect(`blocks[${block._key}]`),
        },
          React.createElement('span', {}, `${block._type} (${block._key?.slice(0, 6)})`),
          React.createElement('span', { style: { fontSize: '11px', color: '#999' } },
            React.createElement('button', {
              onClick: (e: any) => { e.stopPropagation(); index > 0 && onMove(block._key, index - 1) },
              disabled: index === 0,
              style: { background: 'none', border: 'none', color: '#999', cursor: 'pointer', padding: '0 4px' },
            }, '↑'),
            React.createElement('button', {
              onClick: (e: any) => { e.stopPropagation(); index < blocks.length - 1 && onMove(block._key, index + 1) },
              disabled: index === blocks.length - 1,
              style: { background: 'none', border: 'none', color: '#999', cursor: 'pointer', padding: '0 4px' },
            }, '↓'),
          ),
        ),
      ),
    ),
  )
}
