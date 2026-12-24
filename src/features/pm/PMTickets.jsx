import React, { useEffect, useState, useCallback, useRef } from 'react'
import { pmListTickets, pmCreateTicket, pmUpdateTicket, pmAssignTicket, pmResolveTicket, pmListProjects } from './api'
import { usePMPerm } from './PMPermContext'
import { friendlyError } from '../../lib/axios'

const STATUS_COLOR   = { open: '#3b82f6', in_progress: '#f59e0b', completed: '#10b981', resolved: '#10b981', cancelled: '#ef4444' }
const STATUS_ICON    = { open: 'radio_button_unchecked', in_progress: 'autorenew', completed: 'check_circle', resolved: 'verified', cancelled: 'cancel' }
const PRIORITY_COLOR = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }
const PRIORITY_BG    = { low: 'rgba(16,185,129,0.10)', medium: 'rgba(245,158,11,0.10)', high: 'rgba(239,68,68,0.10)' }
const STATUSES   = ['open', 'in_progress', 'completed', 'resolved', 'cancelled']
const PRIORITIES = ['low', 'medium', 'high']

const labelStyle = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }

const EMPTY_TICKET = {
  issue_title: '', description: '', device_name: '', room_location: '',
  priority: 'medium', urgency: 'medium', status: 'open',
  project_id: '', assigned_user_id: '',
}

