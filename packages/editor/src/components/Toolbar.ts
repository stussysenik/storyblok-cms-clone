// ─── Toolbar ─────────────────────────────────────────────────────────────────
// Top toolbar with panel switching and actions. From Proposal 01.

import React from 'react' // eslint-disable-line

interface ToolbarProps {
  activePanel: 'inspector' | 'tree' | 'media'
  onPanelChange: (panel: 'inspector' | 'tree' | 'media') => void
  onPublish: () => void
  onUndo: () => void
  onRedo: () => void
}

export function Toolbar({ activePanel, onPanelChange, onPublish, onUndo, onRedo }: ToolbarProps) {
  return React.createElement('div', {
    style: {
      display: 'flex', alignItems: 'center', padding: '8px 12px',
      borderBottom: '1px solid #333', gap: '8px',
    },
  },
    // Logo
    React.createElement('span', { style: { fontWeight: 'bold', fontSize: '14px', marginRight: '16px' } }, 'CMS Editor'),

    // Panel tabs
    React.createElement('div', { style: { display: 'flex', gap: '4px' } },
      ...(['inspector', 'tree', 'media'] as const).map(panel =>
        React.createElement('button', {
          key: panel,
          onClick: () => onPanelChange(panel),
          style: {
            padding: '4px 12px',
            background: activePanel === panel ? '#3b82f6' : 'transparent',
            color: activePanel === panel ? 'white' : '#999',
            border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px',
            textTransform: 'capitalize',
          },
        }, panel),
      ),
    ),

    // Spacer
    React.createElement('div', { style: { flex: 1 } }),

    // Actions
    React.createElement('button', {
      onClick: onUndo,
      style: { padding: '4px 8px', background: 'none', border: '1px solid #555', color: '#999', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' },
    }, '↩ Undo'),
    React.createElement('button', {
      onClick: onRedo,
      style: { padding: '4px 8px', background: 'none', border: '1px solid #555', color: '#999', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' },
    }, '↪ Redo'),
    React.createElement('button', {
      onClick: onPublish,
      style: { padding: '4px 12px', background: '#16a34a', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' },
    }, 'Publish'),
  )
}
