import React, { useEffect, useState, useCallback, useRef } from 'react'
import { pmListProjects, pmListAllTasks, pmCreateTask, pmUpdateTask, pmDeleteTask } from './api'
import { usePMPerm } from './PMPermContext'
import { friendlyError } from '../../lib/axios'

const STATUS_COLOR = { pending: '#f59e0b', in_progress: '#3b82f6', completed: '#10b981', cancelled: '#ef4444' }
const STATUS_ICON  = { pending: 'radio_button_unchecked', in_progress: 'autorenew', completed: 'check_circle', cancelled: 'cancel' }
const STATUS_CYCLE = { pending: 'in_progress', in_progress: 'completed', completed: 'pending', cancelled: 'pending' }
const STATUSES     = ['pending', 'in_progress', 'completed', 'cancelled']

function Avatar({ name, size = 24 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.4, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
      {name?.[0]?.toUpperCase() || '?'}
    </div>
  )
}

// ── Delete confirm dialog ─────────────────────────────────────────────────────
function DeleteConfirm({ task, onConfirm, onCancel, busy = false, error = null }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) { e.preventDefault(); onCancel() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onCancel])

  return (
    <div data-pm-nested style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(3px)', zIndex: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="pm-del-task-title" aria-describedby="pm-del-task-msg" style={{ background: 'var(--surface)', borderRadius: 16, padding: '28px 28px 24px', maxWidth: 380, width: '90%', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 20, color: '#dc2626' }}>delete_outline</span>
          </div>
          <div>
            <div id="pm-del-task-title" style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>Delete Task</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>This action cannot be undone</div>
          </div>
        </div>
        <p id="pm-del-task-msg" style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: 1.6 }}>
          Are you sure you want to delete <strong>"{task.title}"</strong>?
        </p>
        {error && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 14 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} disabled={busy} className="btn btn-ghost" style={{ fontSize: 13 }}>Cancel</button>
          <button onClick={onConfirm} disabled={busy} autoFocus className="btn btn-danger" style={{ fontSize: 13 }}>{busy ? 'Deleting…' : 'Delete'}</button>
        </div>
      </div>
    </div>
  )
}

