import React, { useEffect, useState, useCallback, useRef } from 'react'
import { pmListProjects, pmCreateProject, pmUpdateProject, pmAssignableMembers } from './api'
import { friendlyError } from '../../lib/axios'

const STATUSES = [
  { key: 'design',       label: 'Design',       color: '#3431CC' },
  { key: 'wiring',       label: 'Wiring',       color: '#f59e0b' },
  { key: 'installation', label: 'Installation', color: '#3b82f6' },
  { key: 'handover',     label: 'Handover',     color: '#10b981' },
  { key: 'celebrated',   label: 'Celebrated',   color: '#ec4899' },
]
const PRIORITY_COLOR = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }

const EMPTY_FORM = {
  name: '', description: '', location: '', priority: 'medium',
  start_date: '', due_date: '', manager_id: '',
  client_name: '', client_email: '', client_phone: '',
}

function Label({ children, htmlFor }) {
  return (
    <label htmlFor={htmlFor} style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
      {children}
    </label>
  )
}

function Field({ label, htmlFor, children, style }) {
  return (
    <div style={{ marginBottom: 16, ...style }}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

/* ── Right-side drawer for add / edit ─────────────────────────────── */
function ProjectSidebar({ members, editProject, onClose, onSave }) {
  const isEdit = !!editProject
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')

  // Populate form when opening for edit
  useEffect(() => {
    if (editProject) {
      setForm({
        name:         editProject.name         || '',
        description:  editProject.description  || '',
        location:     editProject.location     || '',
        priority:     editProject.priority     || 'medium',
        start_date:   editProject.start_date   ? editProject.start_date.slice(0, 10) : '',
        due_date:     editProject.due_date      ? editProject.due_date.slice(0, 10)  : '',
        manager_id:   editProject.manager?.id  ? String(editProject.manager.id)      : '',
        client_name:  editProject.client?.name  || '',
        client_email: editProject.client?.email || '',
        client_phone: editProject.client?.phone || '',
      })
    } else {
      setForm(EMPTY_FORM)
    }
    // Animate in
    requestAnimationFrame(() => setVisible(true))
  }, [editProject])

  const close = () => {
    setVisible(false)
    setTimeout(onClose, 260)
  }

  // Escape closes the drawer (unless a save is in flight)
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [saving])

  const set = (k, v) => { setError(''); setForm(f => ({ ...f, [k]: v })) }

  const hasClient = !!(form.client_name.trim() || form.client_email.trim() || form.client_phone.trim())
  const clientEmailMissing = hasClient && !form.client_email.trim()
  const datesInvalid = !!(form.start_date && form.due_date && form.due_date < form.start_date)

  const submit = async () => {
    if (saving || !form.name.trim()) return
    if (datesInvalid) { setError('Due date must be on or after the start date.'); return }
    if (clientEmailMissing) { setError('Client email is required to save client details.'); return }
    setSaving(true)
    setError('')
    try {
      const payload = {
        name:        form.name,
        description: form.description,
        location:    form.location,
        priority:    form.priority,
        start_date:  form.start_date || null,
        due_date:    form.due_date   || null,
        manager_id:  form.manager_id ? parseInt(form.manager_id) : null,
        client:      hasClient
          ? { name: form.client_name.trim() || form.client_email.trim(), email: form.client_email.trim(), phone: form.client_phone.trim() }
          : null,
      }
      if (isEdit) {
        await pmUpdateProject(editProject.id, payload, { silent: true })
      } else {
        await pmCreateProject(payload, { silent: true })
      }
      onSave()
      close()
    } catch (err) {
      setError(friendlyError(err, isEdit ? 'Could not save the project.' : 'Could not create the project.'))
    } finally { setSaving(false) }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={() => { if (!saving) close() }}
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.35)',
          backdropFilter: 'blur(2px)',
          opacity: visible ? 1 : 0,
          transition: 'opacity 0.25s ease',
        }}
      />

      {/* Drawer panel */}
      <div role="dialog" aria-modal="true" aria-labelledby="pm-project-drawer-title" style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, zIndex: 1001,
        width: 460, maxWidth: '100vw',
        background: 'var(--surface)',
        borderLeft: '1px solid var(--border-strong)',
        boxShadow: '-8px 0 40px rgba(0,0,0,0.18)',
        display: 'flex', flexDirection: 'column',
        transform: visible ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 0.26s cubic-bezier(0.4,0,0.2,1)',
      }}>

        {/* Header */}
        <div style={{
          padding: '22px 24px 18px',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div>
            <h2 id="pm-project-drawer-title" style={{ margin: 0, fontWeight: 800, fontSize: 17, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              {isEdit ? 'Edit Project' : 'New Project'}
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {isEdit ? 'Update the project details below' : 'Fill in the details to create a project'}
            </div>
          </div>
          <button
            onClick={close}
            aria-label="Close"
            style={{
              background: 'var(--surface-2)', border: '1px solid var(--border)',
              cursor: 'pointer', width: 32, height: 32, borderRadius: 8,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-muted)',
            }}
          >
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>close</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>

          {error && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', marginBottom: 16, borderRadius: 8, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>error_outline</span>
              {error}
            </div>
          )}

          <Field label="Project Name *" htmlFor="pm-proj-name">
            <input id="pm-proj-name" className="form-input" value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Villa Smart Automation" autoFocus />
          </Field>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Start Date" htmlFor="pm-proj-start">
              <input id="pm-proj-start" className="form-input" type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
            </Field>
            <Field label="Due Date" htmlFor="pm-proj-due">
              <input id="pm-proj-due" className="form-input" type="date" min={form.start_date || undefined} value={form.due_date} onChange={e => set('due_date', e.target.value)}
                aria-invalid={datesInvalid || undefined} aria-describedby={datesInvalid ? 'pm-proj-due-err' : undefined}
                style={datesInvalid ? { borderColor: 'var(--danger)' } : undefined} />
              {datesInvalid && <div id="pm-proj-due-err" style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>Must be on or after the start date</div>}
            </Field>
            <Field label="Priority" htmlFor="pm-proj-priority">
              <select id="pm-proj-priority" className="form-input" value={form.priority} onChange={e => set('priority', e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </Field>
            <Field label="Location" htmlFor="pm-proj-location">
              <input id="pm-proj-location" className="form-input" value={form.location} onChange={e => set('location', e.target.value)} placeholder="City / Area" />
            </Field>
          </div>

          <Field label="Project Manager" htmlFor="pm-proj-manager">
            <select id="pm-proj-manager" className="form-input" value={form.manager_id} onChange={e => set('manager_id', e.target.value)}>
              <option value="">— Select PM —</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
            </select>
          </Field>

          <Field label="Description" htmlFor="pm-proj-desc">
            <textarea
              id="pm-proj-desc"
              className="form-input" rows={3} value={form.description}
              onChange={e => set('description', e.target.value)}
              placeholder="Optional description"
              style={{ resize: 'vertical', minHeight: 72 }}
            />
          </Field>

          {/* Client section */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16, marginTop: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
              Client (optional)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Client name" htmlFor="pm-proj-client-name" style={{ marginBottom: 0 }}>
                <input id="pm-proj-client-name" className="form-input" placeholder="Client name" value={form.client_name} onChange={e => set('client_name', e.target.value)} />
              </Field>
              <Field label={hasClient ? 'Client email *' : 'Client email'} htmlFor="pm-proj-client-email" style={{ marginBottom: 0 }}>
                <input id="pm-proj-client-email" className="form-input" placeholder="Client email" type="email" value={form.client_email} onChange={e => set('client_email', e.target.value)}
                  aria-invalid={clientEmailMissing || undefined} aria-describedby={clientEmailMissing ? 'pm-proj-client-email-err' : undefined}
                  style={clientEmailMissing ? { borderColor: 'var(--danger)' } : undefined} />
                {clientEmailMissing && <div id="pm-proj-client-email-err" style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>Required to save client details</div>}
              </Field>
              <Field label="Phone" htmlFor="pm-proj-client-phone" style={{ marginBottom: 0 }}>
                <input id="pm-proj-client-phone" className="form-input" placeholder="Phone" value={form.client_phone} onChange={e => set('client_phone', e.target.value)} />
              </Field>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 24px',
          borderTop: '1px solid var(--border)',
          display: 'flex', gap: 10, justifyContent: 'flex-end',
          flexShrink: 0,
          background: 'var(--surface)',
        }}>
          <button className="btn btn-ghost" onClick={close} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving || !form.name.trim() || datesInvalid || clientEmailMissing}>
            {saving ? (isEdit ? 'Saving…' : 'Creating…') : (isEdit ? 'Save Changes' : 'Create Project')}
          </button>
        </div>
      </div>
    </>
  )
}