// ── Unified ticket sidebar (create + edit) ────────────────────────────────────
function TicketSidebar({ ticket, projects, onClose, onSave, onCreate, onResolve, canCreate, canUpdate }) {
  const canEdit = ticket ? canUpdate : canCreate
  const isEdit = !!ticket
  const [form, setForm] = useState(isEdit ? {
    issue_title:      ticket.issue_title      || '',
    description:      ticket.description      || '',
    device_name:      ticket.device_name      || '',
    room_location:    ticket.room_location    || '',
    priority:         ticket.priority         || 'medium',
    urgency:          ticket.urgency          || 'medium',
    status:           ticket.status           || 'open',
    project_id:       ticket.project_id       ?? '',
    assigned_user_id: ticket.assignee?.id ?? ticket.assigned_user_id ?? '',
  } : { ...EMPTY_TICKET })

  // Only team members of the linked project
  const teamMembers = projects.find(p => p.id === parseInt(form.project_id))?.team || []

  const [saving, setSaving]     = useState(false)
  const [resolving, setResolving] = useState(false)
  const [error, setError]       = useState(null)
  const [visible, setVisible]   = useState(false)

  useEffect(() => { requestAnimationFrame(() => setVisible(true)) }, [])

  const initialForm = isEdit ? {
    issue_title: ticket.issue_title || '', description: ticket.description || '',
    device_name: ticket.device_name || '', room_location: ticket.room_location || '',
    priority: ticket.priority || 'medium', urgency: ticket.urgency || 'medium',
    status: ticket.status || 'open',
    project_id: ticket.project_id ?? '',
    assigned_user_id: ticket.assignee?.id ?? ticket.assigned_user_id ?? '',
  } : EMPTY_TICKET
  const dirty = JSON.stringify(form) !== JSON.stringify(initialForm)

  const close = () => { setVisible(false); setTimeout(onClose, 260) }
  const set   = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving && !resolving) close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [saving, resolving])

  const isResolved = isEdit && (ticket.status === 'resolved' || ticket.status === 'completed')

  const handleSubmit = async () => {
    if (saving) return
    if (!form.issue_title.trim()) { setError('Title is required'); return }
    setSaving(true); setError(null)
    try {
      const payload = {
        issue_title:      form.issue_title.trim(),
        description:      form.description,
        device_name:      form.device_name      || null,
        room_location:    form.room_location    || null,
        priority:         form.priority,
        urgency:          form.urgency,
        status:           form.status,
        project_id:       form.project_id       ? parseInt(form.project_id)       : null,
        assigned_user_id: form.assigned_user_id ? parseInt(form.assigned_user_id) : null,
      }
      if (isEdit) { await onSave(ticket.id, payload) }
      else        { await onCreate(payload) }
      close()
    } catch (e) { setError(friendlyError(e, 'Failed to save')) }
    finally { setSaving(false) }
  }

  const handleResolve = async () => {
    if (resolving) return
    setResolving(true); setError(null)
    try { await onResolve(ticket.id); close() }
    catch (e) { setError(friendlyError(e, 'Failed to resolve')) }
    finally { setResolving(false) }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={close}
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
          backdropFilter: 'blur(2px)', zIndex: 400,
          opacity: visible ? 1 : 0, transition: 'opacity 0.25s ease',
        }}
      />

      {/* Drawer panel */}
      <div role="dialog" aria-modal="true" aria-labelledby="pm-ticket-drawer-title" style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, width: 460, maxWidth: '100vw',
        background: 'var(--surface)', borderLeft: '1px solid var(--border-strong)',
        boxShadow: '-8px 0 40px rgba(0,0,0,0.18)', zIndex: 401,
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
        transform: visible ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 0.26s cubic-bezier(0.4,0,0.2,1)',
      }}>

        {/* Header */}
        <div style={{ padding: '22px 24px 18px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {isEdit && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--border)', padding: '2px 7px', borderRadius: 6 }}>{ticket.ticket_id}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: PRIORITY_BG[ticket.priority] || 'var(--surface-2)', color: PRIORITY_COLOR[ticket.priority] || '#888' }}>{ticket.priority}</span>
                </div>
              )}
              <h2 id="pm-ticket-drawer-title" style={{ margin: 0, fontWeight: 800, fontSize: 17, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                {isEdit ? (canEdit ? 'Edit Ticket' : 'Ticket Details') : 'New Ticket'}
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {isEdit ? 'Update the ticket details below' : 'Report an issue or request'}
              </div>
            </div>
            <button
              onClick={close}
              aria-label="Close"
              style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', cursor: 'pointer', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexShrink: 0 }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>close</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {!canEdit && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--warning-bg)', border: '1px solid var(--warning)', borderRadius: 8, fontSize: 12, color: 'var(--warning)', marginBottom: 14 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>lock</span>
              You have read-only access to tickets
            </div>
          )}
          {error && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 14 }}>{error}</div>}

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="pm-tk-title" style={labelStyle}>Issue Title *</label>
            <input id="pm-tk-title" className="form-input" value={form.issue_title} onChange={e => set('issue_title', e.target.value)} placeholder="Describe the issue" autoFocus disabled={!canEdit} />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="pm-tk-desc" style={labelStyle}>Description</label>
            <textarea id="pm-tk-desc" className="form-input" rows={3} value={form.description} onChange={e => set('description', e.target.value)} placeholder="More details about the issue…" style={{ resize: 'vertical' }} disabled={!canEdit} />
          </div>

          {isEdit && (
            <div style={{ marginBottom: 14 }}>
              <div id="pm-tk-status-label" style={labelStyle}>Status</div>
              <div role="group" aria-labelledby="pm-tk-status-label" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {STATUSES.map(s => {
                  const c = STATUS_COLOR[s]
                  const active = form.status === s
                  return (
                    <button key={s} type="button" aria-pressed={active} disabled={!canEdit} onClick={() => canEdit && set('status', s)} style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      padding: '5px 12px', borderRadius: 20, fontSize: 11, fontWeight: active ? 700 : 500,
                      border: `1px solid ${active ? c : 'var(--border-strong)'}`,
                      background: active ? c + '18' : 'transparent',
                      color: active ? c : 'var(--text-muted)',
                      cursor: canEdit ? 'pointer' : 'default', transition: 'all .12s',
                      opacity: !canEdit && !active ? 0.45 : 1,
                    }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 12, color: c }}>{STATUS_ICON[s]}</span>
                      {s.replace('_', ' ')}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <label htmlFor="pm-tk-priority" style={labelStyle}>Priority</label>
              <select id="pm-tk-priority" className="form-input" value={form.priority} onChange={e => set('priority', e.target.value)} disabled={!canEdit}>
                {PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)} Priority</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pm-tk-urgency" style={labelStyle}>Urgency</label>
              <select id="pm-tk-urgency" className="form-input" value={form.urgency} onChange={e => set('urgency', e.target.value)} disabled={!canEdit}>
                {PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)} Urgency</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pm-tk-device" style={labelStyle}>Device Name</label>
              <input id="pm-tk-device" className="form-input" value={form.device_name} onChange={e => set('device_name', e.target.value)} placeholder="e.g. Printer 2F" disabled={!canEdit} />
            </div>
            <div>
              <label htmlFor="pm-tk-room" style={labelStyle}>Room / Location</label>
              <input id="pm-tk-room" className="form-input" value={form.room_location} onChange={e => set('room_location', e.target.value)} placeholder="e.g. Floor 2" disabled={!canEdit} />
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="pm-tk-project" style={labelStyle}>Link to Project</label>
            <select id="pm-tk-project" className="form-input" value={form.project_id} onChange={e => { set('project_id', e.target.value); set('assigned_user_id', '') }} disabled={!canEdit}>
              <option value="">— No project —</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 18 }}>
            <label htmlFor="pm-tk-assign" style={labelStyle}>Assign To</label>
            <select id="pm-tk-assign" className="form-input" value={form.assigned_user_id} onChange={e => set('assigned_user_id', e.target.value)} disabled={!canEdit || !form.project_id}>
              <option value="">{form.project_id ? (teamMembers.length ? '— Unassigned —' : '— No team members —') : '— Select a project first —'}</option>
              {teamMembers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          {isEdit && (ticket.created_at || ticket.resolved_at) && (
            <div style={{ padding: '12px 0', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 7 }}>
              {ticket.created_at && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>schedule</span>
                  Reported {new Date(ticket.created_at).toLocaleDateString()}
                </div>
              )}
              {ticket.resolved_at && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#10b981' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>verified</span>
                  Resolved {new Date(ticket.resolved_at).toLocaleDateString()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexShrink: 0 }}>
          {isEdit && !isResolved && canUpdate ? (
            <button onClick={handleResolve} disabled={resolving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(16,185,129,0.3)', background: 'var(--success-bg)', color: 'var(--success)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>verified</span>
              {resolving ? 'Resolving…' : 'Mark Resolved'}
            </button>
          ) : isEdit && isResolved ? (
            <span style={{ fontSize: 12, color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>check_circle</span>Resolved
            </span>
          ) : <div />}

          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={close} className="btn btn-ghost">{canEdit ? 'Cancel' : 'Close'}</button>
            {canEdit && (
              <button onClick={handleSubmit} disabled={saving || (isEdit && !dirty) || !form.issue_title.trim()} className="btn btn-primary">
                {saving ? (isEdit ? 'Saving…' : 'Creating…') : (isEdit ? 'Save Changes' : 'Create Ticket')}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ── Ticket row ────────────────────────────────────────────────────────────────
function TicketRow({ t, onClick }) {
  const sc = STATUS_COLOR[t.status] || '#888'
  const pc = PRIORITY_COLOR[t.priority] || '#888'
  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`Open ticket ${t.ticket_id || ''} ${t.issue_title}`}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      style={{
        background: 'var(--surface)', borderRadius: 10, border: '1px solid var(--border)',
        padding: '14px 18px', display: 'grid',
        gridTemplateColumns: '1fr auto', gap: 14, alignItems: 'center',
        transition: 'border-color .12s, box-shadow .12s', cursor: 'pointer',
      }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.boxShadow = '0 0 0 2px var(--accent-light)' }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.boxShadow = 'none' }}
    >
      <div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 5 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', fontWeight: 600 }}>{t.ticket_id}</span>
          <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>{t.issue_title}</span>
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
          {t.project_name && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>folder</span>{t.project_name}</span>}
          {t.assignee && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>person</span>{t.assignee.name}</span>}
          {t.device_name && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>devices</span>{t.device_name}</span>}
          {t.room_location && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>location_on</span>{t.room_location}</span>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: PRIORITY_BG[t.priority] || 'var(--surface-2)', color: pc }}>{t.priority}</span>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: sc + '18', color: sc }}>{t.status?.replace('_', ' ')}</span>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)', opacity: 0.4 }}>chevron_right</span>
      </div>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function PMTickets() {
  const { can, isAdmin } = usePMPerm()
  const canCreate = isAdmin || can('tickets', 'create')
  const canUpdate = isAdmin || can('tickets', 'update')

  const [tickets, setTickets]     = useState([])
  const [projects, setProjects]   = useState([])
  const [loading, setLoading]     = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [filters, setFilters]     = useState({ status: '', priority: '', project_id: '', q: '' })
  const [debouncedQ, setDebouncedQ] = useState('')
  const [sidebarTicket, setSidebar] = useState(undefined) // undefined=closed, null=create, ticket=edit
  const reqId = useRef(0)
  const setF = (k, v) => setFilters(f => ({ ...f, [k]: v }))

  // Projects don't change with the filters — load once
  useEffect(() => {
    pmListProjects().then(p => setProjects(p.data || [])).catch(() => {})
  }, [])

  // Debounce the free-text search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(filters.q.trim()), 300)
    return () => clearTimeout(t)
  }, [filters.q])

  const load = useCallback(async () => {
    const id = ++reqId.current
    setLoading(true)
    setLoadError(false)
    try {
      const params = {}
      if (filters.status)     params.status = filters.status
      if (filters.priority)   params.priority = filters.priority
      if (filters.project_id) params.project_id = filters.project_id
      if (debouncedQ)         params.q = debouncedQ
      const t = await pmListTickets(params, { silent: true })
      if (id !== reqId.current) return // stale response
      setTickets(t.data || [])
    } catch {
      if (id === reqId.current) setLoadError(true)
    } finally { if (id === reqId.current) setLoading(false) }
  }, [filters.status, filters.priority, filters.project_id, debouncedQ])

  useEffect(() => { load() }, [load])

  // Sidebar shows its own inline error, so skip the global toast
  const handleCreate  = async (data) => { await pmCreateTicket(data, { silent: true }); load() }
  const handleSave    = async (id, data) => { await pmUpdateTicket(id, data, { silent: true }); load() }
  const handleResolve = async (id) => { await pmResolveTicket(id, { silent: true }); load() }
  const hasFilters = !!(filters.status || filters.priority || filters.project_id || filters.q.trim())

  const openCount       = tickets.filter(t => t.status === 'open').length
  const inProgressCount = tickets.filter(t => t.status === 'in_progress').length

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Tickets</h1>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#3b82f6', background: 'rgba(59,130,246,0.10)', padding: '2px 10px', borderRadius: 20 }}>{openCount} open</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b', background: 'rgba(245,158,11,0.10)', padding: '2px 10px', borderRadius: 20 }}>{inProgressCount} in progress</span>
          </div>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => setSidebar(null)}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span> New Ticket
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 260 }}>
          <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
          <input className="form-input" type="search" aria-label="Search tickets" style={{ paddingLeft: 32 }} placeholder="Search tickets…" value={filters.q} onChange={e => setF('q', e.target.value)} />
        </div>
        <select className="form-input" aria-label="Filter by status" style={{ maxWidth: 160 }} value={filters.status} onChange={e => setF('status', e.target.value)}>
          <option value="">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </select>
        <select className="form-input" aria-label="Filter by priority" style={{ maxWidth: 140 }} value={filters.priority} onChange={e => setF('priority', e.target.value)}>
          <option value="">All Priorities</option>
          {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="form-input" aria-label="Filter by project" style={{ maxWidth: 200 }} value={filters.project_id} onChange={e => setF('project_id', e.target.value)}>
          <option value="">All Projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} /></div>
      ) : loadError ? (
        <div role="alert" style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 30, color: 'var(--danger)' }}>error_outline</span>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', margin: '8px 0 4px' }}>Couldn't load tickets</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>Check your connection and try again.</div>
          <button className="btn btn-primary btn-sm" onClick={load}>Retry</button>
        </div>
      ) : tickets.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px dashed var(--border-strong)' }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'rgba(59,130,246,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 26, color: '#3b82f6' }}>confirmation_number</span>
          </div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>{hasFilters ? 'No tickets match your filters' : 'No tickets found'}</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {hasFilters ? 'Try adjusting the filters above.' : canCreate ? 'All clear! Create a ticket to track an issue.' : 'All clear! Tickets will appear here once reported.'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {tickets.map(t => <TicketRow key={t.id} t={t} onClick={() => setSidebar(t)} />)}
        </div>
      )}

      {sidebarTicket !== undefined && (
        <TicketSidebar
          ticket={sidebarTicket}
          projects={projects}
          canCreate={canCreate}
          canUpdate={canUpdate}
          onClose={() => setSidebar(undefined)}
          onSave={handleSave}
          onCreate={handleCreate}
          onResolve={handleResolve}
        />
      )}
    </div>
  )
}
