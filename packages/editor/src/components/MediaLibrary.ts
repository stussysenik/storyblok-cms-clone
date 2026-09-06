// ─── Media Library ────────────────────────────────────────────────────────────
// Upload, browse, and manage assets. From Proposal 04.

import React from 'react' // eslint-disable-line

interface MediaLibraryProps {
  apiUrl: string
}

export function MediaLibrary({ apiUrl }: MediaLibraryProps) {
  const [assets, setAssets] = React.useState<any[]>([])
  const [search, setSearch] = React.useState('')

  React.useEffect(() => {
    fetch(`${apiUrl}/api/assets`)
      .then(r => r.json())
      .then(data => setAssets(data.data ?? []))
      .catch(() => {})
  }, [apiUrl])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const formData = new FormData()
    formData.append('file', file)

    await fetch(`${apiUrl}/api/assets`, { method: 'POST', body: formData })
    // Refresh list
    const res = await fetch(`${apiUrl}/api/assets`)
    const data = await res.json()
    setAssets(data.data ?? [])
  }

  return React.createElement('div', { style: { padding: '16px' } },
    React.createElement('div', { style: { display: 'flex', gap: '8px', marginBottom: '16px' } },
      React.createElement('input', {
        type: 'text', placeholder: 'Search assets...', value: search,
        onChange: (e: any) => setSearch(e.target.value),
        style: { flex: 1, padding: '8px', background: '#2a2a4a', border: '1px solid #444', color: '#eee', borderRadius: '4px' },
      }),
      React.createElement('label', {
        style: { padding: '8px 16px', background: '#3b82f6', color: 'white', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' },
      },
        'Upload',
        React.createElement('input', { type: 'file', onChange: handleUpload, style: { display: 'none' } }),
      ),
    ),
    React.createElement('div', {
      style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' },
    },
      ...assets.filter(a => a.filename?.toLowerCase().includes(search.toLowerCase())).map(asset =>
        React.createElement('div', {
          key: asset.id,
          style: { padding: '8px', background: '#2a2a4a', borderRadius: '4px', fontSize: '11px' },
        },
          React.createElement('div', { style: { width: '100%', height: '80px', background: '#1a1a2e', borderRadius: '4px', marginBottom: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, '📷'),
          React.createElement('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, asset.filename),
        ),
      ),
    ),
  )
}