/* ── Project card ─────────────────────────────────────────────────── */
function ProjectCard({ p, onClick, onEdit }) {
  const sc = STATUSES.find(s => s.key === p.status) || STATUSES[0]
  const pct = p.task_total > 0 ? Math.round((p.task_done / p.task_total) * 100) : 0

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open project ${p.name}`}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick() } }}
      style={{
        background: 'var(--surface)', borderRadius: 14,
        border: '1px solid var(--border)',
        padding: '18px 20px', cursor: 'pointer',
        transition: 'transform .15s, box-shadow .15s, border-color .15s',
        boxShadow: 'var(--shadow)',
        position: 'relative',
      }}
      onClick={onClick}
      onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; e.currentTarget.style.borderColor = sc.color + '60' }}
      onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = 'var(--shadow)'; e.currentTarget.style.borderColor = 'var(--border)' }}
    >
      {/* Edit button */}
      <button
        onClick={e => { e.stopPropagation(); onEdit(p) }}
        onKeyDown={e => e.stopPropagation()}
        title="Edit project"
        aria-label={`Edit project ${p.name}`}
        style={{
          position: 'absolute', top: 12, right: 12,
          background: 'var(--surface-2)', border: '1px solid var(--border)',
          borderRadius: 7, width: 28, height: 28,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', color: 'var(--text-muted)',
          opacity: 0.6, transition: 'opacity .15s',
        }}
        className="card-edit-btn"
      >
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>edit</span>
      </button>

      {/* Top row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 8, paddingRight: 24 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', lineHeight: 1.3 }}>{p.name}</div>
        <span style={{
          fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20,
          background: sc.color + '18', color: sc.color,
          whiteSpace: 'nowrap', textTransform: 'uppercase', flexShrink: 0,
        }}>{sc.label}</span>
      </div>

      {p.location && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>location_on</span>{p.location}
        </div>
      )}

      {p.task_total > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ height: 4, background: 'var(--border-strong)', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ height: 4, background: `linear-gradient(90deg, ${sc.color}, ${sc.color}cc)`, width: `${pct}%`, borderRadius: 4, transition: 'width .5s ease' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
            <span>{p.task_done}/{p.task_total} tasks</span>
            <span style={{ fontWeight: 700, color: sc.color }}>{pct}%</span>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: 'var(--text-muted)' }}>
        {p.manager && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ width: 18, height: 18, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#fff', fontWeight: 700 }}>
              {p.manager.name?.[0]?.toUpperCase()}
            </div>
            <span>{p.manager.name}</span>
          </div>
        )}
        {p.priority && (
          <span style={{
            fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20,
            background: PRIORITY_COLOR[p.priority] + '18', color: PRIORITY_COLOR[p.priority],
          }}>{p.priority}</span>
        )}
        {p.ticket_open > 0 && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#f59e0b' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>confirmation_number</span>{p.ticket_open}
          </span>
        )}
        {p.due_date && (
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 3 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>calendar_today</span>
            {new Date(p.due_date).toLocaleDateString()}
          </span>
        )}
      </div>
    </div>
  )
}

/* ── Main page ────────────────────────────────────────────────────── */
export default function PMProjects({ onSelectProject }) {
  const [projects, setProjects]     = useState([])
  const [members, setMembers]       = useState([])
  const [loading, setLoading]       = useState(true)
  const [loadError, setLoadError]   = useState(false)
  const [filterStatus, setFilter]   = useState('')
  const [search, setSearch]         = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const reqId = useRef(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [editProject, setEditProject] = useState(null) // null = create mode

  // Debounce search so we don't refetch per keystroke
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  // Members only need loading once (used by the drawer's PM dropdown)
  useEffect(() => {
    pmAssignableMembers().then(m => setMembers(m.data || [])).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    const id = ++reqId.current
    setLoading(true)
    setLoadError(false)
    try {
      const p = await pmListProjects({ status: filterStatus || undefined, q: debouncedSearch || undefined }, { silent: true })
      if (id !== reqId.current) return // ignore out-of-order responses
      setProjects(p.data || [])
    } catch {
      if (id === reqId.current) setLoadError(true)
    } finally { if (id === reqId.current) setLoading(false) }
  }, [filterStatus, debouncedSearch])

  useEffect(() => { load() }, [load])

  const hasLoaded = useRef(false)
  if (!loading && !loadError) hasLoaded.current = true

  const openCreate = () => { setEditProject(null); setSidebarOpen(true) }
  const openEdit   = (p) => { setEditProject(p);   setSidebarOpen(true) }
  const closeSidebar = () => setSidebarOpen(false)

  return (
    <>
      <style>{`
        .project-card:hover .card-edit-btn, .card-edit-btn:focus-visible { opacity: 1 !important; }
      `}</style>

      <div style={{ padding: '28px 28px 40px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Projects</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{projects.length} project{projects.length !== 1 ? 's' : ''}</p>
          </div>
          <button className="btn btn-primary" onClick={openCreate} style={{ gap: 6 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span> New Project
          </button>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 22, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 300 }}>
            <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', fontSize: 16, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
            <input
              type="search"
              aria-label="Search projects"
              className="form-input"
              style={{ paddingLeft: 34 }}
              placeholder="Search projects…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              onClick={() => setFilter('')}
              aria-pressed={!filterStatus}
              style={{
                padding: '7px 14px', borderRadius: 20, border: '1px solid var(--border-strong)',
                background: !filterStatus ? 'var(--accent)' : 'var(--surface)',
                color: !filterStatus ? '#fff' : 'var(--text-secondary)',
                cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all .12s',
              }}
            >All</button>
            {STATUSES.map(s => (
              <button
                key={s.key}
                onClick={() => setFilter(s.key === filterStatus ? '' : s.key)}
                aria-pressed={filterStatus === s.key}
                style={{
                  padding: '7px 14px', borderRadius: 20, border: `1px solid ${s.color}40`,
                  background: filterStatus === s.key ? s.color : 'var(--surface)',
                  color: filterStatus === s.key ? '#fff' : s.color,
                  cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all .12s',
                }}
              >{s.label}</button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loadError ? (
          <div role="alert" style={{
            textAlign: 'center', padding: '48px 24px',
            background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)',
          }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, color: 'var(--danger)' }}>error_outline</span>
            <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', margin: '8px 0 6px' }}>Couldn't load projects</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Check your connection and try again.</div>
            <button className="btn btn-primary btn-sm" onClick={load}>Retry</button>
          </div>
        ) : loading && !hasLoaded.current ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
            <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3 }} />
          </div>
        ) : !loading && projects.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '60px 24px',
            background: 'var(--surface)', borderRadius: 16,
            border: '1px dashed var(--border-strong)',
          }}>
            <div style={{ width: 64, height: 64, borderRadius: 20, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 30, color: 'var(--accent)' }}>folder_open</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', marginBottom: 6 }}>No projects found</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
              {search || filterStatus ? 'Try different filters' : 'Create your first project to get started'}
            </div>
            {!search && !filterStatus && (
              <button className="btn btn-primary" onClick={openCreate}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span> New Project
              </button>
            )}
          </div>
        ) : (
          <div aria-busy={loading || undefined} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14, opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            {projects.map(p => (
              <div key={p.id} className="project-card">
                <ProjectCard
                  p={p}
                  onClick={() => onSelectProject && onSelectProject(p)}
                  onEdit={openEdit}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {sidebarOpen && (
        <ProjectSidebar
          members={members}
          editProject={editProject}
          onClose={closeSidebar}
          onSave={load}
        />
      )}
    </>
  )
}
