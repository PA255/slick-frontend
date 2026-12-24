import React, { useState, useEffect, useCallback, useMemo, useId } from 'react'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuth } from '../../context/AuthContext'
import { listDevices, createDevice, updateDevice, deleteDevice, allocateDevice, returnDevice } from './api'
import { getUsers } from '../users/api'
import { friendlyError } from '../../lib/axios'
import { todayISO } from '../../lib/dates'

// ── constants ─────────────────────────────────────────────────────────────────
const DEVICE_TYPES = [
  { key:'laptop',   label:'Laptop',   icon:'laptop' },
  { key:'phone',    label:'Phone',    icon:'smartphone' },
  { key:'tablet',   label:'Tablet',   icon:'tablet' },
  { key:'monitor',  label:'Monitor',  icon:'desktop_windows' },
  { key:'keyboard', label:'Keyboard', icon:'keyboard' },
  { key:'mouse',    label:'Mouse',    icon:'mouse' },
  { key:'headset',  label:'Headset',  icon:'headset' },
  { key:'charger',  label:'Charger',  icon:'bolt' },
  { key:'other',    label:'Other',    icon:'devices' },
]

const STATUS_CFG = {
  available:   { label:'Available',   color:'#166534', bg:'#dcfce7', dot:'#22c55e' },
  allocated:   { label:'Allocated',   color:'#1d4ed8', bg:'#dbeafe', dot:'#3b82f6' },
  maintenance: { label:'Maintenance', color:'#b45309', bg:'#fef3c7', dot:'#f59e0b' },
  retired:     { label:'Retired',     color:'#6b7280', bg:'#f3f4f6', dot:'#9ca3af' },
}

const CONDITIONS = ['excellent','good','fair','poor']

const EMPTY_DEVICE = { name:'', device_type:'laptop', brand:'', model_name:'', serial_number:'', purchase_date:'', notes:'' }
const EMPTY_ALLOC  = { user_id:'', allocated_date:'', condition:'good', notes:'' }
const EMPTY_RETURN = { returned_date:'', condition:'good', notes:'' }

const EDITABLE_STATUSES = ['available','maintenance','retired']   // backend rejects other values; allocated is set via Allocate/Return

function initialsOf(name) {
  return (name || '?').split(' ').filter(Boolean).map(p=>p[0]).join('').slice(0,2).toUpperCase() || '?'
}

function typeInfo(key) { return DEVICE_TYPES.find(t => t.key === key) || DEVICE_TYPES[8] }

function DeviceTypeBadge({ type, small }) {
  const t = typeInfo(type)
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4, padding: small?'2px 8px':'3px 10px', borderRadius:20, fontSize:small?10:11, fontWeight:700, background:'rgba(91,88,232,.1)', color:'#3431cc', textTransform:'uppercase', letterSpacing:'0.04em' }}>
      <span className="material-icons" style={{ fontSize:small?11:13 }}>{t.icon}</span>{t.label}
    </span>
  )
}

function StatusBadge({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.available
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700, background:c.bg, color:c.color }}>
      <span style={{ width:6, height:6, borderRadius:'50%', background:c.dot, flexShrink:0 }} />{c.label}
    </span>
  )
}

function Spinner({ size=16 }) {
  return <div className="spinner" style={{ width:size, height:size, borderWidth:2, borderTopColor:'#5b58e8', borderColor:'rgba(91,88,232,.2)' }} />
}

// ── Field helper ─────────────────────────────────────────────────────────────
function Field({ label, value, onChange, type='text', placeholder='', options, required, disabled }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:5 }}>{label}{required && <span style={{ color:'#ef4444' }}> *</span>}</label>
      {options ? (
        <select id={id} value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} required={required}
          style={{ width:'100%', padding:'9px 12px', border:'1px solid var(--border)', borderRadius:9, fontSize:13, background:'var(--surface)', color:'var(--text-primary)', outline:'none', boxSizing:'border-box' }}>
          {options.map(o => <option key={o.value||o} value={o.value||o}>{o.label||o}</option>)}
        </select>
      ) : (
        <input id={id} type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} disabled={disabled} required={required}
          style={{ width:'100%', padding:'9px 12px', border:'1px solid var(--border)', borderRadius:9, fontSize:13, background:'var(--surface)', color:'var(--text-primary)', outline:'none', boxSizing:'border-box' }}
          onFocus={e=>e.target.style.borderColor='#5b58e8'} onBlur={e=>e.target.style.borderColor='var(--border)'} />
      )}
    </div>
  )
}

