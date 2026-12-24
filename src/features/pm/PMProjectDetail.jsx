import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { usePMPerm } from './PMPermContext'
import {
  pmGetProject, pmUpdateStatus, pmAssignTeam, pmRemoveMember,
  pmListTasks, pmCreateTask, pmUpdateTask, pmDeleteTask,
  pmListTickets, pmCreateTicket,
  pmListProjectAssets, pmListAssets, pmAssignAsset, pmCreateAndAssign, pmImportProjectAssets, pmRemoveProjectAsset, pmUpdateInstallation, pmUpdateAssignment,
  pmListDocs, pmUploadDoc, pmDeleteDoc,
  pmGetActivity, pmGetChat, pmSendChat,
  pmAssignableMembers,
} from './api'
import { client, friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'

// ── Constants ─────────────────────────────────────────────────────────────────
const STATUS_OPTIONS = [
  { key: 'design',       label: 'Design',       color: '#3431CC' },
  { key: 'wiring',       label: 'Wiring',       color: '#f59e0b' },
  { key: 'installation', label: 'Installation', color: '#3b82f6' },
  { key: 'handover',     label: 'Handover',     color: '#10b981' },
  { key: 'celebrated',   label: 'Celebrated',   color: '#ec4899' },
]
const TASK_SC    = { pending: '#f59e0b', in_progress: '#3b82f6', completed: '#10b981', cancelled: '#ef4444' }
const TASK_ICON  = { pending: 'radio_button_unchecked', in_progress: 'autorenew', completed: 'check_circle', cancelled: 'cancel' }
const TICKET_SC  = { open: '#3b82f6', in_progress: '#f59e0b', completed: '#10b981', resolved: '#10b981', cancelled: '#ef4444' }
const PRIO_COLOR = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }
const TABS = [
  { key: 'tasks',     label: 'Tasks',     icon: 'task_alt' },
  { key: 'tickets',   label: 'Tickets',   icon: 'confirmation_number' },
  { key: 'assets',    label: 'Assets',    icon: 'inventory_2' },
  { key: 'team',      label: 'Team',      icon: 'group' },
  { key: 'documents', label: 'Docs',      icon: 'description' },
  { key: 'chat',      label: 'Chat',      icon: 'chat' },
  { key: 'activity',  label: 'History',   icon: 'history' },
]

function Spinner() {
  return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" style={{ width: 24, height: 24, borderWidth: 3 }} /></div>
}

function LoadError({ what, onRetry }) {
  return (
    <div role="alert" style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: 13 }}>
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 28, display: 'block', color: 'var(--danger)', marginBottom: 8 }}>error_outline</span>
      Couldn't load {what}.
      <div style={{ marginTop: 12 }}><button className="btn btn-secondary btn-sm" onClick={onRetry}>Retry</button></div>
    </div>
  )
}

function Avatar({ name, size = 28 }) {
  const colors = ['#3431CC','#3b82f6','#10b981','#f59e0b','#ec4899','#5b58e8']
  const bg = colors[(name?.charCodeAt(0) || 0) % colors.length]
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.38, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
      {name?.[0]?.toUpperCase() || '?'}
    </div>
  )
}

