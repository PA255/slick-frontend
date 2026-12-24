import React, { useState, useEffect, useCallback, useRef } from 'react'
import { usePermissions } from '../../hooks/usePermissions'
import { getDocuments, uploadDocument, deleteDocument } from './api'
import { friendlyError } from '../../lib/axios'
import { useConfirm } from '../../context/ConfirmContext'

// ── helpers ──────────────────────────────────────────────────────────────────
const CATEGORIES = [
  { key: 'all',            label: 'All Documents',  icon: 'folder_open' },
  { key: 'health',         label: 'Health Policy',  icon: 'health_and_safety' },
  { key: 'posh',           label: 'POSH Policy',    icon: 'shield' },
  { key: 'leave_policy',   label: 'Leave Policy',   icon: 'event_busy' },
  { key: 'onboarding',     label: 'Onboarding',     icon: 'person_add' },
  { key: 'code_of_conduct',label: 'Code of Conduct',icon: 'gavel' },
  { key: 'it_security',    label: 'IT & Security',  icon: 'lock' },
  { key: 'other',          label: 'Other',          icon: 'description' },
]

// Each category keeps its hue for text/icons; backgrounds are translucent tints so
// they sit on the surface colour and work in both light and dark themes.
const tint = (hex, rgb) => ({
  icon:   hex,
  text:   hex,
  bg:     `rgba(${rgb}, 0.10)`,
  badge:  `rgba(${rgb}, 0.16)`,
  border: `rgba(${rgb}, 0.35)`,
})
const CAT_COLORS = {
  health:          tint('#16a34a', '22, 163, 74'),
  posh:            tint('#9333ea', '147, 51, 234'),
  leave_policy:    tint('#2563eb', '37, 99, 235'),
  onboarding:      tint('#ea580c', '234, 88, 12'),
  code_of_conduct: tint('#0284c7', '2, 132, 199'),
  it_security:     tint('#ca8a04', '202, 138, 4'),
  other:           { ...tint('#6b7280', '107, 114, 128'), text: 'var(--text-secondary)' },
}

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx,.jpg,.jpeg,.png,.gif,.webp'

const fileIcon = (name) => {
  const ext = (name || '').split('.').pop().toLowerCase()
  if (['pdf'].includes(ext))              return { icon: 'picture_as_pdf', color: '#dc2626' }
  if (['doc','docx'].includes(ext))      return { icon: 'description',     color: '#2563eb' }
  if (['xls','xlsx','csv'].includes(ext))return { icon: 'table_chart',     color: '#16a34a' }
  if (['ppt','pptx'].includes(ext))      return { icon: 'co_present',      color: '#ea580c' }
  if (['jpg','jpeg','png','gif'].includes(ext)) return { icon: 'image',    color: '#9333ea' }
  return { icon: 'insert_drive_file', color: '#6b7280' }
}

const fmtDate = (iso) => {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}


