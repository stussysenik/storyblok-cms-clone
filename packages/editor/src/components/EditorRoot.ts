// ─── Editor Root ──────────────────────────────────────────────────────────────
// The main editor application component. Renders in an iframe.

import React, { useState, useEffect, useCallback } from 'react'
import type { ProtocolMessage } from '@cms/bridge'
import { FieldInspector } from './FieldInspector.js'
import { DocumentTree } from './DocumentTree.js'
import { PublishControls } from './PublishControls.js'
import { Toolbar } from './Toolbar.js'

interface FieldSelection {
  fieldPath: string
  fieldType: string
  value: unknown
  docId: string
}

export function EditorRoot() {
  const [connected, setConnected] = useState(false)
  const [selection, setSelection] = useState<FieldSelection | null>(null)
  const [document, setDocument] = useState<Record<string, unknown>>({})
  const [activePanel, setActivePanel] = useState<'inspector' | 'tree' | 'media'>('inspector')

  // ─── postMessage Connection ──────────────────────────────────────────────

  useEffect(() => {
    // Send hello to parent (bridge)
    const helloMsg: ProtocolMessage = {
      protocol: 'cms',
      version: '1',
      id: crypto.randomUUID(),
      type: ':hello',
      timestamp: Date.now(),
      payload: { supportedVersions: ['1'] },
    }
    window.parent.postMessage(helloMsg, '*')

    // Listen for messages from bridge
    const handler = (event: MessageEvent) => {
      const msg = event.data as ProtocolMessage
      if (msg.protocol !== 'cms' || msg.version !== '1') return

      switch (msg.type) {
        case ':hello':
          setConnected(true)
          window.parent.postMessage({
            protocol: 'cms', version: '1', id: crypto.randomUUID(),
            type: ':hello-ok', timestamp: Date.now(),
            payload: { pageUrl: '', documentId: '', fieldCount: 0 },
          }, '*')
          break
        case ':ready':
          setConnected(true)
          break
        case ':click':
          setSelection({
            fieldPath: (msg.payload as any).fieldPath,
            fieldType: (msg.payload as any).fieldType,
            value: (msg.payload as any).value,
            docId: '',
          })
          setActivePanel('inspector')
          break
        case ':docchange':
          if ((msg.payload as any).document) {
            setDocument((msg.payload as any).document)
          }
          break
        case ':navigate':
          // Refresh on navigation
          setSelection(null)
          break
      }
    }

    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  // ─── Send messages to bridge ─────────────────────────────────────────────

  const sendMessage = useCallback((type: string, payload: unknown) => {
    const msg: ProtocolMessage = {
      protocol: 'cms',
      version: '1',
      id: crypto.randomUUID(),
      type: type as any,
      timestamp: Date.now(),
      payload,
    }
    window.parent.postMessage(msg, '*')
  }, [])

  // ─── Field update handler ───────────────────────────────────────────────

  const handleFieldChange = useCallback((fieldPath: string, value: unknown) => {
    sendMessage(':update', { fieldPath, value, messageId: crypto.randomUUID() })
  }, [sendMessage])

  const handleSelectField = useCallback((fieldPath: string) => {
    sendMessage(':select', { fieldPath })
  }, [sendMessage])

  // ─── Render ──────────────────────────────────────────────────────────────

  return React.createElement('div', {
    style: {
      display: 'flex', flexDirection: 'column', height: '100vh',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      background: '#1a1a2e', color: '#eee',
    },
  },
    // Connection status
    React.createElement('div', {
      style: {
        padding: '4px 12px', fontSize: '11px',
        background: connected ? '#16a34a' : '#dc2626',
        color: 'white', textAlign: 'center',
      },
    }, connected ? '● Connected' : '○ Disconnected'),

    // Toolbar
    React.createElement(Toolbar, {
      activePanel,
      onPanelChange: setActivePanel,
      onPublish: () => sendMessage(':publish', {}),
      onUndo: () => sendMessage(':undo', {}),
      onRedo: () => sendMessage(':redo', {}),
    }),

    // Main panel
    React.createElement('div', { style: { flex: 1, overflow: 'auto', padding: '16px' } },
      activePanel === 'inspector' && React.createElement(FieldInspector, {
        selection,
        onChange: handleFieldChange,
      }),
      activePanel === 'tree' && React.createElement(DocumentTree, {
        document,
        onSelect: handleSelectField,
        onMove: (blockKey, toIndex) => sendMessage(':move', { blockKey, toIndex }),
      }),
      activePanel === 'media' && React.createElement('div', {}, 'Media Library'),
    ),
  )
}
