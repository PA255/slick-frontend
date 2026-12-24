import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { pmListAssets, pmCreateAsset, pmUpdateAsset, pmDeleteAsset, pmImportAssets } from './api'
import { usePMPerm } from './PMPermContext'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'

const MAX_IMPORT_BYTES = 5 * 1024 * 1024 // 5 MB

// ── Constants ──────────────────────────────────────────────────────────────
const TYPES    = ['device', 'appliance', 'equipment', 'other']
const STATUSES = ['active', 'inactive', 'maintenance', 'installed']

const TYPE_ICON  = { device: 'devices', appliance: 'home_appliance', equipment: 'construction', other: 'inventory_2' }
const TYPE_COLOR = { device: '#3431CC', appliance: '#3b82f6', equipment: '#f59e0b', other: '#6b7280' }
const STATUS_COLOR = { active: '#10b981', inactive: '#6b7280', maintenance: '#f59e0b', installed: '#3b82f6', in_progress: '#3431CC', pending: '#f59e0b' }

// ── CSV parser ─────────────────────────────────────────────────────────────
function parseCSV(text) {
  const rows = []
  let row = [], field = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false }
      else field += ch
    } else {
      if (ch === '"') { inQ = true }
      else if (ch === ',') { row.push(field); field = '' }
      else if (ch === '\n' || ch === '\r') {
        row.push(field); field = ''
        if (row.some(c => c !== '')) rows.push(row)
        row = []
        if (ch === '\r' && text[i + 1] === '\n') i++
      } else field += ch
    }
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(c => c !== '')) rows.push(row) }
  return rows
}

function normalizeHeader(s) {
  return String(s ?? '').toLowerCase().replace(/[_/]+/g, ' ').replace(/\s+/g, ' ').trim()
}

// Auto-suggest column mappings by header name
const HEADER_HINTS = {
  nameIdx:  ['name', 'asset name', 'product name', 'item name', 'title', 'description', 'product title', 'item description'],
  brandIdx: ['brand', 'make', 'manufacturer', 'vendor', 'oem', 'mfr'],
  modelIdx: ['model', 'model no', 'model no.', 'model number', 'part no', 'part #', 'sku', 'item code', 'product code'],
  catIdx:   ['category', 'cat', 'type', 'item type', 'product type'],
}
function suggestMappings(headers) {
  const result = { nameIdx: null, brandIdx: null, modelIdx: null, catIdx: null }
  const used = new Set()
  for (const [key, hints] of Object.entries(HEADER_HINTS)) {
    const hintSet = new Set(hints)
    for (let i = 0; i < headers.length; i++) {
      if (used.has(i)) continue
      if (hintSet.has(normalizeHeader(headers[i]))) { result[key] = i; used.add(i); break }
    }
  }
  return result
}