// ── Modal shell ───────────────────────────────────────────────────────────────
function Modal({ title, icon, onClose, children, width=440, busy=false }) {
  const titleId = useId()
  const close = useCallback(() => { if (!busy) onClose() }, [busy, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.5)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
      onClick={e=>e.target===e.currentTarget&&close()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ background:'var(--surface)', borderRadius:18, width:'100%', maxWidth:width, boxShadow:'0 24px 80px rgba(0,0,0,.25)', maxHeight:'90vh', overflow:'hidden', display:'flex', flexDirection:'column' }}
        onClick={e=>e.stopPropagation()}>
        <div style={{ padding:'18px 22px 14px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10, flexShrink:0 }}>
          <div style={{ width:36, height:36, borderRadius:10, background:'rgba(91,88,232,.1)', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:18, color:'#5b58e8' }}>{icon}</span>
          </div>
          <h2 id={titleId} style={{ margin:0, fontWeight:700, fontSize:16, color:'var(--text-primary)', flex:1 }}>{title}</h2>
          <button type="button" onClick={close} disabled={busy} aria-label="Close" style={{ background:'none', border:'none', cursor:'pointer', padding:4, display:'flex' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:20, color:'var(--text-muted)' }}>close</span>
          </button>
        </div>
        <div style={{ overflowY:'auto', padding:'18px 22px 22px' }}>{children}</div>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
export default function DeviceManagement() {
  const perms = usePermissions()
  const { user } = useAuth()
  const canManage = perms.canManageDevices

  const [devices,  setDevices]  = useState([])
  const [users,    setUsers]    = useState([])
  const [loading,  setLoading]  = useState(true)
  const [err,      setErr]      = useState('')

  // filters
  const [search,   setSearch]   = useState('')
  const [typeF,    setTypeF]    = useState('all')
  const [statusF,  setStatusF]  = useState('all')

  // modals
  const [deviceModal,  setDeviceModal]  = useState(null)   // null | { mode:'create'|'edit', device? }
  const [deviceForm,   setDeviceForm]   = useState(EMPTY_DEVICE)
  const [allocModal,   setAllocModal]   = useState(null)   // device
  const [allocForm,    setAllocForm]    = useState(EMPTY_ALLOC)
  const [returnModal,  setReturnModal]  = useState(null)   // device
  const [returnForm,   setReturnForm]   = useState(EMPTY_RETURN)
  const [deleteTarget, setDeleteTarget] = useState(null)   // device
  const [saving,       setSaving]       = useState(false)
  const [modalErr,     setModalErr]     = useState('')
  const [usersErr,     setUsersErr]     = useState(false)

  // background=true refreshes after a save without replacing the grid with a spinner
  const load = useCallback(async (background = false) => {
    if (!background) { setLoading(true); setErr('') }
    try {
      // Devices are required; the employee list (only needed for allocation) is optional
      const [dr, ur] = await Promise.allSettled([listDevices(), getUsers()])
      if (dr.status === 'fulfilled') {
        setDevices(Array.isArray(dr.value.data) ? dr.value.data : [])
        setErr('')
      } else if (!background) {
        setErr(friendlyError(dr.reason, 'Failed to load devices'))
      }
      if (ur.status === 'fulfilled') {
        setUsers(Array.isArray(ur.value.data) ? ur.value.data : [])
        setUsersErr(false)
      } else {
        setUsersErr(true)
      }
    } finally { if (!background) setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  // ── filtered list ──
  const filtered = useMemo(() => {
    return devices.filter(d => {
      if (typeF   !== 'all' && d.device_type !== typeF) return false
      if (statusF !== 'all' && d.status      !== statusF) return false
      if (search) {
        const q = search.toLowerCase()
        return d.name?.toLowerCase().includes(q) || d.brand?.toLowerCase().includes(q) ||
               d.serial_number?.toLowerCase().includes(q) || d.allocated_to?.name?.toLowerCase().includes(q)
      }
      return true
    })
  }, [devices, typeF, statusF, search])

  // ── stats ──
  const stats = useMemo(() => ({
    total:       devices.length,
    available:   devices.filter(d=>d.status==='available').length,
    allocated:   devices.filter(d=>d.status==='allocated').length,
    maintenance: devices.filter(d=>d.status==='maintenance').length,
    retired:     devices.filter(d=>d.status==='retired').length,
  }), [devices])

  // ── handlers ──
  const openCreate = () => { setDeviceForm(EMPTY_DEVICE); setModalErr(''); setDeviceModal({ mode:'create' }) }
  const openEdit   = d  => { setDeviceForm({ name:d.name||'', device_type:d.device_type||'other', brand:d.brand||'', model_name:d.model_name||'', serial_number:d.serial_number||'', purchase_date:d.purchase_date||'', notes:d.notes||'', status:d.status||'available' }); setModalErr(''); setDeviceModal({ mode:'edit', device:d }) }
  const openDelete = d  => { setModalErr(''); setDeleteTarget(d) }

  const saveDevice = async () => {
    if (saving) return
    if (!deviceForm.name.trim()) { setModalErr('Device name is required'); return }
    setSaving(true); setModalErr('')
    try {
      if (deviceModal.mode === 'create') {
        const { status, ...data } = deviceForm
        await createDevice(data)
      } else {
        const data = { ...deviceForm }
        // Status can't be changed while allocated (use Return); only send values the API accepts
        if (deviceModal.device.status === 'allocated' || !EDITABLE_STATUSES.includes(data.status)) delete data.status
        await updateDevice(deviceModal.device.id, data)
      }
      setDeviceModal(null); load(true)
    } catch(e) { setModalErr(friendlyError(e, 'Save failed')) }
    finally { setSaving(false) }
  }

  const openAllocate = d => { setAllocForm({ ...EMPTY_ALLOC, allocated_date: todayISO() }); setModalErr(''); setAllocModal(d) }
  const doAllocate   = async () => {
    if (saving) return
    if (!allocForm.user_id) { setModalErr('Please select an employee'); return }
    setSaving(true); setModalErr('')
    try { await allocateDevice(allocModal.id, allocForm); setAllocModal(null); load(true) }
    catch(e) { setModalErr(friendlyError(e, 'Allocation failed')) }
    finally { setSaving(false) }
  }

  const openReturn = d => { setReturnForm({ ...EMPTY_RETURN, returned_date: todayISO() }); setModalErr(''); setReturnModal(d) }
  const doReturn   = async () => {
    if (saving) return
    setSaving(true); setModalErr('')
    try { await returnDevice(returnModal.id, returnForm); setReturnModal(null); load(true) }
    catch(e) { setModalErr(friendlyError(e, 'Return failed')) }
    finally { setSaving(false) }
  }

  const doDelete = async () => {
    if (saving) return
    setSaving(true); setModalErr('')
    try { await deleteDevice(deleteTarget.id); setDeleteTarget(null); load(true) }
    catch(e) { setModalErr(friendlyError(e, 'Delete failed')) }
    finally { setSaving(false) }
  }

  const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '—'

  const activeEmployees = users.filter(u => u.status === 'active' || u.status === 'pending')

  if (!perms.canManageDevices) {
    return (
      <div style={{ padding:40, textAlign:'center' }}>
        <span className="material-icons" style={{ fontSize:48, color:'var(--text-muted)', display:'block', marginBottom:12 }}>lock</span>
        <div style={{ fontSize:16, fontWeight:700, color:'var(--text-primary)', marginBottom:6 }}>Access Restricted</div>
        <div style={{ fontSize:13, color:'var(--text-muted)' }}>You don't have permission to manage devices.</div>
      </div>
    )
  }

  return (
    <div style={{ padding:'20px 24px 40px', maxWidth:1280, margin:'0 auto' }}>

      {/* ── Header ── */}
      <header className="settings-header">
        <div>
          <p className="settings-eyebrow">Assets</p>
          <h1 className="settings-title">Devices</h1>
          <p className="settings-sub">Track company-issued laptops, phones and other equipment, and who has them.</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>
          <span className="material-icons" aria-hidden="true">add</span>Add device
        </button>
      </header>

      {/* ── Stats (click to filter) ── */}
      <div className="device-stats" role="group" aria-label="Filter by status">
        {[
          { key:'all',         label:'Total',       value:stats.total,       tone:'indigo', icon:'inventory_2' },
          { key:'available',   label:'Available',   value:stats.available,   tone:'green',  icon:'check_circle' },
          { key:'allocated',   label:'Allocated',   value:stats.allocated,   tone:'blue',   icon:'person' },
          { key:'maintenance', label:'Maintenance', value:stats.maintenance, tone:'amber',  icon:'build' },
          { key:'retired',     label:'Retired',     value:stats.retired,     tone:'slate',  icon:'archive' },
        ].map(s => (
          <button
            key={s.key} type="button"
            className={`device-stat${statusF === s.key ? ' is-active' : ''}`}
            aria-pressed={statusF === s.key}
            onClick={() => setStatusF(s.key)}
          >
            <span className={`device-stat-icon is-${s.tone}`} aria-hidden="true"><span className="material-icons">{s.icon}</span></span>
            <span>
              <span className="device-stat-value">{s.value}</span>
              <span className="device-stat-label">{s.label}</span>
            </span>
          </button>
        ))}
      </div>

      {/* ── Filters ── */}
      <div style={{ display:'flex', gap:10, marginBottom:18, alignItems:'center', flexWrap:'wrap' }}>
        <div style={{ position:'relative', flex:'1 1 200px' }}>
          <span className="material-icons" aria-hidden="true" style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', fontSize:16, color:'var(--text-muted)', pointerEvents:'none' }}>search</span>
          <input type="search" className="form-input" aria-label="Search devices or employees" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by device, serial number or employee…"
            style={{ paddingLeft:36 }} />
        </div>
        <select className="form-input" aria-label="Filter by device type" value={typeF} onChange={e=>setTypeF(e.target.value)}
          style={{ width:'auto', minWidth:150 }}>
          <option value="all">All Types</option>
          {DEVICE_TYPES.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <select className="form-input" aria-label="Filter by status" value={statusF} onChange={e=>setStatusF(e.target.value)}
          style={{ width:'auto', minWidth:150 }}>
          <option value="all">All Status</option>
          {Object.entries(STATUS_CFG).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
        </select>
        {(typeF!=='all'||statusF!=='all'||search) && (
          <button type="button" className="btn btn-ghost" onClick={()=>{setTypeF('all');setStatusF('all');setSearch('')}}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>clear</span>Clear
          </button>
        )}
      </div>

      {/* ── Error ── */}
      {err && (
        <div role="alert" style={{ padding:'12px 16px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:10, color:'var(--danger)', fontSize:13, marginBottom:16, display:'flex', gap:8 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:16, flexShrink:0 }}>error</span>{err}
          <button onClick={() => load()} style={{ marginLeft:'auto', background:'none', border:'none', color:'var(--danger)', cursor:'pointer', fontWeight:600, fontSize:12 }}>Retry</button>
        </div>
      )}

      {/* ── Grid ── */}
      {loading ? (
        <div style={{ display:'flex', justifyContent:'center', padding:60 }}><Spinner size={32} /></div>
      ) : err && devices.length === 0 ? null : filtered.length === 0 ? (
        <div style={{ padding:60, textAlign:'center', border:'2px dashed var(--border)', borderRadius:16 }}>
          <span className="material-icons" style={{ fontSize:48, color:'var(--text-muted)', display:'block', marginBottom:10 }}>devices</span>
          <div style={{ fontSize:15, fontWeight:700, color:'var(--text-primary)', marginBottom:6 }}>
            {devices.length===0 ? 'No devices added yet' : 'No devices match your filters'}
          </div>
          <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:18 }}>
            {devices.length===0 ? 'Start by adding your first company device.' : 'Try adjusting the search or filters.'}
          </div>
          {devices.length===0 && (
            <button className="btn btn-primary" onClick={openCreate}>
              <span className="material-icons" aria-hidden="true">add</span>Add your first device
            </button>
          )}
        </div>
      ) : (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))', gap:16 }}>
          {filtered.map(d => {
            const ti   = typeInfo(d.device_type)
            const sc   = STATUS_CFG[d.status] || STATUS_CFG.available
            const emp  = d.allocated_to
            return (
              <div key={d.id} className="device-card">

                {/* Card header */}
                <div style={{ padding:'14px 16px 10px', display:'flex', alignItems:'flex-start', gap:12 }}>
                  <div className="device-card-icon" aria-hidden="true">
                    <span className="material-icons">{ti.icon}</span>
                  </div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{d.name}</div>
                    <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:1 }}>
                      {[d.brand, d.model_name].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </div>
                  <StatusBadge status={d.status} />
                </div>

                {/* Details row */}
                <div style={{ padding:'0 16px 12px', display:'flex', gap:12, flexWrap:'wrap' }}>
                  <DeviceTypeBadge type={d.device_type} small />
                  {d.serial_number && (
                    <span className="device-meta device-meta--mono" title="Serial number">
                      <span className="material-icons" aria-hidden="true">qr_code</span>{d.serial_number}
                    </span>
                  )}
                  {d.purchase_date && (
                    <span className="device-meta" title="Purchase date">
                      <span className="material-icons" aria-hidden="true">calendar_today</span>{fmtD(d.purchase_date)}
                    </span>
                  )}
                </div>

                {/* Allocated-to section */}
                <div className={`device-holder${emp ? ' is-assigned' : ''}`}>
                  {emp ? (
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <div className="device-holder-avatar" aria-hidden="true">{initialsOf(emp.name)}</div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontWeight:600, fontSize:13, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{emp.name || 'Unknown employee'}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                          {emp.department && <span>{emp.department} · </span>}
                          Since {fmtD(emp.allocated_date)}
                          {emp.condition_at_allocation && (
                            <span className={`tag ${/good|new|excellent/i.test(emp.condition_at_allocation) ? 'tag-success' : 'tag-warning'}`} style={{ marginLeft:6, fontSize:10, padding:'1px 8px' }}>
                              {emp.condition_at_allocation.charAt(0).toUpperCase() + emp.condition_at_allocation.slice(1)} condition
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display:'flex', alignItems:'center', gap:6, color:'var(--text-muted)', fontSize:12 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>person_off</span>
                      Not assigned to anyone
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="device-actions">
                  {emp ? (
                    <button type="button" className="btn btn-secondary btn-sm device-action-main" onClick={() => openReturn(d)}>
                      <span className="material-icons" aria-hidden="true">assignment_return</span>Return device
                    </button>
                  ) : (
                    d.status === 'available' && (
                      <button type="button" className="btn btn-primary btn-sm device-action-main" onClick={() => openAllocate(d)}>
                        <span className="material-icons" aria-hidden="true">person_add</span>Allocate
                      </button>
                    )
                  )}
                  <button type="button" className="device-icon-btn" onClick={() => openEdit(d)} title="Edit device" aria-label={`Edit ${d.name}`}>
                    <span className="material-icons" aria-hidden="true">edit</span>
                  </button>
                  <button type="button" className="device-icon-btn is-danger" onClick={() => openDelete(d)} title="Delete device" aria-label={`Delete ${d.name}`}>
                    <span className="material-icons" aria-hidden="true">delete_outline</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ════════ Add / Edit Device Modal ════════ */}
      {deviceModal && (
        <Modal title={deviceModal.mode==='create'?'Add Device':'Edit Device'} icon="devices" onClose={()=>setDeviceModal(null)} busy={saving}>
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            {modalErr && <div role="alert" style={{ padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)', display:'flex', gap:7 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>error_outline</span>{modalErr}</div>}

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
              <div style={{ gridColumn:'1/-1' }}>
                <Field label="Device Name" value={deviceForm.name} onChange={v=>setDeviceForm(p=>({...p,name:v}))} placeholder="e.g. MacBook Pro 14&quot;" required />
              </div>
              <Field label="Type" value={deviceForm.device_type} onChange={v=>setDeviceForm(p=>({...p,device_type:v}))}
                options={DEVICE_TYPES.map(t=>({value:t.key,label:t.label}))} />
              <Field label="Brand" value={deviceForm.brand} onChange={v=>setDeviceForm(p=>({...p,brand:v}))} placeholder="e.g. Apple" />
              <Field label="Model" value={deviceForm.model_name} onChange={v=>setDeviceForm(p=>({...p,model_name:v}))} placeholder="e.g. M3 Pro" />
              <Field label="Serial Number" value={deviceForm.serial_number} onChange={v=>setDeviceForm(p=>({...p,serial_number:v}))} placeholder="SN / IMEI" />
              <Field label="Purchase Date" type="date" value={deviceForm.purchase_date} onChange={v=>setDeviceForm(p=>({...p,purchase_date:v}))} />
              {deviceModal.mode === 'edit' && (
                <div style={{ gridColumn:'1/-1' }}>
                  {deviceModal.device.status === 'allocated' ? (
                    <div style={{ fontSize:12, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:6 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>info</span>
                      Status is Allocated. Return the device to change its status.
                    </div>
                  ) : (
                    <Field label="Status" value={deviceForm.status} onChange={v=>setDeviceForm(p=>({...p,status:v}))}
                      options={EDITABLE_STATUSES.map(k=>({ value:k, label:STATUS_CFG[k].label }))} />
                  )}
                </div>
              )}
              <div style={{ gridColumn:'1/-1' }}>
                <Field label="Notes" value={deviceForm.notes} onChange={v=>setDeviceForm(p=>({...p,notes:v}))} placeholder="Any additional info" />
              </div>
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, paddingTop:4 }}>
              <button onClick={()=>setDeviceModal(null)} style={{ padding:'10px 0', borderRadius:9, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--text-secondary)', fontWeight:600, fontSize:13, cursor:'pointer' }}>Cancel</button>
              <button onClick={saveDevice} disabled={saving}
                style={{ padding:'10px 0', borderRadius:9, border:'none', background:saving?'#a5a8fc':'#5b58e8', color:'white', fontWeight:700, fontSize:13, cursor:saving?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {saving ? <><Spinner size={13}/>Saving…</> : (deviceModal.mode==='create'?'Add Device':'Save Changes')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ════════ Allocate Modal ════════ */}
      {allocModal && (
        <Modal title={`Allocate — ${allocModal.name}`} icon="person_add" onClose={()=>setAllocModal(null)} busy={saving}>
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            {modalErr && <div role="alert" style={{ padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)', display:'flex', gap:7 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>error_outline</span>{modalErr}</div>}

            {/* Device info pill */}
            <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', borderRadius:10, background:'rgba(91,88,232,.07)', border:'1px solid rgba(91,88,232,.2)' }}>
              <span className="material-icons" style={{ fontSize:20, color:'#5b58e8' }}>{typeInfo(allocModal.device_type).icon}</span>
              <div>
                <div style={{ fontWeight:700, fontSize:13 }}>{allocModal.name}</div>
                <div style={{ fontSize:11, color:'var(--text-muted)' }}>{[allocModal.brand, allocModal.model_name].filter(Boolean).join(' · ')}</div>
              </div>
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
              <div style={{ gridColumn:'1/-1' }}>
                <label htmlFor="alloc-employee" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:5 }}>Assign to Employee <span style={{ color:'#ef4444' }}>*</span></label>
                {usersErr && (
                  <div role="alert" style={{ fontSize:12, color:'var(--danger)', marginBottom:6, display:'flex', alignItems:'center', gap:6 }}>
                    Couldn't load the employee list.
                    <button type="button" onClick={() => load(true)} style={{ background:'none', border:'none', color:'var(--accent)', cursor:'pointer', fontWeight:600, fontSize:12, padding:0 }}>Retry</button>
                  </div>
                )}
                <select id="alloc-employee" required value={allocForm.user_id} onChange={e=>setAllocForm(p=>({...p,user_id:e.target.value}))}
                  style={{ width:'100%', padding:'9px 12px', border:'1px solid var(--border)', borderRadius:9, fontSize:13, background:'var(--surface)', color:'var(--text-primary)', outline:'none', boxSizing:'border-box' }}>
                  <option value="">Select employee…</option>
                  {activeEmployees.map(u=><option key={u.id} value={u.id}>{u.name}{u.department?` (${u.department})`:''}</option>)}
                </select>
              </div>
              <Field label="Allocation Date" type="date" value={allocForm.allocated_date} onChange={v=>setAllocForm(p=>({...p,allocated_date:v}))} />
              <Field label="Condition" value={allocForm.condition} onChange={v=>setAllocForm(p=>({...p,condition:v}))}
                options={CONDITIONS} />
              <div style={{ gridColumn:'1/-1' }}>
                <Field label="Notes" value={allocForm.notes} onChange={v=>setAllocForm(p=>({...p,notes:v}))} placeholder="Handover notes, accessories included, etc." />
              </div>
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, paddingTop:4 }}>
              <button onClick={()=>setAllocModal(null)} style={{ padding:'10px 0', borderRadius:9, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--text-secondary)', fontWeight:600, fontSize:13, cursor:'pointer' }}>Cancel</button>
              <button onClick={doAllocate} disabled={saving}
                style={{ padding:'10px 0', borderRadius:9, border:'none', background:saving?'#a5a8fc':'#5b58e8', color:'white', fontWeight:700, fontSize:13, cursor:saving?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {saving ? <><Spinner size={13}/>Allocating…</> : 'Allocate Device'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ════════ Return Modal ════════ */}
      {returnModal && (
        <Modal title={`Return — ${returnModal.name}`} icon="undo" onClose={()=>setReturnModal(null)} busy={saving}>
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            {modalErr && <div role="alert" style={{ padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)', display:'flex', gap:7 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>error_outline</span>{modalErr}</div>}

            {returnModal.allocated_to && (
              <div style={{ padding:'10px 14px', borderRadius:10, background:'rgba(239,68,68,.05)', border:'1px solid rgba(239,68,68,.2)', fontSize:13 }}>
                Returning from <strong>{returnModal.allocated_to.name}</strong>
                {returnModal.allocated_to.allocated_date && <span style={{ color:'var(--text-muted)' }}> · Allocated {fmtD(returnModal.allocated_to.allocated_date)}</span>}
              </div>
            )}

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
              <Field label="Return Date" type="date" value={returnForm.returned_date} onChange={v=>setReturnForm(p=>({...p,returned_date:v}))} />
              <Field label="Condition on Return" value={returnForm.condition} onChange={v=>setReturnForm(p=>({...p,condition:v}))} options={CONDITIONS} />
              <div style={{ gridColumn:'1/-1' }}>
                <Field label="Notes" value={returnForm.notes} onChange={v=>setReturnForm(p=>({...p,notes:v}))} placeholder="Damage, accessories returned, etc." />
              </div>
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, paddingTop:4 }}>
              <button onClick={()=>setReturnModal(null)} style={{ padding:'10px 0', borderRadius:9, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--text-secondary)', fontWeight:600, fontSize:13, cursor:'pointer' }}>Cancel</button>
              <button onClick={doReturn} disabled={saving}
                style={{ padding:'10px 0', borderRadius:9, border:'none', background:saving?'#fca5a5':'#ef4444', color:'white', fontWeight:700, fontSize:13, cursor:saving?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {saving ? <><Spinner size={13}/>Processing…</> : 'Mark as Returned'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ════════ Delete Confirm ════════ */}
      {deleteTarget && (
        <Modal title="Delete Device" icon="delete" onClose={()=>setDeleteTarget(null)} busy={saving}>
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
            {modalErr && <div role="alert" style={{ padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)' }}>{modalErr}</div>}
            <div style={{ fontSize:13, color:'var(--text-secondary)' }}>
              Are you sure you want to delete <strong>{deleteTarget.name}</strong>? This cannot be undone.
            </div>
            {deleteTarget.status === 'allocated' && (
              <div style={{ padding:'10px 14px', borderRadius:9, background:'#fef3c7', border:'1px solid #fde68a', fontSize:12, color:'#b45309', display:'flex', gap:7 }}>
                <span className="material-icons" style={{ fontSize:14, flexShrink:0 }}>warning</span>
                This device is currently allocated. Return it first before deleting.
              </div>
            )}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
              <button onClick={()=>setDeleteTarget(null)} style={{ padding:'10px 0', borderRadius:9, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--text-secondary)', fontWeight:600, fontSize:13, cursor:'pointer' }}>Cancel</button>
              <button onClick={doDelete} disabled={saving||deleteTarget.status==='allocated'}
                style={{ padding:'10px 0', borderRadius:9, border:'none', background:deleteTarget.status==='allocated'?'#fca5a5':'#ef4444', color:'white', fontWeight:700, fontSize:13, cursor:(saving||deleteTarget.status==='allocated')?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {saving ? <><Spinner size={13}/>Deleting…</> : 'Delete Device'}
              </button>
            </div>
          </div>
        </Modal>
      )}

    </div>
  )
}