// ── Upload Modal ──────────────────────────────────────────────────────────────
function UploadModal({ onClose, onUploaded }) {
  const [form, setForm]     = useState({ title: '', category: 'other', description: '' })
  const [file, setFile]     = useState(null)
  const [drag, setDrag]     = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')
  const inputRef            = useRef()

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const pickFile = (f) => {
    if (!f) return
    // Drag-and-drop skips the picker's accept list, so check the type here too
    const ext = (f.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase()
    if (!ACCEPT.split(',').includes(ext)) { setErr('Unsupported file type — upload a PDF, Office, text or image file'); return }
    if (f.size > 20 * 1024 * 1024) { setErr('File too large — max 20 MB'); return }
    setFile(f); setErr('')
    if (!form.title) set('title', f.name.replace(/\.[^.]+$/, ''))
  }

  const handleDrop = (e) => {
    e.preventDefault(); setDrag(false)
    pickFile(e.dataTransfer.files[0])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!file) { setErr('Please select a file'); return }
    if (!form.title.trim()) { setErr('Title is required'); return }
    setSaving(true); setErr('')
    try {
      const fd = new FormData()
      fd.append('title',       form.title.trim())
      fd.append('category',    form.category)
      fd.append('description', form.description)
      fd.append('file',        file)
      const res = await uploadDocument(fd) // failure is shown inline below
      onUploaded(res.data)
      onClose()
    } catch (e) {
      setErr(friendlyError(e, 'Upload failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="drawer-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="drawer" style={{ width: 500 }} role="dialog" aria-modal="true" aria-labelledby="upload-doc-title">
        <div className="drawer-header">
          <div className="drawer-title-section">
            <div className="drawer-section-label">Documents</div>
            <div className="drawer-title" id="upload-doc-title">Upload Policy Document</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close upload panel">
            <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="drawer-body" style={{ display:'flex',flexDirection:'column',gap:14 }}>

            {/* Drop zone */}
            <div
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() }
              }}
              role="button"
              tabIndex={0}
              aria-label={file ? `Selected file ${file.name}. Press to change file` : 'Choose a file to upload'}
              style={{
                border: `2px dashed ${drag ? 'var(--accent)' : file ? 'var(--success)' : 'var(--border)'}`,
                borderRadius: 12, padding: '24px 16px', textAlign: 'center', cursor: 'pointer',
                background: drag ? 'var(--accent-light)' : file ? 'var(--success-bg)' : 'var(--surface-alt)',
                transition: 'all 0.2s',
              }}
            >
              <input ref={inputRef} type="file" accept={ACCEPT} tabIndex={-1} aria-hidden="true" style={{ display:'none' }} onChange={e => pickFile(e.target.files[0])} />
              {file ? (
                <>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:36, color:'var(--success)' }}>check_circle</span>
                  <div style={{ fontWeight:700, fontSize:14, marginTop:6 }}>{file.name}</div>
                  <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>
                    {(file.size / 1024 / (file.size >= 1048576 ? 1024 : 1)).toFixed(1)} {file.size >= 1048576 ? 'MB' : 'KB'}
                    {' '}&nbsp;·&nbsp;<span style={{ color:'var(--accent)' }}>Change file</span>
                  </div>
                </>
              ) : (
                <>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:36, color:'var(--text-muted)' }}>cloud_upload</span>
                  <div style={{ fontWeight:600, fontSize:14, marginTop:6 }}>Drop file here or click to browse</div>
                  <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>PDF, Word, Excel, PowerPoint, images — max 20 MB</div>
                </>
              )}
            </div>

            {/* Title */}
            <div className="form-group" style={{ marginBottom:0 }}>
              <label className="form-label" htmlFor="doc-title">Document Title *</label>
              <input id="doc-title" className="form-input" value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Employee Health & Safety Policy 2026" required />
            </div>

            {/* Category */}
            <div className="form-group" style={{ marginBottom:0 }}>
              <label className="form-label" id="doc-category-label">Category *</label>
              <div role="group" aria-labelledby="doc-category-label" style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                {CATEGORIES.filter(c => c.key !== 'all').map(c => {
                  const colors = CAT_COLORS[c.key] || CAT_COLORS.other
                  const selected = form.category === c.key
                  return (
                    <button key={c.key} type="button"
                      onClick={() => set('category', c.key)}
                      aria-pressed={selected}
                      style={{
                        display:'flex', alignItems:'center', gap:8, padding:'8px 12px',
                        border:`2px solid ${selected ? colors.icon : 'var(--border)'}`,
                        borderRadius:8, background: selected ? colors.bg : 'var(--surface)',
                        cursor:'pointer', transition:'all 0.15s', textAlign:'left',
                      }}
                    >
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color: selected ? colors.icon : 'var(--text-muted)' }}>{c.icon}</span>
                      <span style={{ fontSize:12, fontWeight: selected ? 700 : 400, color: selected ? colors.text : 'var(--text-secondary)' }}>{c.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Description */}
            <div className="form-group" style={{ marginBottom:0 }}>
              <label className="form-label" htmlFor="doc-description">Description <span style={{ color:'var(--text-muted)',fontWeight:400 }}>(optional)</span></label>
              <textarea id="doc-description" className="form-input" rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Brief note about this document…" style={{ resize:'vertical', minHeight:56 }} />
            </div>

            {err && <p role="alert" style={{ color:'var(--danger)', fontSize:13, margin:0 }}>{err}</p>}
          </div>

          <div className="drawer-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving || !file}>
              {saving ? <><span className="spinner" style={{ width:14,height:14,borderWidth:2 }} /> Uploading…</> : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}


// ── Document Card ─────────────────────────────────────────────────────────────
function DocCard({ doc, canDelete, onDelete }) {
  const confirm = useConfirm()
  const [deleting, setDeleting] = useState(false)
  const { icon, color } = fileIcon(doc.file_name)
  const colors = CAT_COLORS[doc.category] || CAT_COLORS.other

  const handleDelete = async () => {
    if (deleting) return
    if (!(await confirm({
      title: 'Delete document?',
      message: `"${doc.title}" will be permanently removed for all employees.`,
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    setDeleting(true)
    try {
      await onDelete(doc.id)
    } catch {
      // The API client already shows an error toast; the card stays in place
    } finally {
      setDeleting(false)
    }
  }

  const handleDownload = () => {
    if (!doc.file_url) return
    const a = document.createElement('a')
    a.href = doc.file_url
    a.download = doc.file_name || ''
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.click()
  }

  return (
    <div className="card doc-card">
      {/* Top row */}
      <div style={{ display:'flex', alignItems:'flex-start', gap:12 }}>
        {/* File type icon */}
        <div style={{ width:44,height:44,borderRadius:10,background:`${color}15`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:24,color }}>{icon}</span>
        </div>
        <div style={{ flex:1, minWidth:0 }}>
          <div className="doc-card-title">{doc.title}</div>
          {doc.description && (
            <div className="doc-card-desc" title={doc.description}>{doc.description}</div>
          )}
        </div>
        {/* Category badge */}
        <span style={{ fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:6,background:colors.badge,color:colors.text,flexShrink:0 }}>
          {doc.category_label}
        </span>
      </div>

      {/* Meta row */}
      <div className="doc-card-meta">
        <span className="doc-card-file" title={doc.file_name}>
          <span className="material-icons" aria-hidden="true">attach_file</span>{doc.file_name}
        </span>
        {doc.file_size && <span style={{ flexShrink:0 }}>{doc.file_size}</span>}
        <span style={{ flexShrink:0 }}>{fmtDate(doc.created_at)}</span>
      </div>

      {/* Uploader + actions */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', borderTop:'1px solid var(--border)', paddingTop:10 }}>
        <div style={{ fontSize:11, color:'var(--text-muted)', display:'flex',alignItems:'center',gap:4 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:13 }}>person</span>
          {doc.uploader_name}
        </div>
        <div style={{ display:'flex', gap:6 }}>
          {doc.file_url ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownload}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>download</span>
              Download
            </button>
          ) : (
            <span style={{ fontSize:11,color:'var(--text-muted)',fontStyle:'italic' }}>No file stored</span>
          )}
          {canDelete && (
            <button type="button" className="device-icon-btn is-danger" onClick={handleDelete} disabled={deleting}
              aria-label={`Delete ${doc.title}`} title="Delete document"
              style={{ opacity:deleting?0.5:1 }}>
              <span className="material-icons" aria-hidden="true">delete_outline</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}


// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Documents() {
  const perms = usePermissions()
  const canUpload = perms.canUploadPolicyDocs

  const [data,       setData]       = useState(null)
  const [loading,    setLoading]    = useState(true)
  const [loadError,  setLoadError]  = useState(null)
  const [activeCat,  setActiveCat]  = useState('all')
  const [search,     setSearch]     = useState('')
  const [showUpload, setShowUpload] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try { const r = await getDocuments(); setData(r.data) }
    catch (e) { setData(null); setLoadError(friendlyError(e, 'Could not load documents.')) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const handleDelete = useCallback(async (id) => {
    await deleteDocument(id)
    setData(prev => prev ? {
      ...prev,
      documents: (prev.documents || []).filter(d => d.id !== id),
      groups: Object.fromEntries(
        Object.entries(prev.groups || {}).map(([k, v]) => [k, (v || []).filter(d => d.id !== id)])
      ),
    } : prev)
  }, [])

  const handleUploaded = useCallback((doc) => {
    setData(prev => {
      if (!prev) return prev
      const docs = [doc, ...(prev.documents || [])]
      const groups = { ...(prev.groups || {}) }
      groups[doc.category] = [doc, ...(groups[doc.category] || [])]
      return { ...prev, documents: docs, groups }
    })
  }, [])

  // Filtered docs for current view
  const allDocs   = data?.documents || []
  const displayed = allDocs.filter(d => {
    const matchCat = activeCat === 'all' || d.category === activeCat
    const q = search.toLowerCase()
    const matchSearch = !q || (d.title || '').toLowerCase().includes(q) || (d.file_name || '').toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q)
    return matchCat && matchSearch
  })

  // Group displayed docs by category for section headers
  const displayedGroups = {}
  for (const d of displayed) {
    displayedGroups[d.category] = displayedGroups[d.category] || []
    displayedGroups[d.category].push(d)
  }

  return (
    <div>
      <div className="page-content" style={{ paddingBottom: 0 }}>
        <header className="settings-header">
          <div>
            <p className="settings-eyebrow">Company</p>
            <h1 className="settings-title">Policy documents</h1>
            <p className="settings-sub">Handbooks and policies every employee can read and download.</p>
          </div>
          {canUpload && (
            <button className="btn btn-primary" onClick={() => setShowUpload(true)}>
              <span className="material-icons" aria-hidden="true">upload_file</span>Upload document
            </button>
          )}
        </header>
      </div>

      <div className="page-content" style={{ paddingTop: 0 }}>
        <div style={{ display:'flex', gap:20 }}>

          {/* Left sidebar — category filters */}
          <div style={{ width:240, flexShrink:0 }}>
            <nav className="card doc-cats" aria-label="Document categories">
              {CATEGORIES.map(c => {
                const count = c.key === 'all' ? allDocs.length : (data?.groups?.[c.key]?.length || 0)
                const isActive = activeCat === c.key
                const colors = CAT_COLORS[c.key] || CAT_COLORS.other
                return (
                  <button key={c.key} type="button" onClick={() => setActiveCat(c.key)}
                    aria-pressed={isActive}
                    className={`doc-cat${isActive ? ' is-active' : ''}`}
                  >
                    <span className="material-icons" aria-hidden="true" style={{ color: isActive ? 'var(--accent)' : colors.icon }}>{c.icon}</span>
                    <span className="doc-cat-label">{c.label}</span>
                    {count > 0 && <span className="doc-cat-count">{count}</span>}
                  </button>
                )
              })}
            </nav>

            {/* Upload tip for admins */}
            {canUpload && (
              <div className="doc-tip">
                <span className="material-icons" aria-hidden="true">info</span>
                <p><strong>Upload tips.</strong> PDF, Word and Excel files are supported. Documents here are visible to every employee.</p>
              </div>
            )}
          </div>

          {/* Main content */}
          <div style={{ flex:1, minWidth:0 }}>
            <div className="settings-search" style={{ marginBottom:18 }}>
              <span className="material-icons" aria-hidden="true">search</span>
              <input
                type="search" className="form-input" aria-label="Search documents"
                value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search by title, file name or description…"
              />
            </div>
            {loading ? (
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', padding:60, gap:12 }}>
                <div className="spinner" />
                <p style={{ color:'var(--text-muted)' }}>Loading documents…</p>
              </div>
            ) : loadError ? (
              <div role="alert" style={{ textAlign:'center', padding:60 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:56, color:'var(--danger)', opacity:0.7 }}>error_outline</span>
                <div style={{ fontWeight:600, fontSize:16, marginTop:12 }}>Couldn't load documents</div>
                <div style={{ color:'var(--text-muted)', fontSize:13, marginTop:6 }}>{loadError}</div>
                <button className="btn btn-secondary btn-sm" style={{ marginTop:14 }} onClick={load}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>refresh</span>
                  Retry
                </button>
              </div>
            ) : displayed.length === 0 ? (
              <div style={{ textAlign:'center', padding:60 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:56, color:'var(--text-muted)', opacity:0.4 }}>folder_open</span>
                <div style={{ fontWeight:600, fontSize:16, marginTop:12 }}>
                  {search ? 'No documents match your search' : activeCat === 'all' ? 'No documents yet' : `No ${CATEGORIES.find(c=>c.key===activeCat)?.label} documents yet`}
                </div>
                <div style={{ color:'var(--text-muted)', fontSize:13, marginTop:6 }}>
                  {canUpload ? 'Upload the first policy document using the button above.' : 'Documents uploaded by HR or Admin will appear here.'}
                </div>
              </div>
            ) : activeCat !== 'all' ? (
              /* Single category grid */
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))', gap:14 }}>
                {displayed.map(doc => (
                  <DocCard key={doc.id} doc={doc} canDelete={canUpload} onDelete={handleDelete} />
                ))}
              </div>
            ) : (
              /* All — grouped by category with section headers */
              <div style={{ display:'flex', flexDirection:'column', gap:28 }}>
                {Object.entries(displayedGroups).map(([catKey, docs]) => {
                  const catMeta = CATEGORIES.find(c => c.key === catKey) || { label: catKey, icon: 'description' }
                  const colors  = CAT_COLORS[catKey] || CAT_COLORS.other
                  return (
                    <div key={catKey}>
                      {/* Section header */}
                      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:12 }}>
                        <div style={{ width:28,height:28,borderRadius:8,background:colors.badge,display:'flex',alignItems:'center',justifyContent:'center' }}>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize:16,color:colors.icon }}>{catMeta.icon}</span>
                        </div>
                        <span style={{ fontWeight:700, fontSize:15, color:'var(--text-primary)' }}>{catMeta.label}</span>
                        <span style={{ fontSize:12, color:'var(--text-muted)' }}>({docs.length})</span>
                        <div style={{ flex:1, height:1, background:'var(--border)', marginLeft:8 }} />
                      </div>
                      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))', gap:14 }}>
                        {docs.map(doc => (
                          <DocCard key={doc.id} doc={doc} canDelete={canUpload} onDelete={handleDelete} />
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {showUpload && (
        <UploadModal onClose={() => setShowUpload(false)} onUploaded={handleUploaded} />
      )}
    </div>
  )
}