// ── Tasks tab ─────────────────────────────────────────────────────────────────
function TasksTab({ projectId, team = [] }) {
  const { can, isAdmin } = usePMPerm()
  const canCreate = isAdmin || can('tasks', 'create')
  const canUpdate = isAdmin || can('tasks', 'update')
  const canDelete = isAdmin || can('tasks', 'delete')

  const [tasks, setTasks]     = useState([])
  const [loading, setLoad]    = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm]       = useState({ title: '', assigned_user_id: '', due_date: '' })
  const [adding, setAdding]   = useState(false)
  const [busyIds, setBusyIds] = useState({})
  const confirm = useConfirm()
  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const setBusy = (id, v) => setBusyIds(b => ({ ...b, [id]: v }))

  const load = useCallback(async () => {
    try {
      const t = await pmListTasks(projectId, {})
      setTasks(t.data || [])
      setLoadError(false)
    } catch { setLoadError(true) } finally { setLoad(false) }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const create = async () => {
    if (adding || !form.title.trim()) return
    setAdding(true)
    try {
      await pmCreateTask(projectId, { title: form.title, assigned_user_id: form.assigned_user_id ? parseInt(form.assigned_user_id) : null, due_date: form.due_date || null })
      setForm({ title: '', assigned_user_id: '', due_date: '' }); load()
    } catch { /* interceptor toasts */ } finally { setAdding(false) }
  }

  const cycleStatus = async (t) => {
    if (busyIds[t.id]) return
    const next = { pending: 'in_progress', in_progress: 'completed', completed: 'pending', cancelled: 'pending' }
    setBusy(t.id, true)
    try {
      await pmUpdateTask(projectId, t.id, { status: next[t.status] || 'pending' })
      await load()
    } catch { /* interceptor toasts */ } finally { setBusy(t.id, false) }
  }

  const removeTask = async (t) => {
    if (busyIds[t.id]) return
    if (!(await confirm({ title: 'Delete task?', message: `"${t.title}" will be permanently deleted.`, confirmLabel: 'Delete', danger: true }))) return
    setBusy(t.id, true)
    try {
      await pmDeleteTask(projectId, t.id)
      await load()
    } catch { /* interceptor toasts */ } finally { setBusy(t.id, false) }
  }

  if (loading) return <Spinner />
  if (loadError && tasks.length === 0) return <LoadError what="tasks" onRetry={() => { setLoad(true); load() }} />
  return (
    <div>
      {canCreate && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 8, marginBottom: 16, padding: '14px 16px', background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--border)' }}>
          <input className="form-input" aria-label="New task title" placeholder="Add a task…" value={form.title} onChange={e => setF('title', e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !adding) create() }} autoComplete="off" />
          <select className="form-input" aria-label="Assignee" value={form.assigned_user_id} onChange={e => setF('assigned_user_id', e.target.value)} style={{ maxWidth: 140 }}>
            <option value="">{team.length ? 'Assignee' : '— No team members —'}</option>
            {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input className="form-input" aria-label="Due date" type="date" value={form.due_date} onChange={e => setF('due_date', e.target.value)} style={{ maxWidth: 148 }} />
          <button className="btn btn-primary" onClick={create} disabled={adding || !form.title.trim()} aria-label="Add task">
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>add</span>
          </button>
        </div>
      )}

      {tasks.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, display: 'block', opacity: .3, marginBottom: 8 }}>task_alt</span>
          {canCreate ? 'No tasks yet — add one above' : 'No tasks yet'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {tasks.map(t => {
            const c = TASK_SC[t.status] || '#888'
            return (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', transition: 'border-color .12s' }}
                onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-strong)'}
                onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
              >
                <button onClick={() => canUpdate && cycleStatus(t)} disabled={!canUpdate || !!busyIds[t.id]} aria-label={`Status: ${t.status.replace('_', ' ')}${canUpdate ? ' — change status' : ''}`} style={{ background: 'none', border: 'none', cursor: canUpdate ? 'pointer' : 'default', padding: 0, flexShrink: 0, opacity: busyIds[t.id] ? .5 : 1 }}>
                  <span className="material-icons" aria-hidden="true" style={{ color: c, fontSize: 20 }}>{TASK_ICON[t.status] || 'radio_button_unchecked'}</span>
                </button>
                <div style={{ flex: 1, fontSize: 13, color: 'var(--text-primary)', textDecoration: t.status === 'completed' ? 'line-through' : 'none', opacity: t.status === 'completed' ? .55 : 1 }}>{t.title}</div>
                {t.due_date && <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 11 }}>calendar_today</span>{new Date(t.due_date).toLocaleDateString()}</span>}
                {t.assignee && <Avatar name={t.assignee.name} size={22} />}
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: c + '18', color: c, flexShrink: 0 }}>{t.status.replace('_', ' ')}</span>
                {canDelete && (
                  <button onClick={() => removeTask(t)} disabled={!!busyIds[t.id]} aria-label={`Delete task ${t.title}`} title="Delete task" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--text-muted)', flexShrink: 0 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete_outline</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Tickets tab ───────────────────────────────────────────────────────────────
function TicketsTab({ projectId, team = [] }) {
  const { can, isAdmin } = usePMPerm()
  const canCreate = isAdmin || can('tickets', 'create')
  const canUpdate = isAdmin || can('tickets', 'update')

  const [tickets, setTickets] = useState([])
  const [loading, setLoad]    = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm]       = useState({ issue_title: '', priority: 'medium', assigned_user_id: '' })
  const [adding, setAdding]   = useState(false)
  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const load = useCallback(async () => {
    try {
      const tk = await pmListTickets({ project_id: projectId })
      setTickets(tk.data || [])
      setLoadError(false)
    } catch { setLoadError(true) } finally { setLoad(false) }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const create = async () => {
    if (adding || !form.issue_title.trim()) return
    setAdding(true)
    try {
      await pmCreateTicket({ ...form, project_id: parseInt(projectId), assigned_user_id: form.assigned_user_id ? parseInt(form.assigned_user_id) : null })
      setForm({ issue_title: '', priority: 'medium', assigned_user_id: '' }); load()
    } catch { /* interceptor toasts */ } finally { setAdding(false) }
  }

  if (loading) return <Spinner />
  if (loadError && tickets.length === 0) return <LoadError what="tickets" onRetry={() => { setLoad(true); load() }} />
  return (
    <div>
      {canCreate && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: 8, marginBottom: 16, padding: '14px 16px', background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--border)' }}>
          <input className="form-input" aria-label="New ticket title" placeholder="New ticket…" value={form.issue_title} onChange={e => setF('issue_title', e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !adding) create() }} />
          <select className="form-input" aria-label="Priority" value={form.priority} onChange={e => setF('priority', e.target.value)} style={{ maxWidth: 120 }}>
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select>
          <select className="form-input" aria-label="Assignee" value={form.assigned_user_id} onChange={e => setF('assigned_user_id', e.target.value)} style={{ maxWidth: 140 }}>
            <option value="">{team.length ? 'Assignee' : '— No team members —'}</option>
            {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <button className="btn btn-primary" onClick={create} disabled={adding || !form.issue_title.trim()} aria-label="Add ticket">
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>add</span>
          </button>
        </div>
      )}
      {tickets.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, display: 'block', opacity: .3, marginBottom: 8 }}>confirmation_number</span>No tickets
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {tickets.map(t => {
            const sc = TICKET_SC[t.status] || '#888'
            return (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', opacity: (!canCreate && !canUpdate) ? 0.75 : 1 }}>
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: sc + '18', color: sc, flexShrink: 0 }}>{t.status.replace('_', ' ')}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', flexShrink: 0 }}>{t.ticket_id}</span>
                <div style={{ flex: 1, fontSize: 13, color: 'var(--text-primary)' }}>{t.issue_title}</div>
                {t.assignee && <Avatar name={t.assignee.name} size={22} />}
                <span style={{ fontSize: 10, fontWeight: 700, color: PRIO_COLOR[t.priority], background: PRIO_COLOR[t.priority] + '18', padding: '2px 8px', borderRadius: 20 }}>{t.priority}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── CSV parser (for project import) ──────────────────────────────────────────
function parseCSVLocal(text) {
  const rows = []; let row = [], field = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) { if (ch === '"') { if (text[i+1]==='"'){field+='"';i++}else inQ=false } else field+=ch }
    else if (ch==='"'){inQ=true} else if(ch===','){row.push(field);field=''} else if(ch==='\n'||ch==='\r'){row.push(field);field='';if(row.some(c=>c!==''))rows.push(row);row=[];if(ch==='\r'&&text[i+1]==='\n')i++} else field+=ch
  }
  if(field!==''||row.length){row.push(field);if(row.some(c=>c!==''))rows.push(row)}
  return rows
}

// ── Assets tab ────────────────────────────────────────────────────────────────
function AssetCard({ a, projectId, onRefresh, canDelete }) {
  const totalQty   = a.quantity ?? 1
  const [instCount, setInstCount] = useState(a.installed_quantity ?? 0)
  const [editQty, setEditQty]     = useState(false)
  const [qtyInput, setQtyInput]   = useState(totalQty)
  const [saving, setSaving]       = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [deleting, setDeleting]   = useState(false)
  const fullyInstalled = instCount >= totalQty && totalQty > 0
  const pct = totalQty > 0 ? Math.round((instCount / totalQty) * 100) : 0

  useEffect(() => { setInstCount(a.installed_quantity ?? 0); setQtyInput(a.quantity ?? 1) }, [a.installed_quantity, a.quantity])

  useEffect(() => {
    if (!confirmDel) return
    const onKey = e => { if (e.key === 'Escape' && !deleting) setConfirmDel(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirmDel, deleting])

  const saveInstalled = async (newVal) => {
    const qty = a.quantity ?? 1
    const clamped = Math.max(0, Math.min(newVal, qty))
    setInstCount(clamped); setSaving(true)
    try {
      await pmUpdateInstallation(projectId, a.id, { installed_quantity: clamped, installation_status: clamped===qty?'installed':(clamped>0?'in_progress':'pending') })
      onRefresh()
    } catch { setInstCount(a.installed_quantity ?? 0) } finally { setSaving(false) }
  }

  const saveTotalQty = async () => {
    if (saving) return
    const newTotal = Math.max(1, qtyInput); setSaving(true)
    try { await pmUpdateAssignment(projectId, a.id, { quantity: newTotal }); setEditQty(false); onRefresh() }
    catch { setQtyInput(a.quantity ?? 1) } finally { setSaving(false) }
  }

  const handleDelete = async () => {
    if (deleting) return
    setDeleting(true)
    try { await pmRemoveProjectAsset(projectId, a.id); setConfirmDel(false); onRefresh() }
    catch { /* interceptor toasts; keep the dialog open so the user can retry */ } finally { setDeleting(false) }
  }

  return (
    <>
      <div style={{ padding:'14px 16px', borderRadius:10, border:`1px solid ${fullyInstalled?'#10b98140':'var(--border)'}`, background:fullyInstalled?'rgba(16,185,129,0.05)':'var(--surface)', transition:'border-color .2s, background .2s' }}>
        <div style={{ display:'flex', alignItems:'flex-start', gap:12 }}>
          {/* Left: asset info */}
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:'flex', alignItems:'center', gap:7, flexWrap:'wrap' }}>
              <span style={{ fontWeight:700, fontSize:13, color:fullyInstalled?'#059669':'var(--text-primary)' }}>{a.asset_name||a.name}</span>
              {fullyInstalled&&<span style={{ fontSize:10,fontWeight:700,background:'var(--success-bg)',color:'var(--success)',padding:'2px 8px',borderRadius:10,display:'inline-flex',alignItems:'center',gap:3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:11 }}>check</span>Installed</span>}
            </div>
            <div style={{ fontSize:11,color:'var(--text-muted)',marginTop:2 }}>{[a.asset_brand,a.asset_type||a.type].filter(Boolean).join(' · ')}</div>
            {/* Total qty row */}
            <div style={{ marginTop:7,display:'flex',alignItems:'center',gap:6 }}>
              <span style={{ fontSize:11,color:'var(--text-muted)' }}>Total qty:</span>
              {editQty ? (
                <>
                  <input type="number" min={1} aria-label="Total quantity" value={qtyInput} onChange={e=>setQtyInput(Math.max(1,parseInt(e.target.value)||1))} onKeyDown={e=>{if(e.key==='Enter')saveTotalQty();if(e.key==='Escape'){setEditQty(false);setQtyInput(a.quantity??1)}}} autoFocus style={{ width:60,padding:'2px 6px',borderRadius:5,border:'1px solid var(--accent)',fontSize:12,textAlign:'center',outline:'none' }}/>
                  <button onClick={saveTotalQty} disabled={saving} style={{ fontSize:11,padding:'2px 9px',borderRadius:5,border:'none',background:'var(--accent)',color:'#fff',cursor:'pointer',fontWeight:600 }}>Save</button>
                  <button onClick={()=>{setEditQty(false);setQtyInput(a.quantity??1)}} aria-label="Cancel quantity edit" style={{ fontSize:11,padding:'2px 7px',borderRadius:5,border:'1px solid var(--border)',background:'none',cursor:'pointer',color:'var(--text-muted)',display:'inline-flex',alignItems:'center' }}><span className="material-icons" aria-hidden="true" style={{ fontSize:12 }}>close</span></button>
                </>
              ) : (
                <>
                  <span style={{ fontSize:12,fontWeight:700,color:'var(--text-secondary)' }}>{a.quantity??1}</span>
                  <button onClick={()=>setEditQty(true)} aria-label="Edit total quantity" style={{ display:'flex',alignItems:'center',gap:2,fontSize:10,padding:'1px 6px',borderRadius:4,border:'1px solid var(--border)',background:'none',cursor:'pointer',color:'var(--text-muted)' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:10 }}>edit</span>Edit
                  </button>
                </>
              )}
            </div>
            {fullyInstalled&&a.installed_at&&(
              <div style={{ fontSize:10,color:'#059669',marginTop:5,display:'flex',alignItems:'center',gap:3 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:11 }}>calendar_today</span>
                Installed {new Date(a.installed_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}
              </div>
            )}
          </div>

          {/* Right: counter + delete */}
          <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:5,flexShrink:0 }}>
            <div style={{ fontSize:9,fontWeight:600,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.06em' }}>Installed</div>
            <div style={{ display:'flex',alignItems:'center',gap:7 }}>
              <button onClick={()=>saveInstalled(instCount-1)} aria-label="Decrease installed count" disabled={saving||instCount<=0} style={{ width:26,height:26,borderRadius:7,border:'1px solid var(--border)',background:'var(--bg)',cursor:instCount<=0?'default':'pointer',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',opacity:instCount<=0?.3:1,transition:'opacity .1s' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>remove</span>
              </button>
              <div style={{ textAlign:'center',minWidth:44 }}>
                <div style={{ fontSize:18,fontWeight:800,lineHeight:1,color:fullyInstalled?'#059669':'var(--text-primary)' }}>{instCount}</div>
                <div style={{ fontSize:11,color:'var(--text-muted)',fontWeight:500 }}>/ {totalQty}</div>
              </div>
              <button onClick={()=>saveInstalled(instCount+1)} aria-label="Increase installed count" disabled={saving||instCount>=totalQty} style={{ width:26,height:26,borderRadius:7,border:'1px solid var(--border)',background:'var(--bg)',cursor:instCount>=totalQty?'default':'pointer',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',opacity:instCount>=totalQty?.3:1,transition:'opacity .1s' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>add</span>
              </button>
            </div>
            <div style={{ width:72,height:4,background:'var(--border-strong)',borderRadius:4,overflow:'hidden' }}>
              <div style={{ height:4,width:`${pct}%`,background:fullyInstalled?'#10b981':'var(--accent)',borderRadius:4,transition:'width .3s ease' }}/>
            </div>
            <div style={{ fontSize:10,color:fullyInstalled?'#059669':'var(--text-muted)',fontWeight:600 }}>{pct}%</div>
            {canDelete&&(
              <button onClick={()=>setConfirmDel(true)} title="Remove from project" aria-label={`Remove ${a.asset_name||a.name} from project`} style={{ marginTop:2,background:'none',border:'none',cursor:'pointer',padding:'3px 5px',borderRadius:5,color:'var(--text-muted)',display:'flex',alignItems:'center',transition:'color .12s' }}
                onMouseEnter={e=>e.currentTarget.style.color='#dc2626'} onMouseLeave={e=>e.currentTarget.style.color='var(--text-muted)'}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>delete_outline</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {confirmDel&&(
        <div onClick={()=>{ if (!deleting) setConfirmDel(false) }} style={{ position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',backdropFilter:'blur(4px)',zIndex:2000,display:'flex',alignItems:'center',justifyContent:'center',padding:20 }}>
          <div onClick={e=>e.stopPropagation()} role="dialog" data-pm-nested aria-modal="true" aria-labelledby={`pm-rm-asset-${a.id}`} style={{ background:'var(--surface)',borderRadius:16,border:'1px solid var(--border-strong)',boxShadow:'var(--shadow-lg)',maxWidth:380,width:'100%',padding:'24px 26px 20px' }}>
            <div style={{ display:'flex',alignItems:'center',gap:12,marginBottom:14 }}>
              <div style={{ width:40,height:40,borderRadius:12,background:'rgba(239,68,68,0.1)',display:'flex',alignItems:'center',justifyContent:'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:20,color:'#dc2626' }}>delete_outline</span>
              </div>
              <div>
                <div id={`pm-rm-asset-${a.id}`} style={{ fontWeight:700,fontSize:15,color:'var(--text-primary)' }}>Remove Asset</div>
                <div style={{ fontSize:12,color:'var(--text-muted)',marginTop:2 }}>This removes it from the project only</div>
              </div>
            </div>
            <p style={{ fontSize:13,color:'var(--text-secondary)',margin:'0 0 20px',lineHeight:1.6 }}>
              Remove <strong>"{a.asset_name||a.name}"</strong> from this project? The asset stays in the global catalog.
            </p>
            <div style={{ display:'flex',gap:8,justifyContent:'flex-end' }}>
              <button onClick={()=>setConfirmDel(false)} disabled={deleting} className="btn btn-ghost" style={{ fontSize:13 }}>Cancel</button>
              <button onClick={handleDelete} disabled={deleting} autoFocus className="btn btn-danger" style={{ fontSize:13 }}>
                {deleting?'Removing…':'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function AssetsTab({ projectId }) {
  const { can, isAdmin } = usePMPerm()
  const canDelete = isAdmin || can('assets', 'delete')
  const canCreate = isAdmin || can('assets', 'create')

  const [projAssets, setProjAssets] = useState([])
  const [allAssets, setAllAssets]   = useState([])
  const [loading, setLoad]          = useState(true)
  const [loadError, setLoadError]   = useState(false)
  const [importError, setImportError] = useState('')
  const toast = useToast()
  const [addMode, setAddMode]       = useState(null) // null | 'existing' | 'new' | 'import'

  // Existing asset flow
  const [selected, setSelected]     = useState('')
  const [qty, setQty]               = useState(1)
  const [assigning, setAssigning]   = useState(false)

  // New asset form
  const [newForm, setNewForm]       = useState({ name:'', brand:'', model_number:'', category:'', quantity:1, image_url:'' })
  const [creating, setCreating]     = useState(false)
  const [newError, setNewError]     = useState('')
  const photoRef                    = useRef(null)
  const [photoUploading, setPhotoUploading] = useState(false)

  // Import
  const importFileRef               = useRef(null)
  const [importMatrix, setImportMatrix] = useState(null)
  const [importFileName, setImportFileName] = useState('')
  const [importing, setImporting]   = useState(false)
  const [importResult, setImportResult] = useState(null)

  const load = useCallback(async () => {
    try {
      const [pa, a] = await Promise.all([pmListProjectAssets(projectId), pmListAssets({})])
      setProjAssets(pa.data || [])
      setAllAssets(a.data || [])
      setLoadError(false)
    } catch { setLoadError(true) } finally { setLoad(false) }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const assignedIds = useMemo(() => new Set(projAssets.map(a => a.asset_id || a.id)), [projAssets])
  const available   = useMemo(() => allAssets.filter(a => !assignedIds.has(a.id)), [allAssets, assignedIds])

  // ── Assign existing ──
  const assign = async () => {
    if (assigning || !selected) return
    setAssigning(true)
    try { await pmAssignAsset(projectId, { asset_id: parseInt(selected), quantity: Math.max(1, qty) }); setSelected(''); setQty(1); setAddMode(null); load() }
    catch { /* interceptor toasts */ }
    finally { setAssigning(false) }
  }

  // ── Create new + assign ──
  const handlePhotoUpload = async (file) => {
    setPhotoUploading(true)
    try {
      const fd = new FormData(); fd.append('file', file)
      const res = await client.post('/pm/assets/upload-image', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      if (res.data?.url) setNewForm(f => ({...f, image_url: res.data.url}))
      else toast.error('Photo upload failed. Please try again.')
    } catch { /* interceptor toasts */ } finally { setPhotoUploading(false) }
  }

  const handleCreateNew = async () => {
    if (creating) return
    if (!newForm.name.trim()) { setNewError('Product name is required'); return }
    setCreating(true); setNewError('')
    try {
      await pmCreateAndAssign(projectId, { ...newForm, quantity: Math.max(1, newForm.quantity) }, { silent: true })
      setNewForm({ name:'', brand:'', model_number:'', category:'', quantity:1, image_url:'' })
      setAddMode(null); load()
    } catch(e) { setNewError(friendlyError(e, 'Failed to add asset')) }
    finally { setCreating(false) }
  }

  // ── Import ──
  const handleImportFile = (e) => {
    const file = e.target.files?.[0]; if (!file) return; e.target.value=''
    if (!/\.csv$/i.test(file.name)) { toast.error('Please choose a .csv file (save Excel sheets as CSV first).'); return }
    const reader = new FileReader()
    reader.onload = ev => {
      const matrix = parseCSVLocal(ev.target.result)
      if (matrix.length < 2) { toast.error('File has no data rows.'); return }
      setImportError(''); setImportMatrix(matrix); setImportFileName(file.name); setAddMode('import')
    }
    reader.onerror = () => toast.error('Could not read the file.')
    reader.readAsText(file)
  }

  const handleImport = async () => {
    if (!importMatrix) return
    const headers = importMatrix[0] || []
    const nameIdx = headers.findIndex(h => /name/i.test(h))
    const brandIdx = headers.findIndex(h => /brand|make/i.test(h))
    const modelIdx = headers.findIndex(h => /model/i.test(h))
    const qtyIdx  = headers.findIndex(h => /qty|quantity/i.test(h))
    const rows = importMatrix.slice(1)
      .map(r => ({ name: String(r[nameIdx >= 0 ? nameIdx : 0] || '').trim(), brand: brandIdx>=0?String(r[brandIdx]||'').trim():'', model_number: modelIdx>=0?String(r[modelIdx]||'').trim():'', quantity: qtyIdx>=0?Math.max(1,parseInt(r[qtyIdx])||1):1 }))
      .filter(r => r.name)
    if (!rows.length) { setImportError('No valid rows found.'); return }
    if (importing) return
    setImporting(true); setImportError('')
    try {
      const res = await pmImportProjectAssets(projectId, { rows }, { silent: true })
      setImportResult(res.data?.imported || rows.length)
      setImportMatrix(null); setAddMode(null); load()
    } catch(e) { setImportError(friendlyError(e, 'Import failed')) }
    finally { setImporting(false) }
  }

  if (loading) return <Spinner />
  if (loadError && projAssets.length === 0) return <LoadError what="assets" onRetry={() => { setLoad(true); load() }} />

  return (
    <div>
      {/* ── Toolbar ── */}
      {canCreate && addMode === null && (
        <div style={{ display:'flex',gap:8,marginBottom:16,flexWrap:'wrap' }}>
          <button onClick={()=>setAddMode('existing')} style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 14px',borderRadius:8,border:'1px solid var(--border-strong)',background:'var(--surface)',fontSize:13,fontWeight:600,color:'var(--text-secondary)',cursor:'pointer',transition:'border-color .12s,color .12s' }}
            onMouseEnter={e=>{e.currentTarget.style.borderColor='var(--accent)';e.currentTarget.style.color='var(--accent)'}} onMouseLeave={e=>{e.currentTarget.style.borderColor='var(--border-strong)';e.currentTarget.style.color='var(--text-secondary)'}}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>link</span>Add from Catalog
          </button>
          <button onClick={()=>setAddMode('new')} className="btn btn-primary" style={{ fontSize:13 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>add</span>Create New Asset
          </button>
          <input ref={importFileRef} type="file" accept=".csv,text/csv" style={{ display:'none' }} onChange={handleImportFile}/>
          <button onClick={()=>importFileRef.current?.click()} style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 14px',borderRadius:8,border:'1px solid var(--border-strong)',background:'var(--surface)',fontSize:13,fontWeight:600,color:'var(--text-secondary)',cursor:'pointer',transition:'border-color .12s,color .12s' }}
            onMouseEnter={e=>{e.currentTarget.style.borderColor='var(--accent)';e.currentTarget.style.color='var(--accent)'}} onMouseLeave={e=>{e.currentTarget.style.borderColor='var(--border-strong)';e.currentTarget.style.color='var(--text-secondary)'}}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>upload_file</span>Import CSV
          </button>
        </div>
      )}

      {/* Import result banner */}
      {importResult && (
        <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',padding:'10px 14px',background:'rgba(16,185,129,0.08)',border:'1px solid rgba(16,185,129,0.3)',borderRadius:10,marginBottom:14,fontSize:13,color:'#10b981',fontWeight:600 }}>
          <span><span className="material-icons" aria-hidden="true" style={{ fontSize:14,verticalAlign:'middle',marginRight:5 }}>check_circle</span>{importResult} asset{importResult!==1?'s':''} imported and added to catalog!</span>
          <button onClick={()=>setImportResult(null)} aria-label="Dismiss" style={{ background:'none',border:'none',cursor:'pointer',color:'#10b981',display:'inline-flex' }}><span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>close</span></button>
        </div>
      )}

      {/* ── Add from existing catalog ── */}
      {addMode==='existing' && (
        <div style={{ marginBottom:16,padding:'14px 16px',borderRadius:10,border:'2px solid var(--accent)',background:'var(--accent-light)' }}>
          <div style={{ fontWeight:700,fontSize:13,color:'var(--text-primary)',marginBottom:10 }}>Select from Catalog</div>
          <select className="form-input" aria-label="Catalog asset" style={{ marginBottom:10 }} value={selected} onChange={e=>{setSelected(e.target.value);setQty(1)}}>
            <option value="">{available.length===0?'— All catalog assets already added —':'— Choose an asset —'}</option>
            {available.map(a=><option key={a.id} value={a.id}>{a.name}{a.brand?` — ${a.brand}`:''}</option>)}
          </select>
          {selected && (
            <div style={{ marginBottom:10 }}>
              <label htmlFor="pm-assign-qty" style={{ display:'block',fontSize:11,fontWeight:700,color:'var(--text-secondary)',marginBottom:4 }}>Qty *</label>
              <input id="pm-assign-qty" type="number" min={1} className="form-input" value={qty} onChange={e=>setQty(Math.max(1,parseInt(e.target.value)||1))} onKeyDown={e=>{ if (e.key==='Enter' && !assigning) assign() }} style={{ width:100 }} autoFocus/>
            </div>
          )}
          <div style={{ display:'flex',gap:8 }}>
            <button className="btn btn-primary" onClick={assign} disabled={assigning||!selected}>{assigning?'Adding…':'Add Asset'}</button>
            <button onClick={()=>{setAddMode(null);setSelected('');setQty(1)}} style={{ padding:'8px 14px',borderRadius:8,border:'1px solid var(--border)',background:'none',cursor:'pointer',fontSize:13,color:'var(--text-secondary)' }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Create new asset form ── */}
      {addMode==='new' && (
        <div style={{ marginBottom:16,padding:'16px 18px',borderRadius:12,border:'2px solid var(--accent)',background:'var(--accent-light)' }}>
          <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:14 }}>
            <div style={{ fontWeight:700,fontSize:14,color:'var(--text-primary)' }}>Create New Asset</div>
            <span style={{ fontSize:11,color:'var(--text-muted)' }}>Also added to global catalog</span>
          </div>

          {newError && <div role="alert" style={{ padding:'7px 12px',background:'var(--danger-bg)',color:'var(--danger)',border:'1px solid var(--danger)',borderRadius:8,fontSize:12,marginBottom:12 }}>{newError}</div>}

          {/* Photo upload */}
          <div style={{ display:'flex',alignItems:'center',gap:14,marginBottom:14 }}>
            <div role="button" tabIndex={0} aria-label={newForm.image_url ? 'Change photo' : 'Add photo'} onClick={()=>photoRef.current?.click()} onKeyDown={e=>{ if (e.key==='Enter'||e.key===' ') { e.preventDefault(); photoRef.current?.click() } }} style={{ width:64,height:64,borderRadius:12,border:'2px dashed var(--border-strong)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',cursor:'pointer',background:'var(--surface)',flexShrink:0,overflow:'hidden',transition:'border-color .12s' }}
              onMouseEnter={e=>e.currentTarget.style.borderColor='var(--accent)'} onMouseLeave={e=>e.currentTarget.style.borderColor='var(--border-strong)'}>
              {newForm.image_url ? <img src={newForm.image_url} alt="" style={{ width:'100%',height:'100%',objectFit:'cover' }}/> : photoUploading ? <span className="material-icons" aria-hidden="true" style={{ fontSize:20,color:'var(--text-muted)',animation:'spin 1s linear infinite' }}>autorenew</span> : <>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:20,color:'var(--text-muted)' }}>photo_camera</span>
                <span style={{ fontSize:9,color:'var(--text-muted)',marginTop:2 }}>Add Photo</span>
              </>}
            </div>
            <input ref={photoRef} type="file" accept="image/*" style={{ display:'none' }} onChange={e=>{const f=e.target.files?.[0];if(f)handlePhotoUpload(f);e.target.value=''}}/>
            <div style={{ flex:1,display:'grid',gridTemplateColumns:'1fr 1fr',gap:'8px 12px' }}>
              <div style={{ gridColumn:'span 2' }}>
                <label htmlFor="pm-na-name" style={{ display:'block',fontSize:11,fontWeight:600,color:'var(--text-secondary)',marginBottom:4 }}>Product Name *</label>
                <input id="pm-na-name" className="form-input" value={newForm.name} onChange={e=>setNewForm(f=>({...f,name:e.target.value}))} placeholder="e.g. P3245-V" autoFocus/>
              </div>
              <div>
                <label htmlFor="pm-na-brand" style={{ display:'block',fontSize:11,fontWeight:600,color:'var(--text-secondary)',marginBottom:4 }}>Brand</label>
                <input id="pm-na-brand" className="form-input" value={newForm.brand} onChange={e=>setNewForm(f=>({...f,brand:e.target.value}))} placeholder="e.g. Axis"/>
              </div>
              <div>
                <label htmlFor="pm-na-model" style={{ display:'block',fontSize:11,fontWeight:600,color:'var(--text-secondary)',marginBottom:4 }}>Model No.</label>
                <input id="pm-na-model" className="form-input" value={newForm.model_number} onChange={e=>setNewForm(f=>({...f,model_number:e.target.value}))} placeholder="e.g. DS151i"/>
              </div>
            </div>
          </div>

          <div style={{ display:'grid',gridTemplateColumns:'1fr 100px',gap:'8px 12px',marginBottom:14 }}>
            <div>
              <label htmlFor="pm-na-cat" style={{ display:'block',fontSize:11,fontWeight:600,color:'var(--text-secondary)',marginBottom:4 }}>Category</label>
              <input id="pm-na-cat" className="form-input" value={newForm.category} onChange={e=>setNewForm(f=>({...f,category:e.target.value}))} placeholder="e.g. Camera, Hub"/>
            </div>
            <div>
              <label htmlFor="pm-na-qty" style={{ display:'block',fontSize:11,fontWeight:600,color:'var(--text-secondary)',marginBottom:4 }}>Qty *</label>
              <input id="pm-na-qty" type="number" min={1} className="form-input" value={newForm.quantity} onChange={e=>setNewForm(f=>({...f,quantity:Math.max(1,parseInt(e.target.value)||1)}))} onKeyDown={e=>{ if (e.key==='Enter' && !creating) handleCreateNew() }}/>
            </div>
          </div>

          <div style={{ display:'flex',gap:8 }}>
            <button className="btn btn-primary" onClick={handleCreateNew} disabled={creating}>{creating?'Adding…':'Add Asset'}</button>
            <button onClick={()=>{setAddMode(null);setNewForm({name:'',brand:'',model_number:'',category:'',quantity:1,image_url:''});setNewError('')}} style={{ padding:'8px 14px',borderRadius:8,border:'1px solid var(--border)',background:'none',cursor:'pointer',fontSize:13,color:'var(--text-secondary)' }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Import preview ── */}
      {addMode==='import' && importMatrix && (
        <div style={{ marginBottom:16,padding:'16px 18px',borderRadius:12,border:'2px solid var(--accent)',background:'var(--accent-light)' }}>
          <div style={{ fontWeight:700,fontSize:14,color:'var(--text-primary)',marginBottom:4 }}>Import from "{importFileName}"</div>
          <div style={{ fontSize:12,color:'var(--text-muted)',marginBottom:14 }}>{importMatrix.length-1} rows detected • auto-mapped by header names (Name, Brand, Model, Qty)</div>
          <div style={{ maxHeight:180,overflowY:'auto',borderRadius:8,border:'1px solid var(--border)',marginBottom:14,background:'var(--surface)' }}>
            <table style={{ width:'100%',borderCollapse:'collapse',fontSize:12 }}>
              <thead><tr style={{ background:'var(--surface-2)' }}>
                {importMatrix[0].map((h,i)=><th key={i} style={{ padding:'6px 10px',textAlign:'left',fontWeight:700,fontSize:10,color:'var(--text-muted)',textTransform:'uppercase',borderBottom:'1px solid var(--border)' }}>{h||`Col ${i+1}`}</th>)}
              </tr></thead>
              <tbody>{importMatrix.slice(1,8).map((r,i)=><tr key={i} style={{ borderBottom:'1px solid var(--border)' }}>{r.map((c,j)=><td key={j} style={{ padding:'6px 10px',color:'var(--text-secondary)' }}>{c||'—'}</td>)}</tr>)}</tbody>
            </table>
            {importMatrix.length>9&&<div style={{ padding:'6px 10px',fontSize:11,color:'var(--text-muted)',textAlign:'center' }}>+{importMatrix.length-9} more rows</div>}
          </div>
          {importError && <div role="alert" style={{ padding:'7px 12px',background:'var(--danger-bg)',color:'var(--danger)',borderRadius:8,fontSize:12,marginBottom:12 }}>{importError}</div>}
          <div style={{ display:'flex',gap:8 }}>
            <button className="btn btn-primary" onClick={handleImport} disabled={importing}>{importing?'Importing…':'Import & Add to Project'}</button>
            <button onClick={()=>{setImportMatrix(null);setAddMode(null);setImportError('')}} disabled={importing} style={{ padding:'8px 14px',borderRadius:8,border:'1px solid var(--border)',background:'none',cursor:'pointer',fontSize:13,color:'var(--text-secondary)' }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Asset list ── */}
      {projAssets.length === 0 && addMode === null ? (
        <div style={{ textAlign:'center',padding:'36px',color:'var(--text-muted)',fontSize:13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:32,display:'block',opacity:.3,marginBottom:8 }}>inventory_2</span>
          No assets added to this project yet
        </div>
      ) : (
        <div style={{ display:'flex',flexDirection:'column',gap:8 }}>
          {projAssets.map((a,i)=>(
            <AssetCard key={a.id||i} a={a} projectId={projectId} onRefresh={load} canDelete={canDelete}/>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Team tab ──────────────────────────────────────────────────────────────────
function TeamTab({ project, onTeamChange }) {
  const { can, isAdmin } = usePMPerm()
  const canManage = isAdmin || can('projects', 'update')
  const confirm = useConfirm()
  const [allMembers, setAll] = useState([])
  const [selected, setSelected] = useState('')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(null)
  const proj = project
  // Team lives in the parent so assignee dropdowns in other tabs stay in sync
  const setProj = (fn) => onTeamChange?.(fn)

  useEffect(() => {
    pmAssignableMembers().then(r => setAll(r.data || [])).catch(() => {})
  }, [])

  const team = proj?.team || []
  const teamIds = new Set(team.map(m => m.id))
  const available = allMembers.filter(m => !teamIds.has(m.id))

  const add = async () => {
    if (saving || !selected) return
    setSaving(true)
    try {
      const m = allMembers.find(m => String(m.id) === String(selected))
      await pmAssignTeam(proj.id, { user_ids: [parseInt(selected)] })
      setProj(p => ({ ...p, team: [...(p.team || []), m] }))
      setSelected('')
    } catch { /* interceptor toasts */ } finally { setSaving(false) }
  }

  const remove = async (m) => {
    if (removing) return
    if (!(await confirm({ title: 'Remove team member?', message: `Remove ${m.name} from this project?`, confirmLabel: 'Remove', danger: true }))) return
    setRemoving(m.id)
    try {
      await pmRemoveMember(proj.id, m.id)
      setProj(p => ({ ...p, team: (p.team || []).filter(x => x.id !== m.id) }))
    } catch { /* interceptor toasts */ } finally { setRemoving(null) }
  }

  return (
    <div>
      {canManage && available.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, padding: '14px 16px', background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--border)' }}>
          <select className="form-input" aria-label="Add team member" style={{ flex: 1 }} value={selected} onChange={e => setSelected(e.target.value)}>
            <option value="">— Add team member —</option>
            {available.map(m => <option key={m.id} value={m.id}>{m.name} ({m.role || m.designation || ''})</option>)}
          </select>
          <button className="btn btn-primary" onClick={add} disabled={saving || !selected}>Add</button>
        </div>
      )}
      {team.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, display: 'block', opacity: .3, marginBottom: 8 }}>group</span>No team members yet
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {team.map((m, i) => (
            <div key={m.id || i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)' }}>
              <Avatar name={m.name} size={36} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{m.name}</div>
                {(m.role || m.designation) && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{m.role || m.designation}</div>}
              </div>
              {m.email && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.email}</div>}
              {canManage && proj.manager?.id !== m.id && (
                <button onClick={() => remove(m)} disabled={removing === m.id} aria-label={`Remove ${m.name} from project`} title="Remove from project" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, opacity: removing === m.id ? .5 : 1 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>person_remove</span>
                </button>
              )}
              {proj.manager?.id === m.id && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'var(--accent-light)', color: 'var(--accent)' }}>PM</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Documents tab ─────────────────────────────────────────────────────────────
function DocumentsTab({ projectId }) {
  const { can, isAdmin } = usePMPerm()
  const canManage = isAdmin || can('projects', 'update')
  const confirm = useConfirm()
  const [docs, setDocs]           = useState([])
  const [loading, setLoad]        = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting]   = useState(null)
  const fileRef = useRef()

  const load = useCallback(async () => {
    try { setDocs((await pmListDocs(projectId, {})).data || []); setLoadError(false) } catch { setLoadError(true) } finally { setLoad(false) }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const upload = async (e) => {
    const file = e.target.files?.[0]
    if (!file || uploading) return
    setUploading(true)
    const fd = new FormData(); fd.append('file', file)
    try { await pmUploadDoc(projectId, fd, { name: file.name }); load() } catch { /* interceptor toasts */ } finally { setUploading(false); e.target.value = '' }
  }

  const removeDoc = async (d) => {
    if (deleting) return
    if (!(await confirm({ title: 'Delete document?', message: `"${d.name || d.file_name}" will be permanently deleted.`, confirmLabel: 'Delete', danger: true }))) return
    setDeleting(d.id)
    try { await pmDeleteDoc(projectId, d.id); await load() } catch { /* interceptor toasts */ } finally { setDeleting(null) }
  }

  const extIcon = (name) => {
    const ext = (name || '').split('.').pop().toLowerCase()
    if (['pdf'].includes(ext)) return { icon: 'picture_as_pdf', color: '#ef4444' }
    if (['xls', 'xlsx', 'csv'].includes(ext)) return { icon: 'table_chart', color: '#10b981' }
    if (['doc', 'docx'].includes(ext)) return { icon: 'article', color: '#3b82f6' }
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return { icon: 'image', color: '#8b5cf6' }
    return { icon: 'insert_drive_file', color: 'var(--text-muted)' }
  }

  if (loading) return <Spinner />
  if (loadError && docs.length === 0) return <LoadError what="documents" onRetry={() => { setLoad(true); load() }} />
  return (
    <div>
      {canManage && (
        <>
          <input type="file" ref={fileRef} style={{ display: 'none' }} onChange={upload} />
          <div style={{ marginBottom: 16 }}>
            <button className="btn btn-primary" onClick={() => fileRef.current.click()} disabled={uploading}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>upload_file</span>
              {uploading ? 'Uploading…' : 'Upload File'}
            </button>
          </div>
        </>
      )}
      {docs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, display: 'block', opacity: .3, marginBottom: 8 }}>folder_open</span>
          No documents uploaded yet
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {docs.map(d => {
            const { icon, color } = extIcon(d.name || d.file_name)
            return (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)' }}>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <span className="material-icons" aria-hidden="true" style={{ color, fontSize: 18 }}>{icon}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name || d.file_name}</div>
                  {d.file_size && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{Math.round(d.file_size / 1024)}KB</div>}
                </div>
                {d.file_url && <a href={d.file_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>download</span>Download</a>}
                {canManage && (
                  <button onClick={() => removeDoc(d)} disabled={deleting === d.id} aria-label={`Delete ${d.name || d.file_name}`} title="Delete document" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, opacity: deleting === d.id ? .5 : 1 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete_outline</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Chat tab ──────────────────────────────────────────────────────────────────
function ChatTab({ projectId }) {
  const [msgs, setMsgs]     = useState([])
  const [loading, setLoad]  = useState(true)
  const [text, setText]     = useState('')
  const [sending, setSend]  = useState(false)
  const [loadError, setLoadError] = useState(false)
  const bottomRef = useRef()

  const load = useCallback(async () => {
    try { setMsgs((await pmGetChat(projectId)).data || []); setLoadError(false) } catch { setLoadError(true) } finally { setLoad(false) }
  }, [projectId])

  useEffect(() => { load() }, [load])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs])

  const send = async () => {
    if (sending || !text.trim()) return
    setSend(true)
    try { await pmSendChat(projectId, text); setText(''); load() } catch { /* interceptor toasts */ } finally { setSend(false) }
  }

  if (loading) return <Spinner />
  if (loadError && msgs.length === 0) return <LoadError what="messages" onRetry={() => { setLoad(true); load() }} />
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 420 }}>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 4 }}>
        {msgs.length === 0 && (
          <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: 13 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, display: 'block', opacity: .3, marginBottom: 8 }}>chat</span>No messages yet
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ padding: '10px 14px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 5, alignItems: 'center' }}>
              <Avatar name={m.sender?.name || m.user?.name || 'U'} size={22} />
              <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-primary)' }}>{m.sender?.name || m.user?.name || 'User'}</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>{m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-primary)', paddingLeft: 30 }}>{m.body || m.message}</div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div style={{ display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)', marginTop: 8 }}>
        <input className="form-input" aria-label="Message" style={{ flex: 1 }} placeholder="Type a message…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !sending) send() }} />
        <button className="btn btn-primary" onClick={send} disabled={sending || !text.trim()} aria-label="Send message">
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>send</span>
        </button>
      </div>
    </div>
  )
}

// ── Activity tab ──────────────────────────────────────────────────────────────
const ACTION_ICON = {
  created:        { icon: 'add_circle_outline',    color: '#10b981' },
  updated:        { icon: 'edit_note',              color: '#3b82f6' },
  deleted:        { icon: 'remove_circle_outline',  color: '#ef4444' },
  status_changed: { icon: 'swap_horiz',             color: '#f59e0b' },
  assigned:       { icon: 'person_add',             color: '#8b5cf6' },
  completed:      { icon: 'check_circle',           color: '#10b981' },
  commented:      { icon: 'chat_bubble_outline',    color: '#5b58e8' },
}

function timeAgo(iso) {
  if (!iso) return ''
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return new Date(iso).toLocaleDateString()
}

function ActivityTab({ projectId }) {
  const [logs, setLogs]    = useState([])
  const [loading, setLoad] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const load = useCallback(() => {
    setLoad(true)
    setLoadError(false)
    pmGetActivity(projectId).then(r => setLogs(r.data || [])).catch(() => setLoadError(true)).finally(() => setLoad(false))
  }, [projectId])

  useEffect(() => { load() }, [load])

  if (loading) return <Spinner />
  if (loadError) return <LoadError what="activity" onRetry={load} />
  if (logs.length === 0) return (
    <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--text-muted)', fontSize: 13 }}>
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, display: 'block', opacity: 0.3, marginBottom: 8 }}>history</span>
      No activity recorded yet
    </div>
  )

  return (
    <div style={{ maxHeight: 480, overflowY: 'auto', padding: '4px 0' }}>
      {logs.map((l, i) => {
        const actorName = l.actor_name || (l.actor_type === 'system' ? 'System' : 'Unknown')
        const cfg = ACTION_ICON[l.action] || { icon: 'radio_button_unchecked', color: 'var(--text-muted)' }
        const isLast = i === logs.length - 1
        return (
          <div key={l.id || i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 4px', position: 'relative' }}>
            {!isLast && <div style={{ position: 'absolute', left: 17, top: 38, width: 2, bottom: -10, background: 'var(--border)', zIndex: 0 }} />}
            <div style={{ width: 30, height: 30, borderRadius: '50%', background: cfg.color + '18', border: `1.5px solid ${cfg.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative', zIndex: 1 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 13, color: cfg.color }}>{cfg.icon}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                {actorName !== 'System' && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{actorName}</span>}
                {l.entity_type && <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: 'var(--accent-light)', color: 'var(--accent)', textTransform: 'capitalize' }}>{l.entity_type}</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.4 }}>{l.description || l.action}</div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }} title={l.created_at ? new Date(l.created_at).toLocaleString() : ''}>{timeAgo(l.created_at)}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function PMProjectDetail({ project, onClose, onBack, onUpdateStatus }) {
  const [proj, setProj]             = useState(project)
  const [loading, setLoading]       = useState(false)
  const [activeTab, setTab]         = useState('tasks')
  const [statusOpen, setStatusOpen] = useState(false)
  const [visible, setVisible]       = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const statusBtnRef = useRef(null)

  const handleClose = () => {
    setVisible(false)
    setTimeout(() => { onClose ? onClose() : onBack?.() }, 260)
  }

  useEffect(() => { requestAnimationFrame(() => setVisible(true)) }, [])

  // Escape closes the status menu first, then the panel (unless another dialog is on top)
  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (statusOpen) { setStatusOpen(false); statusBtnRef.current?.focus(); return }
      if (document.querySelector('[role="dialog"][data-pm-nested], .modal-overlay')) return
      handleClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [statusOpen])

  useEffect(() => {
    setLoading(true)
    pmGetProject(project.id)
      .then(r => setProj(r.data))
      .catch(() => setProj(project))
      .finally(() => setLoading(false))
  }, [project.id])

  const cfg  = STATUS_OPTIONS.find(s => s.key === proj?.status) || STATUS_OPTIONS[0]
  const pct  = proj?.task_total > 0 ? Math.round((proj.task_done / proj.task_total) * 100) : 0

  const changeStatus = async (key) => {
    setStatusOpen(false)
    if (statusSaving || key === proj.status) return
    setStatusSaving(true)
    try {
      await pmUpdateStatus(proj.id, key)
      setProj(p => ({ ...p, status: key }))
      onUpdateStatus?.(key)
    } catch { /* interceptor toasts the failure; status stays unchanged */ } finally { setStatusSaving(false) }
  }

  if (!proj) return null

  const statCards = [
    { label: 'Total Tasks',  value: proj.task_total || 0, icon: 'task_alt',         color: '#3b82f6'  },
    { label: 'Completed',    value: proj.task_done || 0,  icon: 'check_circle',     color: '#10b981'  },
    { label: 'Open Tickets', value: proj.ticket_open || 0, icon: 'confirmation_number', color: '#f59e0b' },
    { label: 'Progress',     value: `${pct}%`,             icon: 'donut_large',     color: cfg.color  },
  ]

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={handleClose}
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, zIndex: 200,
          background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)',
          opacity: visible ? 1 : 0, transition: 'opacity 0.26s ease',
        }}
      />

      {/* Panel */}
      <div role="dialog" aria-modal="true" aria-labelledby="pm-project-detail-title" style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, zIndex: 201,
        width: 600, maxWidth: '100vw',
        background: 'var(--bg)',
        borderLeft: '1px solid var(--border-strong)',
        boxShadow: '-12px 0 48px rgba(0,0,0,0.18)',
        display: 'flex', flexDirection: 'column',
        transform: visible ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 0.28s cubic-bezier(0.4,0,0.2,1)',
      }}>

        {/* ── Panel header ── */}
        <div style={{
          padding: '18px 20px 14px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface)',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Project Details</div>
              <h2 id="pm-project-detail-title" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>{proj.name}</h2>
            </div>
            <button
              onClick={handleClose}
              aria-label="Close project details"
              style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', cursor: 'pointer', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexShrink: 0 }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>close</span>
            </button>
          </div>

          {/* Status + priority row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {/* Status dropdown */}
            <div style={{ position: 'relative' }}>
              <button ref={statusBtnRef} onClick={() => setStatusOpen(o => !o)} disabled={statusSaving} aria-haspopup="listbox" aria-expanded={statusOpen} aria-label={`Project status: ${cfg.label}. Change status`} style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 20,
                border: `1.5px solid ${cfg.color}`, background: cfg.color + '15', color: cfg.color,
                cursor: 'pointer', fontWeight: 700, fontSize: 12,
              }}>
                <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: cfg.color, display: 'inline-block' }} />
                {statusSaving ? 'Saving…' : cfg.label}
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{statusOpen ? 'expand_less' : 'expand_more'}</span>
              </button>
              {statusOpen && (
                <>
                  <div onClick={() => setStatusOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 299 }} />
                  <div role="listbox" aria-label="Project status" style={{ position: 'absolute', left: 0, top: 'calc(100% + 6px)', background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 10, zIndex: 300, minWidth: 150, overflow: 'hidden', boxShadow: 'var(--shadow-lg)' }}>
                    {STATUS_OPTIONS.map(s => (
                      <button key={s.key} role="option" aria-selected={s.key === proj.status} autoFocus={s.key === proj.status} onClick={() => changeStatus(s.key)} style={{
                        display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 12px',
                        background: s.key === proj.status ? s.color + '12' : 'none', border: 'none', cursor: 'pointer',
                        textAlign: 'left', fontSize: 12, color: s.color, fontWeight: s.key === proj.status ? 700 : 400,
                      }}>
                        {s.key === proj.status ? <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>check</span> : <span style={{ width: 12 }} />}
                        {s.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {proj.priority && (
              <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 20, background: PRIO_COLOR[proj.priority] + '18', color: PRIO_COLOR[proj.priority], display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 11 }}>star_border</span>{proj.priority.charAt(0).toUpperCase() + proj.priority.slice(1)}
              </span>
            )}

            {/* Meta chips */}
            {proj.location && <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>location_on</span>{proj.location}</span>}
            {proj.manager && <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}><Avatar name={proj.manager.name} size={16} />{proj.manager.name}</span>}
          </div>

          {/* Progress */}
          {proj.task_total > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                <span>{proj.task_done}/{proj.task_total} tasks</span>
                <span style={{ fontWeight: 700, color: cfg.color }}>{pct}%</span>
              </div>
              <div style={{ height: 4, background: 'var(--border-strong)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: 4, background: `linear-gradient(90deg, ${cfg.color}, ${cfg.color}cc)`, width: `${pct}%`, borderRadius: 4, transition: 'width .6s ease' }} />
              </div>
            </div>
          )}
        </div>

        {/* ── Tab bar ── */}
        <div role="tablist" aria-label="Project sections" style={{
          display: 'flex', gap: 0, overflowX: 'auto',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface)', flexShrink: 0,
          padding: '0 8px',
        }}>
          {TABS.map(t => {
            const active = activeTab === t.key
            return (
              <button key={t.key} role="tab" id={`pm-tab-${t.key}`} aria-selected={active} aria-controls="pm-tabpanel" tabIndex={active ? 0 : -1}
                onClick={() => setTab(t.key)}
                onKeyDown={e => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                  const idx = TABS.findIndex(x => x.key === t.key)
                  const next = TABS[(idx + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
                  setTab(next.key)
                  document.getElementById(`pm-tab-${next.key}`)?.focus()
                }}
                style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '12px 14px', border: 'none', borderBottom: active ? `2px solid var(--accent)` : '2px solid transparent',
                background: 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-muted)',
                cursor: 'pointer', fontSize: 12, fontWeight: active ? 700 : 500,
                whiteSpace: 'nowrap', transition: 'color .12s', marginBottom: -1,
              }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{t.icon}</span>
                {t.label}
              </button>
            )
          })}
        </div>

        {/* ── Tab content ── */}
        <div role="tabpanel" id="pm-tabpanel" aria-labelledby={`pm-tab-${activeTab}`} style={{ flex: 1, overflowY: 'auto', padding: '18px 20px' }}>
          {activeTab === 'tasks'     && <TasksTab     projectId={proj.id} team={proj.team || []} />}
          {activeTab === 'tickets'   && <TicketsTab   projectId={proj.id} team={proj.team || []} />}
          {activeTab === 'assets'    && <AssetsTab    projectId={proj.id} />}
          {activeTab === 'team'      && <TeamTab      project={proj} onTeamChange={fn => setProj(p => fn(p))} />}
          {activeTab === 'documents' && <DocumentsTab projectId={proj.id} />}
          {activeTab === 'chat'      && <ChatTab      projectId={proj.id} />}
          {activeTab === 'activity'  && <ActivityTab  projectId={proj.id} />}
        </div>
      </div>
    </>
  )
}