// ── Task sidebar (create + edit) ──────────────────────────────────────────────
function TaskSidebar({ task, projects, projectsError, onClose, onSave, onCreate, onDelete, canDelete, canCreate, canUpdate }) {
  const isEdit = !!task
  const canEdit = isEdit ? canUpdate : canCreate
  const [form, setForm] = useState({
    title:            task?.title            || '',
    description:      task?.description      || '',
    status:           task?.status           || 'pending',
    assigned_user_id: task?.assignee?.id ?? task?.assigned_user_id ?? '',
    due_date:         task?.due_date ? task.due_date.slice(0, 10) : '',
    project_id:       task?.project_id || (projects[0]?.id || ''),
  })

  // Only show team members of the selected project
  const teamMembers = projects.find(p => p.id === parseInt(form.project_id))?.team || []
  const [saving, setSaving]       = useState(false)
  const [deleting, setDeleting]   = useState(false)
  const [error, setError]         = useState(null)
  const [visible, setVisible]     = useState(false)
  const [showDel, setShowDel]     = useState(false)
  const [delError, setDelError]   = useState(null)

  useEffect(() => { requestAnimationFrame(() => setVisible(true)) }, [])

  const originalForm = {
    title: task?.title || '', description: task?.description || '',
    status: task?.status || 'pending',
    assigned_user_id: task?.assignee?.id ?? task?.assigned_user_id ?? '',
    due_date: task?.due_date ? task.due_date.slice(0, 10) : '',
    project_id: task?.project_id || (projects[0]?.id || ''),
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(originalForm)

  const close = () => { setVisible(false); setTimeout(onClose, 260) }
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Escape closes the drawer (the delete dialog handles its own Escape)
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !e.defaultPrevented && !showDel && !saving) close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showDel, saving])

  const handleSubmit = async () => {
    if (saving) return
    if (!form.title.trim()) { setError('Title is required'); return }
    if (!form.project_id) { setError('Select a project'); return }
    setSaving(true); setError(null)
    try {
      const payload = {
        title:            form.title.trim(),
        description:      form.description,
        status:           form.status,
        assigned_user_id: form.assigned_user_id ? parseInt(form.assigned_user_id) : null,
        due_date:         form.due_date || null,
      }
      if (isEdit) await onSave(task.project_id, task.id, payload)
      else        await onCreate(parseInt(form.project_id), payload)
      close()
    } catch (e) { setError(friendlyError(e, 'Failed to save')) }
    finally { setSaving(false) }
  }

  const handleDelete = async () => {
    if (deleting) return
    setDeleting(true); setDelError(null)
    try { await onDelete(task.project_id, task.id); setShowDel(false); close() }
    catch (e) { setDelError(friendlyError(e, 'Failed to delete task')) }
    finally { setDeleting(false) }
  }

  return (
    <>
      <div onClick={close} aria-hidden="true" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)', zIndex: 400, opacity: visible ? 1 : 0, transition: 'opacity 0.25s ease' }} />
      <div role="dialog" aria-modal="true" aria-labelledby="pm-task-drawer-title" style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 440, maxWidth: '100vw', background: 'var(--surface)', borderLeft: '1px solid var(--border-strong)', boxShadow: '-8px 0 40px rgba(0,0,0,0.18)', zIndex: 401, display: 'flex', flexDirection: 'column', overflow: 'hidden', transform: visible ? 'translateX(0)' : 'translateX(100%)', transition: 'transform 0.26s cubic-bezier(0.4,0,0.2,1)' }}>
        {/* Header */}
        <div style={{ padding: '22px 24px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="pm-task-drawer-title" style={{ margin: 0, fontWeight: 800, fontSize: 17, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{isEdit ? (canEdit ? 'Edit Task' : 'Task Details') : 'New Task'}</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{isEdit ? `In ${task.project_name}` : 'Fill in the details to create a task'}</div>
          </div>
          <button onClick={close} aria-label="Close" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', cursor: 'pointer', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexShrink: 0 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>close</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {!canEdit && (
            <div style={{ display:'flex',alignItems:'center',gap:8,padding:'8px 12px',background:'var(--warning-bg)',border:'1px solid var(--warning)',borderRadius:8,fontSize:12,color:'var(--warning)',marginBottom:14 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>lock</span>
              You have read-only access to tasks
            </div>
          )}
          {error && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 14 }}>{error}</div>}

          {!isEdit && (
            <div style={{ marginBottom: 16 }}>
              <label htmlFor="pm-task-project" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Project *</label>
              {projectsError && <div role="alert" style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 6 }}>Couldn't load projects — close and reopen to try again.</div>}
              <select id="pm-task-project" className="form-input" value={form.project_id} onChange={e => { set('project_id', e.target.value); set('assigned_user_id', '') }}>
                <option value="">— Select project —</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <label htmlFor="pm-task-title" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Title *</label>
            <input id="pm-task-title" className="form-input" value={form.title} onChange={e => set('title', e.target.value)} placeholder="Task title" autoFocus disabled={!canEdit} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label htmlFor="pm-task-desc" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Description</label>
            <textarea id="pm-task-desc" className="form-input" rows={3} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Add more details…" style={{ resize: 'vertical' }} disabled={!canEdit} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <div id="pm-task-status-label" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>Status</div>
            <div role="group" aria-labelledby="pm-task-status-label" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {STATUSES.map(s => {
                const c = STATUS_COLOR[s]; const active = form.status === s
                return (
                  <button key={s} type="button" aria-pressed={active} onClick={() => canEdit && set('status', s)} disabled={!canEdit} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 13px', borderRadius: 20, fontSize: 12, fontWeight: active ? 700 : 500, border: `1px solid ${active ? c : 'var(--border-strong)'}`, background: active ? c + '18' : 'transparent', color: active ? c : 'var(--text-muted)', cursor: canEdit ? 'pointer' : 'default', transition: 'all .12s' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 13, color: c }}>{STATUS_ICON[s]}</span>
                    {s.replace('_', ' ')}
                  </button>
                )
              })}
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label htmlFor="pm-task-assignee" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Assignee</label>
            <select id="pm-task-assignee" className="form-input" value={form.assigned_user_id} onChange={e => set('assigned_user_id', e.target.value)} disabled={!canEdit || !form.project_id}>
              <option value="">{form.project_id ? (teamMembers.length ? '— Unassigned —' : '— No team members —') : '— Select a project first —'}</option>
              {teamMembers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label htmlFor="pm-task-due" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Due Date</label>
            <input id="pm-task-due" className="form-input" type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)} disabled={!canEdit} />
          </div>

          {isEdit && (task.assignee || task.created_at) && (
            <div style={{ padding: '14px 0', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {task.assignee && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>person</span>
                  Assigned to <strong style={{ color: 'var(--text-secondary)' }}>{task.assignee.name}</strong>
                </div>
              )}
              {task.created_at && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>schedule</span>
                  Created {new Date(task.created_at).toLocaleDateString()}
                </div>
              )}
              {task.completed_at && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#10b981' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>check_circle</span>
                  Completed {new Date(task.completed_at).toLocaleDateString()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexShrink: 0 }}>
          {isEdit && canDelete ? (
            <button onClick={() => { setDelError(null); setShowDel(true) }} disabled={deleting} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete_outline</span>
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          ) : <div />}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={close} className="btn btn-ghost">{canEdit ? 'Cancel' : 'Close'}</button>
            {canEdit && (
              <button onClick={handleSubmit} disabled={saving || (isEdit && !dirty) || !form.title.trim()} className="btn btn-primary">
                {saving ? (isEdit ? 'Saving…' : 'Adding…') : (isEdit ? 'Save Changes' : 'Add Task')}
              </button>
            )}
          </div>
        </div>
      </div>

      {showDel && (
        <DeleteConfirm
          task={task}
          busy={deleting}
          error={delError}
          onConfirm={handleDelete}
          onCancel={() => setShowDel(false)}
        />
      )}
    </>
  )
}