// ── Import column-mapping modal ─────────────────────────────────────────────
function ImportModal({ matrix, fileName, importing, error, onBack, onImport }) {
  const [step, setStep] = useState('map')  // 'map' | 'preview'

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !importing) onBack() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [importing, onBack])
  const [headerRow, setHeaderRow] = useState(1)
  const [nameIdx,  setNameIdx]  = useState(null)
  const [brandIdx, setBrandIdx] = useState(null)
  const [modelIdx, setModelIdx] = useState(null)
  const [catIdx,   setCatIdx]   = useState(null)
  const [attempted, setAttempted] = useState(false)

  const maxRow = matrix.length
  const hRowIdx = Math.min(Math.max(1, headerRow), maxRow) - 1
  const headerCells = matrix[hRowIdx] || []

  const colCount = useMemo(() => {
    let max = headerCells.length
    matrix.forEach(r => { if (Array.isArray(r)) max = Math.max(max, r.length) })
    return max
  }, [matrix, headerCells])

  const colOptions = useMemo(() => {
    const opts = []
    for (let i = 0; i < colCount; i++) {
      opts.push({ value: i, label: String(headerCells[i] || '').trim() || `Column ${i + 1}` })
    }
    return opts
  }, [colCount, headerCells])

  const previewRows = useMemo(() => matrix.slice(hRowIdx + 1), [matrix, hRowIdx])

  // Auto-suggest on mount / header row change
  useEffect(() => {
    const s = suggestMappings(headerCells)
    setNameIdx(s.nameIdx)
    setBrandIdx(s.brandIdx)
    setModelIdx(s.modelIdx)
    setCatIdx(s.catIdx)
  }, [hRowIdx, fileName]) // eslint-disable-line

  const MappingRow = ({ id, label, value, onChange, required }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ flex: '0 0 160px' }}>
        <label htmlFor={id} style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{label}</label>
        {required
          ? <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', background: 'var(--accent-light)', padding: '1px 7px', borderRadius: 10 }}>Required</span>
          : <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', background: 'var(--border)', padding: '1px 7px', borderRadius: 10 }}>Optional</span>
        }
      </div>
      <div style={{ flex: 1, position: 'relative' }}>
        <select
          id={id}
          className="form-input"
          value={value == null ? '' : String(value)}
          onChange={e => onChange(e.target.value === '' ? null : parseInt(e.target.value, 10))}
          style={{ border: attempted && required && value == null ? '1px solid var(--danger)' : undefined }}
        >
          <option value="">— Select column —</option>
          {colOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {/* Live preview of first data cell */}
        {value != null && previewRows[0] && (
          <span style={{ position: 'absolute', right: 36, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--text-muted)', pointerEvents: 'none', maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            e.g. "{String(previewRows[0][value] || '').slice(0, 20)}"
          </span>
        )}
      </div>
    </div>
  )

  const handlePreview = () => {
    setAttempted(true)
    if (nameIdx == null) return
    setStep('preview')
  }

  const handleImport = () => {
    if (importing) return
    const rows = previewRows
      .map(row => ({
        name:         String(row[nameIdx]  ?? '').trim(),
        brand:        brandIdx != null ? String(row[brandIdx] ?? '').trim() : '',
        model_number: modelIdx != null ? String(row[modelIdx] ?? '').trim() : '',
        category:     catIdx   != null ? String(row[catIdx]   ?? '').trim() : '',
      }))
      .filter(r => r.name)
    onImport(rows)
  }

  return (
    <div onClick={e => e.target === e.currentTarget && !importing && onBack()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="pm-asset-import-title" style={{ background: 'var(--surface)', borderRadius: 18, border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-lg)', width: '100%', maxWidth: 600, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ padding: '22px 26px 18px', borderBottom: '1px solid var(--border)' }}>
          <h2 id="pm-asset-import-title" style={{ margin: 0, fontWeight: 800, fontSize: 18, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            {step === 'map' ? 'Match Your Columns' : 'Preview Import'}
          </h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            {step === 'map'
              ? 'Pick which column in your CSV maps to each field below.'
              : `${previewRows.filter(r => String(r[nameIdx] ?? '').trim()).length} rows will be imported from "${fileName}"`}
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 26px' }}>
          {step === 'map' ? (
            <>
              {/* Header row selector */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, padding: '12px 14px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--border)' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', flex: 1 }}>Header row</span>
                <button type="button" aria-label="Previous header row" disabled={headerRow <= 1} onClick={() => setHeaderRow(n => Math.max(1, n - 1))} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>remove</span>
                </button>
                <span aria-live="polite" style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', minWidth: 24, textAlign: 'center' }}>{Math.min(Math.max(1, headerRow), maxRow)}</span>
                <button type="button" aria-label="Next header row" disabled={headerRow >= maxRow} onClick={() => setHeaderRow(n => Math.min(maxRow, n + 1))} style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>add</span>
                </button>
              </div>

              <MappingRow id="pm-map-name"  label="Asset Name"  value={nameIdx}  onChange={setNameIdx}  required />
              <MappingRow id="pm-map-brand" label="Brand"       value={brandIdx} onChange={setBrandIdx} />
              <MappingRow id="pm-map-model" label="Model No."   value={modelIdx} onChange={setModelIdx} />
              <MappingRow id="pm-map-cat"   label="Category"    value={catIdx}   onChange={setCatIdx}   />

              {attempted && nameIdx == null && (
                <div role="alert" style={{ marginTop: 12, fontSize: 12, color: 'var(--danger)', background: 'var(--danger-bg)', border: '1px solid var(--danger)', borderRadius: 8, padding: '8px 12px' }}>
                  Asset Name column is required.
                </div>
              )}
            </>
          ) : (
            /* Preview table */
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: 'var(--surface-2)' }}>
                    {['Name', 'Brand', 'Model No.', 'Category'].map(h => (
                      <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid var(--border)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.filter(r => String(r[nameIdx] ?? '').trim()).slice(0, 50).map((row, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
                      onMouseLeave={e => { e.currentTarget.style.background = '' }}
                    >
                      <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--text-primary)' }}>{String(row[nameIdx] ?? '')}</td>
                      <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>{brandIdx != null ? String(row[brandIdx] ?? '') : '—'}</td>
                      <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>{modelIdx != null ? String(row[modelIdx] ?? '') : '—'}</td>
                      <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>{catIdx   != null ? String(row[catIdx]   ?? '') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {previewRows.filter(r => String(r[nameIdx] ?? '').trim()).length > 50 && (
                <div style={{ textAlign: 'center', padding: '10px 0', fontSize: 12, color: 'var(--text-muted)' }}>
                  Showing first 50 rows of {previewRows.filter(r => String(r[nameIdx] ?? '').trim()).length}
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" style={{ margin: '0 26px 10px', padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 12 }}>{error}</div>
        )}

        {/* Footer */}
        <div style={{ padding: '14px 26px 20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button onClick={step === 'map' ? onBack : () => setStep('map')} disabled={importing} className="btn btn-ghost">
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>arrow_back</span>
            Back
          </button>
          {step === 'map' ? (
            <button onClick={handlePreview} className="btn btn-primary" disabled={colCount === 0}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>preview</span>
              Preview
            </button>
          ) : (
            <button onClick={handleImport} className="btn btn-primary" disabled={importing || previewRows.filter(r => String(r[nameIdx] ?? '').trim()).length === 0}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>upload</span>
              {importing ? 'Importing…' : 'Import'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Inline asset form ───────────────────────────────────────────────────────
function AssetForm({ asset, onSave, onCancel }) {
  const isEdit = !!asset
  const [form, setForm] = useState({
    name:         asset?.name         || '',
    type:         asset?.type         || 'device',
    brand:        asset?.brand        || '',
    model_number: asset?.model_number || '',
    category:     asset?.category     || '',
    description:  asset?.description  || '',
    status:       asset?.status       || 'active',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!form.name.trim()) { setError('Asset name is required'); return }
    setSaving(true); setError(null)
    try { await onSave(form) } catch (err) { setError(friendlyError(err, 'Failed to save')); setSaving(false) }
  }

  const accent = TYPE_COLOR[form.type] || '#888'
  return (
    <section style={{ background: 'var(--surface)', border: `1px solid var(--border)`, borderRadius: 14, padding: '22px 26px 20px', marginBottom: 20, boxShadow: 'var(--shadow)', borderTop: `3px solid ${accent}` }}>
      <h2 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
        {isEdit ? `Edit Asset — ${asset.name}` : 'New Asset Details'}
      </h2>
      <form onSubmit={submit} noValidate>
        {error && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>{error}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px 16px', marginBottom: 14 }}>
          <div style={{ gridColumn: 'span 2' }}>
            <label htmlFor="pm-asset-name" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Asset Name *</label>
            <input id="pm-asset-name" className="form-input" value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Smart Hub V3" autoFocus required />
          </div>
          <div>
            <label htmlFor="pm-asset-type" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Type</label>
            <select id="pm-asset-type" className="form-input" value={form.type} onChange={e => set('type', e.target.value)}>
              {TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pm-asset-brand" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Brand</label>
            <input id="pm-asset-brand" className="form-input" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="e.g. Samsung" />
          </div>
          <div>
            <label htmlFor="pm-asset-model" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Model No.</label>
            <input id="pm-asset-model" className="form-input" value={form.model_number} onChange={e => set('model_number', e.target.value)} placeholder="Model number" />
          </div>
          <div>
            <label htmlFor="pm-asset-cat" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Category</label>
            <input id="pm-asset-cat" className="form-input" value={form.category} onChange={e => set('category', e.target.value)} placeholder="e.g. Hub, Camera" />
          </div>
          {isEdit && (
            <div>
              <label htmlFor="pm-asset-status" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Status</label>
              <select id="pm-asset-status" className="form-input" value={form.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
              </select>
            </div>
          )}
          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="pm-asset-desc" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>Description</label>
            <textarea id="pm-asset-desc" className="form-input" rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Optional notes about this asset" style={{ resize: 'vertical' }} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCancel} disabled={saving} style={{ background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer', padding: '8px 4px' }}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Asset'}</button>
        </div>
      </form>
    </section>
  )
}

// ── Delete confirmation dialog ──────────────────────────────────────────────
function ConfirmDialog({ asset, deleting, error, onConfirm, onCancel }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !deleting) onCancel() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [deleting, onCancel])

  return (
    <div onClick={() => { if (!deleting) onCancel() }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div onClick={e => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby="pm-del-asset-title" aria-describedby="pm-del-asset-msg" style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-lg)', width: '100%', maxWidth: 420, padding: '24px 26px 20px' }}>
        <h3 id="pm-del-asset-title" style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}>Delete asset</h3>
        <p id="pm-del-asset-msg" style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Remove <strong style={{ color: 'var(--text-primary)' }}>{asset.name}</strong>? This cannot be undone.
        </p>
        {error && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} disabled={deleting} className="btn btn-ghost">Cancel</button>
          <button onClick={onConfirm} disabled={deleting} autoFocus className="btn btn-danger">
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Row action menu ─────────────────────────────────────────────────────────
// containerRef wraps both the trigger and the menu, so clicking the trigger toggles instead of close-then-reopen
function RowMenu({ asset, onEdit, onDelete, onClose, canUpdate, canDelete, containerRef, triggerRef }) {
  const ref = useRef(null)
  useEffect(() => {
    const box = containerRef || ref
    const close = e => { if (box.current && !box.current.contains(e.target)) onClose() }
    const onKey = e => { if (e.key === 'Escape') { onClose(); triggerRef?.current?.focus() } }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey) }
  }, [onClose, containerRef, triggerRef])

  if (!canUpdate && !canDelete) return null

  return (
    <div ref={ref} role="menu" aria-label={`Actions for ${asset.name}`} style={{
      position: 'absolute', right: 0, top: '100%', zIndex: 100, marginTop: 4,
      background: 'var(--surface)', border: '1px solid var(--border-strong)',
      borderRadius: 10, boxShadow: 'var(--shadow-lg)', minWidth: 140, overflow: 'hidden',
    }}>
      {canUpdate && (
        <button role="menuitem" autoFocus onClick={() => { onEdit(); onClose() }} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--text-primary)', textAlign: 'left' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
        >
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 15, color: 'var(--text-muted)' }}>edit</span>
          Edit
        </button>
      )}
      {canDelete && (
        <button role="menuitem" autoFocus={!canUpdate} onClick={() => { onDelete(); onClose() }} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--danger)', textAlign: 'left' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--danger-bg)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
        >
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>delete_outline</span>
          Delete
        </button>
      )}
    </div>
  )
}

// ── Main PMAssets page ──────────────────────────────────────────────────────
export default function PMAssets() {
  const { can, isAdmin } = usePMPerm()
  const canCreate = isAdmin || can('assets', 'create')
  const canUpdate = isAdmin || can('assets', 'update')
  const canDelete = isAdmin || can('assets', 'delete')

  const toast = useToast()
  const [assets, setAssets]         = useState([])
  const [loading, setLoading]       = useState(true)
  const [loadError, setLoadError]   = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [importError, setImportError] = useState(null)
  const menuBoxRef  = useRef(null)
  const menuBtnRef  = useRef(null)
  const [search, setSearch]         = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusF]  = useState('')

  const [showAddForm, setShowAdd]   = useState(false)
  const [editingAsset, setEditing]  = useState(null)
  const [deleteTarget, setDeleteT]  = useState(null)
  const [deleting, setDeleting]     = useState(false)
  const [openMenuId, setMenuId]     = useState(null)

  // Import state
  const importFileRef = useRef(null)
  const [importData,  setImportData]  = useState(null)  // { matrix, fileName }
  const [importing,   setImporting]   = useState(false)
  const [importResult, setImportResult] = useState(null) // { imported: n }

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await pmListAssets(undefined, { silent: true })
      setAssets(res.data || [])
    } catch { setLoadError(true) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  // Filtered + searched list
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return assets.filter(a => {
      if (typeFilter && a.type !== typeFilter) return false
      if (statusFilter && a.status !== statusFilter) return false
      if (q && !['name', 'brand', 'model_number', 'category'].some(k => String(a[k] || '').toLowerCase().includes(q))) return false
      return true
    })
  }, [assets, search, typeFilter, statusFilter])

  // ── File import handlers ──
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    if (file.size > MAX_IMPORT_BYTES) { toast.error('That file is too large. CSV imports are limited to 5 MB.'); return }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const matrix = parseCSV(ev.target.result)
      if (matrix.length < 2) { toast.error('CSV has no data rows.'); return }
      setImportError(null)
      setImportData({ matrix, fileName: file.name })
    }
    reader.onerror = () => toast.error('Could not read the file. Please try again.')
    reader.readAsText(file)
  }

  const handleImport = async (rows) => {
    if (importing) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await pmImportAssets({ rows }, { silent: true })
      setImportResult(res.data)
      setImportData(null)
      load()
    } catch (err) {
      setImportError(friendlyError(err, 'Import failed'))
    } finally {
      setImporting(false)
    }
  }

  // ── Asset CRUD (AssetForm shows errors inline, so skip the global toast) ──
  const handleAdd = async (data) => {
    await pmCreateAsset(data, { silent: true })
    setShowAdd(false)
    load()
  }

  const handleEdit = async (data) => {
    await pmUpdateAsset(editingAsset.id, data, { silent: true })
    setEditing(null)
    load()
  }

  const handleDelete = async () => {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)
    try { await pmDeleteAsset(deleteTarget.id, { silent: true }); setDeleteT(null); load() }
    catch (err) { setDeleteError(friendlyError(err, 'Could not delete this asset.')) }
    finally { setDeleting(false) }
  }

  const openEdit = (a) => { setShowAdd(false); setEditing(a) }
  const closeMenu = useCallback(() => setMenuId(null), [])
  const closeImport = useCallback(() => { setImportData(null); setImportError(null) }, [])
  const cancelDelete = useCallback(() => { setDeleteT(null); setDeleteError(null) }, [])

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>
            Asset Management
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            {filtered.length !== assets.length
              ? `Showing ${filtered.length} of ${assets.length} asset${assets.length !== 1 ? 's' : ''}`
              : `${assets.length} asset${assets.length !== 1 ? 's' : ''} in catalog`}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        {/* Search */}
        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 280 }}>
          <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
          <input className="form-input" type="search" aria-label="Search assets" style={{ paddingLeft: 32 }} placeholder="Search assets…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {/* Filters */}
        <select className="form-input" aria-label="Filter by type" style={{ maxWidth: 150 }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
          <option value="">All Types</option>
          {TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
        </select>
        <select className="form-input" aria-label="Filter by status" style={{ maxWidth: 150 }} value={statusFilter} onChange={e => setStatusF(e.target.value)}>
          <option value="">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </select>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {/* Import */}
          <input ref={importFileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleFileSelect} />
          {canCreate && (
            <button
              onClick={() => importFileRef.current?.click()}
              style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--surface)', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer', transition: 'border-color .12s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.color = 'var(--accent)' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-strong)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>upload_file</span>
              Import CSV
            </button>
          )}

          {/* Add / Discard */}
          {(showAddForm || editingAsset) ? (
            <button onClick={() => { setShowAdd(false); setEditing(null) }} className="btn btn-ghost">
              Discard
            </button>
          ) : canCreate ? (
            <button onClick={() => { setEditing(null); setShowAdd(true) }} className="btn btn-primary">
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span>
              Add Asset
            </button>
          ) : null}
        </div>
      </div>

      {/* Import success banner */}
      {importResult && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 10, marginBottom: 16, fontSize: 13, color: '#10b981', fontWeight: 600 }}>
          <span><span className="material-icons" aria-hidden="true" style={{ fontSize: 15, verticalAlign: 'middle', marginRight: 6 }}>check_circle</span>{importResult.imported} asset{importResult.imported !== 1 ? 's' : ''} imported successfully!</span>
          <button onClick={() => setImportResult(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#10b981', display: 'inline-flex' }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>close</span></button>
        </div>
      )}

      {/* Inline forms */}
      {showAddForm && canCreate && <AssetForm onSave={handleAdd} onCancel={() => setShowAdd(false)} />}
      {editingAsset && canUpdate && <AssetForm key={editingAsset.id} asset={editingAsset} onSave={handleEdit} onCancel={() => setEditing(null)} />}

      {/* Table */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} />
        </div>
      ) : loadError ? (
        <div role="alert" style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 30, color: 'var(--danger)' }}>error_outline</span>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', margin: '8px 0 4px' }}>Couldn't load assets</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>Check your connection and try again.</div>
          <button className="btn btn-primary btn-sm" onClick={load}>Retry</button>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px dashed var(--border-strong)' }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 26, color: 'var(--accent)' }}>inventory_2</span>
          </div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>
            {assets.length === 0 ? 'No assets in catalog yet' : 'No assets match your filters'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 18 }}>
            {assets.length === 0 ? 'Add devices, appliances and equipment to get started' : 'Try clearing filters or importing from CSV'}
          </div>
          {assets.length === 0 && canCreate && (
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button onClick={() => importFileRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--surface)', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>upload_file</span>
                Import CSV
              </button>
              <button onClick={() => setShowAdd(true)} className="btn btn-primary">
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>add</span>
                Add Asset
              </button>
            </div>
          )}
        </div>
      ) : (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Asset', 'Type', 'Brand', 'Model No.', 'Category', 'Status', ...(canUpdate || canDelete ? ['Actions'] : [])].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', background: 'var(--surface-2)', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(a => {
                  const tc = TYPE_COLOR[a.type]  || '#888'
                  const sc = STATUS_COLOR[a.status] || '#888'
                  return (
                    <tr key={a.id} style={{ borderBottom: '1px solid var(--border)', transition: 'background .1s' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
                      onMouseLeave={e => { e.currentTarget.style.background = '' }}
                    >
                      {/* Asset name + icon */}
                      <td style={{ padding: '13px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{ width: 36, height: 36, borderRadius: 9, background: tc + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <span className="material-icons" aria-hidden="true" style={{ color: tc, fontSize: 17 }}>{TYPE_ICON[a.type] || 'inventory_2'}</span>
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.2 }}>{a.name}</div>
                            {a.description && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.description}</div>}
                          </div>
                        </div>
                      </td>
                      {/* Type */}
                      <td style={{ padding: '13px 16px' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: tc + '18', color: tc, textTransform: 'capitalize' }}>{a.type}</span>
                      </td>
                      {/* Brand */}
                      <td style={{ padding: '13px 16px', fontSize: 13, color: 'var(--text-secondary)' }}>{a.brand || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                      {/* Model */}
                      <td style={{ padding: '13px 16px', fontSize: 13, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{a.model_number || <span style={{ fontFamily: 'inherit', color: 'var(--text-muted)' }}>—</span>}</td>
                      {/* Category */}
                      <td style={{ padding: '13px 16px', fontSize: 13, color: 'var(--text-secondary)' }}>{a.category || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                      {/* Status */}
                      <td style={{ padding: '13px 16px' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: sc + '18', color: sc, textTransform: 'capitalize' }}>{a.status}</span>
                      </td>
                      {/* Actions */}
                      {(canUpdate || canDelete) && (
                        <td style={{ padding: '13px 16px' }}>
                          <div ref={openMenuId === a.id ? menuBoxRef : undefined} style={{ position: 'relative', display: 'inline-block' }}>
                            <button
                              ref={openMenuId === a.id ? menuBtnRef : undefined}
                              onClick={() => setMenuId(id => id === a.id ? null : a.id)}
                              aria-label={`Actions for ${a.name}`}
                              aria-haspopup="menu"
                              aria-expanded={openMenuId === a.id}
                              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 7, border: '1px solid var(--border-strong)', background: 'var(--surface)', cursor: 'pointer', color: 'var(--text-muted)', transition: 'background .1s' }}
                              onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
                              onMouseLeave={e => { e.currentTarget.style.background = 'var(--surface)' }}
                            >
                              <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>more_vert</span>
                            </button>
                            {openMenuId === a.id && (
                              <RowMenu
                                asset={a}
                                onEdit={() => openEdit(a)}
                                onDelete={() => { setDeleteError(null); setDeleteT(a) }}
                                onClose={closeMenu}
                                containerRef={menuBoxRef}
                                triggerRef={menuBtnRef}
                                canUpdate={canUpdate}
                                canDelete={canDelete}
                              />
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import modal */}
      {importData && (
        <ImportModal
          matrix={importData.matrix}
          fileName={importData.fileName}
          importing={importing}
          error={importError}
          onBack={closeImport}
          onImport={handleImport}
        />
      )}

      {/* Delete dialog */}
      {deleteTarget && (
        <ConfirmDialog
          asset={deleteTarget}
          deleting={deleting}
          error={deleteError}
          onConfirm={handleDelete}
          onCancel={cancelDelete}
        />
      )}
    </div>
  )
}
