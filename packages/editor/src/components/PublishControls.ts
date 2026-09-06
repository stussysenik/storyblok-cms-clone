// ─── Publish Controls ────────────────────────────────────────────────────────
// Save draft, publish, schedule, rollback. From Proposal 06.

import React from 'react' // eslint-disable-line

interface PublishControlsProps {
  status: 'draft' | 'published' | 'scheduled'
  onPublish: () => void
  onUnpublish: () => void
  onDiscard: () => void
}

export function PublishControls({ status, onPublish, onUnpublish, onDiscard }: PublishControlsProps) {
  return React.createElement('div', {
    style: { padding: '16px', borderTop: '1px solid #333', display: 'flex', gap: '8px' },
  },
    React.createElement('div', { style: { flex: 1 } },
      React.createElement('span', {
        style: {
          display: 'inline-block', padding: '2px 8px', borderRadius: '10px',
          fontSize: '11px', background: status === 'published' ? '#16a34a' : '#f59e0b',
          color: 'white',
        },
      }, status === 'published' ? 'Published' : status === 'scheduled' ? 'Scheduled' : 'Draft'),
    ),
    status !== 'published' && React.createElement('button', {
      onClick: onPublish,
      style: {
        padding: '6px 16px', background: '#3b82f6', color: 'white',
        border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px',
      },
    }, 'Publish'),
    status === 'published' && React.createElement('button', {
      onClick: onUnpublish,
      style: {
        padding: '6px 16px', background: '#dc2626', color: 'white',
        border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px',
      },
    }, 'Unpublish'),
    React.createElement('button', {
      onClick: onDiscard,
      style: {
        padding: '6px 16px', background: 'transparent', color: '#999',
        border: '1px solid #555', borderRadius: '4px', cursor: 'pointer', fontSize: '12px',
      },
    }, 'Discard'),
  )
}