// ── Task row ──────────────────────────────────────────────────────────────────
function TaskRow({ task, onUpdate, onClick, onDelete, canDelete, canUpdate }) {
  const color = STATUS_COLOR[task.status] || '#888'
  const isOverdue = task.due_date && task.status !== 'completed' && task.status !== 'cancelled' && new Date(task.due_date) < new Date()
  const [showDel, setShowDel] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [delError, setDelError] = useState(null)

  const cycle = async () => {
    if (!canUpdate || statusBusy) return
    setStatusBusy(true)
    try { await onUpdate(task.project_id, task.id, { status: STATUS_CYCLE[task.status] || 'pending' }) }
    catch { /* interceptor toasts */ }
    finally { setStatusBusy(false) }
  }

  const confirmDelete = async () => {
    if (deleting) return
    setDeleting(true); setDelError(null)
    try { await onDelete(task.project_id, task.id); setShowDel(false) }
    catch (e) { setDelError(friendlyError(e, 'Failed to delete task')) }
    finally { setDeleting(false) }
  }

  return (
    <>
      <div
        onClick={onClick}
        role="button"
        tabIndex={0}
        aria-label={`Open task ${task.title}`}
        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick() } }}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'var(--surface)', borderRadius: 10, border: '1px solid var(--border)', transition: 'border-color .12s, box-shadow .12s', cursor: 'pointer', position: 'relative' }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.boxShadow = '0 0 0 2px var(--accent-light)' }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.boxShadow = 'none' }}
      >
        {/* Status cycle */}
        <button onClick={e => { e.stopPropagation(); cycle() }} onKeyDown={e => e.stopPropagation()}
          title={canUpdate ? `Mark as ${(STATUS_CYCLE[task.status] || 'pending').replace('_', ' ')}` : undefined}
          aria-label={canUpdate ? `Status ${task.status.replace('_', ' ')}. Mark as ${(STATUS_CYCLE[task.status] || 'pending').replace('_', ' ')}` : `Status ${task.status.replace('_', ' ')}`}
          disabled={!canUpdate || statusBusy} aria-busy={statusBusy || undefined}
          style={{ background: 'none', border: 'none', cursor: canUpdate ? 'pointer' : 'default', padding: 0, flexShrink: 0, opacity: statusBusy ? 0.5 : 1 }}>
          <span className="material-icons" aria-hidden="true" style={{ color, fontSize: 20 }}>{STATUS_ICON[task.status]}</span>
        </button>

        {/* Task info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', textDecoration: task.status === 'completed' ? 'line-through' : 'none', opacity: task.status === 'completed' ? 0.6 : 1 }}>{task.title}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
            {/* Project badge */}
            <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 6, background: 'var(--accent-light)', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 10 }}>folder</span>
              {task.project_name}
            </span>
            {task.description && (
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 280 }}>{task.description}</span>
            )}
          </div>
        </div>

        {/* Right meta */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
          {task.due_date && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: isOverdue ? '#ef4444' : 'var(--text-muted)', fontWeight: isOverdue ? 600 : 400 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>calendar_today</span>
              {new Date(task.due_date).toLocaleDateString()}
            </span>
          )}
          {task.assignee && <Avatar name={task.assignee.name} size={22} />}
          <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: color + '18', color, whiteSpace: 'nowrap' }}>
            {task.status.replace('_', ' ')}
          </span>
          {canDelete && (
            <button
              onClick={e => { e.stopPropagation(); setDelError(null); setShowDel(true) }}
              onKeyDown={e => e.stopPropagation()}
              title="Delete task"
              aria-label={`Delete task ${task.title}`}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '3px 5px', borderRadius: 6, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', opacity: 0.6, transition: 'opacity .12s, color .12s' }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.color = '#dc2626' }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '0.6'; e.currentTarget.style.color = 'var(--text-muted)' }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>delete_outline</span>
            </button>
          )}
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)', opacity: 0.5 }}>chevron_right</span>
        </div>
      </div>

      {showDel && (
        <DeleteConfirm
          task={task}
          busy={deleting}
          error={delError}
          onConfirm={confirmDelete}
          onCancel={() => setShowDel(false)}
        />
      )}
    </>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function PMTasks() {
  const { can, isAdmin } = usePMPerm()
  const [projects, setProjects]       = useState([])
  const [tasks, setTasks]             = useState([])
  const [loading, setLoading]         = useState(false)
  const [loadError, setLoadError]     = useState(false)
  const [projectsError, setProjectsError] = useState(false)
  const [projectFilter, setProjectF]  = useState('')
  const [statusFilter, setStatusF]    = useState('')
  const [search, setSearch]           = useState('')
  const [sidebarTask, setSidebar]     = useState(undefined)
  const searchRef                     = useRef(null)

  const canDelete = isAdmin || can('tasks', 'delete')
  const canCreate = isAdmin || can('tasks', 'create')
  const canUpdate = isAdmin || can('tasks', 'update')

  useEffect(() => {
    pmListProjects().then(p => setProjects(p.data || [])).catch(() => setProjectsError(true))
  }, [])

  const loadTasks = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const params = {}
      if (projectFilter) params.project_id = projectFilter
      if (statusFilter)  params.status = statusFilter
      const res = await pmListAllTasks(params, { silent: true })
      setTasks(res.data || [])
    } catch { setLoadError(true) } finally { setLoading(false) }
  }, [projectFilter, statusFilter])

  useEffect(() => { loadTasks() }, [loadTasks])

  const handleCreate = async (pid, data) => { await pmCreateTask(pid, data); loadTasks() }
  const handleUpdate = async (pid, tid, data) => { await pmUpdateTask(pid, tid, data); loadTasks() }
  const handleDelete = async (pid, tid) => { await pmDeleteTask(pid, tid); loadTasks() }

  // Client-side search filter
  const filtered = tasks.filter(t => !search.trim() || t.title?.toLowerCase().includes(search.toLowerCase()) || t.project_name?.toLowerCase().includes(search.toLowerCase()))
  const counts   = tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] || 0) + 1; return acc }, {})

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Tasks</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            {loading ? 'Loading…' : `${filtered.length} task${filtered.length !== 1 ? 's' : ''}${projectFilter ? ` · ${projects.find(p => p.id == projectFilter)?.name || ''}` : ' across all projects'}`}
          </p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => setSidebar(null)}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span> New Task
          </button>
        )}
      </div>

      {/* Controls row */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {/* Search */}
        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 280 }}>
          <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
          <input ref={searchRef} type="search" aria-label="Search tasks or projects" className="form-input" style={{ paddingLeft: 32, paddingRight: search ? 32 : 12 }} placeholder="Search tasks or projects…" value={search} onChange={e => setSearch(e.target.value)} />
          {search && (
            <button onClick={() => { setSearch(''); searchRef.current?.focus() }} aria-label="Clear search" style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2, display: 'flex', alignItems: 'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>close</span>
            </button>
          )}
        </div>

        {/* Project filter */}
        <select className="form-input" aria-label="Filter by project" style={{ flex: '1 1 160px', maxWidth: 220 }} value={projectFilter} onChange={e => { setProjectF(e.target.value) }}>
          <option value="">All Projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>

        {/* Status filters */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STATUSES.map(s => (
            <button key={s} onClick={() => setStatusF(s === statusFilter ? '' : s)} aria-pressed={statusFilter === s} style={{
              padding: '7px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700,
              border: `1px solid ${STATUS_COLOR[s]}40`,
              background: statusFilter === s ? STATUS_COLOR[s] : 'var(--surface)',
              color: statusFilter === s ? '#fff' : STATUS_COLOR[s],
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, transition: 'all .12s',
            }}>
              {s.replace('_', ' ')}
              {counts[s] > 0 && (
                <span style={{ background: statusFilter === s ? 'rgba(255,255,255,0.3)' : STATUS_COLOR[s] + '30', color: statusFilter === s ? '#fff' : STATUS_COLOR[s], borderRadius: 10, padding: '0 5px', fontSize: 10, fontWeight: 800 }}>
                  {counts[s]}
                </span>
              )}
            </button>
          ))}
          {(statusFilter || projectFilter || search) && (
            <button onClick={() => { setStatusF(''); setProjectF(''); setSearch('') }} style={{ padding: '7px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>close</span> Clear
            </button>
          )}
        </div>
      </div>

      {/* Task list */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} />
        </div>
      ) : loadError ? (
        <div role="alert" style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 30, color: 'var(--danger)' }}>error_outline</span>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', margin: '8px 0 4px' }}>Couldn't load tasks</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>Check your connection and try again.</div>
          <button className="btn btn-primary btn-sm" onClick={loadTasks}>Retry</button>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '56px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px dashed var(--border-strong)' }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 28, color: 'var(--accent)' }}>task_alt</span>
          </div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>
            {search || statusFilter || projectFilter ? 'No tasks match your filters' : 'No tasks yet'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {search || statusFilter || projectFilter ? 'Try adjusting the filters above' : canCreate ? 'Click "+ New Task" to create the first one' : 'Tasks will appear here once created'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.map(t => (
            <TaskRow
              key={t.id}
              task={t}
              onUpdate={handleUpdate}
              onClick={() => setSidebar(t)}
              onDelete={handleDelete}
              canDelete={canDelete}
              canUpdate={canUpdate}
            />
          ))}
        </div>
      )}

      {sidebarTask !== undefined && (
        <TaskSidebar
          task={sidebarTask}
          projects={projects}
          projectsError={projectsError}
          onClose={() => setSidebar(undefined)}
          onSave={handleUpdate}
          onCreate={handleCreate}
          onDelete={handleDelete}
          canDelete={canDelete}
          canCreate={canCreate}
          canUpdate={canUpdate}
        />
      )}
    </div>
  )
}
