import React, { useState, useEffect, useCallback } from 'react'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuth } from '../../context/AuthContext'
import {
  listExitRequests, createExitRequest, getExitRequest, updateExitRequest,
  managerApproveExit, updateClearance,
  getFnFPreview, generateFnF, updateFnFStatus, downloadExitDoc,
} from './api'
import { getEmployeeDevices } from '../devices/api'
import { getUsers } from '../users/api'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { friendlyError } from '../../lib/axios'

// ── helpers ───────────────────────────────────────────────────────────────────
const fmt  = n  => n != null ? `₹${Number(n).toLocaleString('en-IN')}` : '—'
const fmtD = d  => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const EXIT_TYPES  = { resignation:'Resignation', termination:'Termination', retirement:'Retirement', contract_end:'Contract End' }

// Statuses that block a new exit request (mirrors backend create_exit_request)
const ACTIVE_STATUSES = ['pending', 'manager_approved', 'approved']

const STATUS_CFG = {
  pending:          { label:'Pending Manager',  cls:'tag-warning' },
  manager_approved: { label:'Pending HR',       cls:'tag-info' },
  approved:         { label:'Notice Period',    cls:'tag-success' },
  completed:        { label:'Completed',        cls:'tag-neutral' },
  rejected:         { label:'Rejected',         cls:'tag-danger' },
}
const FNF_CFG = {
  draft:             { label:'Draft',            cls:'tag-warning' },
  approved:          { label:'HR Approved',      cls:'tag-info' },
  employee_approved: { label:'Emp. Approved',    cls:'tag-success' },
  paid:              { label:'Paid',             cls:'tag-success' },
}

function Badge({ status, map }) {
  const c = map[status] || { label: status, cls:'tag-neutral' }
  return <span className={`tag ${c.cls}`} style={{ padding:'3px 10px', fontSize:11, fontWeight:700 }}>{c.label}</span>
}
function Avi({ name, size=36 }) {
  const i = (name||'?').split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()
  return <div style={{ width:size, height:size, borderRadius:'50%', background:'#3431cc', display:'flex', alignItems:'center', justifyContent:'center', fontSize:size*.33, fontWeight:700, color:'white', flexShrink:0 }}>{i}</div>
}

// ── Workflow Stepper ──────────────────────────────────────────────────────────
function WorkflowStepper({ req }) {
  const steps = [
    { key:'submitted',   label:'Submitted',        icon:'edit_note',         done: true },
    { key:'manager',     label:'Manager Approval',  icon:'supervisor_account', done: !!req.manager_approved_at, active: req.status === 'pending' },
    { key:'hr',          label:'HR Approval',       icon:'verified_user',      done: req.status !== 'pending' && req.status !== 'rejected' && !!req.approved_at, active: req.status === 'manager_approved' },
    { key:'notice',      label:'Notice Period',     icon:'hourglass_top',      done: req.status === 'completed' || (req.notice_days_left === 0 && req.notice_start_date), active: req.status === 'approved' && req.notice_days_left > 0 },
    { key:'clearance',   label:'Clearance',         icon:'checklist',          done: req.clearance_summary?.cleared === req.clearance_summary?.total && req.clearance_summary?.total > 0 },
    { key:'fnf',         label:'FnF Review',        icon:'calculate',          done: req.fnf?.status === 'employee_approved' || req.fnf?.status === 'paid', active: req.fnf?.status === 'draft' || req.fnf?.status === 'approved' },
    { key:'settlement',  label:'Settlement',        icon:'payments',           done: req.fnf?.status === 'paid' },
  ]

  return (
    <div style={{ display:'flex', alignItems:'center', gap:0, padding:'16px 4px', overflowX:'auto' }}>
      {steps.map((s, i) => {
        const color = s.done ? '#10b981' : s.active ? '#3431cc' : 'var(--border)'
        const textColor = s.done ? '#166534' : s.active ? '#3431cc' : 'var(--text-muted)'
        return (
          <React.Fragment key={s.key}>
            <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4, minWidth:72 }}>
              <div style={{ width:34, height:34, borderRadius:'50%', background: s.done ? '#dcfce7' : s.active ? '#ede9fe' : 'var(--surface-alt)', border:`2px solid ${color}`, display:'flex', alignItems:'center', justifyContent:'center' }}>
                {s.done
                  ? <span className="material-icons" style={{ fontSize:16, color:'#10b981' }}>check</span>
                  : <span className="material-icons" style={{ fontSize:16, color }}>{s.icon}</span>
                }
              </div>
              <div style={{ fontSize:9.5, fontWeight:600, color:textColor, textAlign:'center', lineHeight:1.3 }}>{s.label}</div>
            </div>
            {i < steps.length - 1 && (
              <div style={{ flex:1, height:2, background: s.done ? '#10b981' : 'var(--border)', minWidth:12 }} />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

// ── Notice Period Countdown ───────────────────────────────────────────────────
function NoticePeriodCard({ req }) {
  if (!req.notice_start_date) return null
  const total = req.notice_period_days
  const left  = req.notice_days_left ?? 0
  const done  = total - left
  const pct   = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0
  const endDate = req.notice_end_date ? new Date(req.notice_end_date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'
  return (
    <div style={{ background:'linear-gradient(135deg,rgba(52,49,204,0.06) 0%,rgba(124,58,237,0.04) 100%)', border:'1px solid rgba(52,49,204,0.2)', borderRadius:12, padding:'14px 18px' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
        <div style={{ fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
          <span className="material-icons" style={{ fontSize:17, color:'#3431cc' }}>hourglass_top</span>
          Notice Period
        </div>
        <div style={{ textAlign:'right' }}>
          <div style={{ fontSize:22, fontWeight:800, color: left === 0 ? '#10b981' : '#3431cc' }}>{left}d</div>
          <div style={{ fontSize:10, color:'var(--text-muted)' }}>remaining</div>
        </div>
      </div>
      <div style={{ height:8, borderRadius:4, background:'var(--surface-alt)', overflow:'hidden', marginBottom:8 }}>
        <div style={{ height:'100%', borderRadius:4, background: left === 0 ? '#10b981' : '#3431cc', width:`${pct}%`, transition:'width 0.4s' }} />
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, color:'var(--text-muted)' }}>
        <span>Day {done} of {total}</span>
        <span>Ends {endDate}</span>
      </div>
      {left === 0 && (
        <div style={{ marginTop:10, display:'flex', alignItems:'center', gap:6, color:'#166534', fontWeight:600, fontSize:12 }}>
          <span className="material-icons" style={{ fontSize:15 }}>check_circle</span>
          Notice period complete
        </div>
      )}
    </div>
  )
}

// ── FnF Modal ─────────────────────────────────────────────────────────────────
const FNF_NUM_FIELDS = ['salary_earned','leave_encashment','gratuity','bonus_payable','other_earnings','notice_period_deduction','pf_deduction','professional_tax','other_deductions']
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

// Hoisted to module scope: defining this inside FnFModal remounted the input on every keystroke.
function FnFRow({ label, field, value, onChange }) {
  const id = `fnf-${field}`
  return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'7px 0', borderBottom:'1px solid var(--border)' }}>
      <label htmlFor={id} style={{ fontSize:13, color:'var(--text-secondary)' }}>{label}</label>
      <input id={id} type="number" min="0" step="1" value={value ?? 0} onChange={e=>onChange(field, e.target.value)}
        style={{ width:120, padding:'4px 8px', border:'1px solid var(--border)', borderRadius:6, fontSize:13, textAlign:'right', background:'var(--surface)', color:'var(--text-primary)' }} />
    </div>
  )
}

function FnFModal({ exitReq, onClose, onSaved }) {
  const [form, setForm]     = useState(null)
  const [loading, setLoad]  = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')
  const [previewErr, setPreviewErr] = useState('')

  const loadPreview = useCallback(() => {
    setLoad(true); setPreviewErr(''); setForm(null)
    getFnFPreview(exitReq.id)
      .then(r => {
        const d = r.data || {}
        const next = { ...d, notes:'' }
        FNF_NUM_FIELDS.forEach(k => { next[k] = num(d[k]) })
        next.days_worked = num(d.days_worked)
        setForm(next)
      })
      // Never fall back to zeros: that would let HR generate a ₹0 settlement by accident.
      .catch(e => setPreviewErr(friendlyError(e, 'Could not load the FnF preview.')))
      .finally(() => setLoad(false))
  }, [exitReq.id])

  useEffect(() => { loadPreview() }, [loadPreview])

  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  const set = (k, v) => setForm(f => ({ ...f, [k]: parseFloat(v)||0 }))
  const earn = form ? form.salary_earned+form.leave_encashment+form.gratuity+form.bonus_payable+form.other_earnings : 0
  const ded  = form ? form.notice_period_deduction+form.pf_deduction+form.professional_tax+form.other_deductions : 0
  const net  = earn - ded

  const save = async () => {
    if (!form || saving) return
    setSaving(true); setErr('')
    try {
      await generateFnF(exitReq.id, { ...form, total_earnings:earn, total_deductions:ded, net_payable:net })
      onSaved()
    } catch(e) { setErr(friendlyError(e, 'Failed to generate FnF')) }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="fnf-modal-title" style={{ width:540, borderRadius:16, maxHeight:'90vh', overflowY:'auto' }} onClick={e=>e.stopPropagation()}>
        <div className="modal-header">
          <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)', fontSize:20 }}>calculate</span>
          <div className="modal-title" id="fnf-modal-title">Generate FnF — {exitReq.employee_name}</div>
          <button className="modal-close" onClick={close} disabled={saving} aria-label="Close"><span className="material-icons" aria-hidden="true">close</span></button>
        </div>
        <div className="modal-body">
          {loading ? <div className="loading-spinner"><div className="spinner"/></div>
          : previewErr ? (
            <div role="alert" style={{ textAlign:'center', padding:'24px 8px' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:36, color:'var(--danger)', display:'block', marginBottom:8 }}>error_outline</span>
              <div style={{ fontWeight:600, marginBottom:4 }}>Couldn't load the settlement preview</div>
              <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:14 }}>{previewErr} FnF can't be generated until the preview loads.</div>
              <button className="btn btn-secondary btn-sm" onClick={loadPreview}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>refresh</span>Retry
              </button>
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
              {err && <div role="alert" style={{ background:'var(--danger-bg)', color:'var(--danger)', padding:'8px 12px', borderRadius:8, fontSize:13 }}>{err}</div>}

              <div style={{ display:'flex', gap:10 }}>
                <div style={{ flex:1, background:'var(--surface-alt)', borderRadius:10, padding:'10px 14px' }}>
                  <div style={{ fontSize:11, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase' }}>Last Working Day</div>
                  <div style={{ fontWeight:700, fontSize:14, marginTop:2 }}>{fmtD(exitReq.last_working_day)}</div>
                </div>
                <div style={{ flex:1, background:'var(--surface-alt)', borderRadius:10, padding:'10px 14px' }}>
                  <label htmlFor="fnf-days_worked" style={{ display:'block', fontSize:11, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase' }}>Days Worked</label>
                  <input id="fnf-days_worked" type="number" min="0" max="31" value={form?.days_worked??0} onChange={e=>setForm(f=>({...f,days_worked:parseInt(e.target.value)||0}))}
                    style={{ fontWeight:700, fontSize:14, border:'none', background:'transparent', color:'var(--text-primary)', width:'100%', padding:0, marginTop:2 }}/>
                </div>
              </div>

              <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:10, padding:'12px 16px' }}>
                <div style={{ fontWeight:700, fontSize:12, color:'#166534', marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
                  <span className="material-icons" style={{ fontSize:15 }}>add_circle_outline</span>Earnings
                </div>
                <FnFRow label="Salary Earned (pro-rated)" field="salary_earned" value={form?.salary_earned} onChange={set}/>
                <FnFRow label="Leave Encashment" field="leave_encashment" value={form?.leave_encashment} onChange={set}/>
                <FnFRow label="Gratuity" field="gratuity" value={form?.gratuity} onChange={set}/>
                <FnFRow label="Bonus" field="bonus_payable" value={form?.bonus_payable} onChange={set}/>
                <FnFRow label="Other Earnings" field="other_earnings" value={form?.other_earnings} onChange={set}/>
                <div style={{ display:'flex', justifyContent:'space-between', paddingTop:8, fontWeight:700, fontSize:13, color:'#166534' }}>
                  <span>Total Earnings</span><span>{fmt(earn)}</span>
                </div>
              </div>

              <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:10, padding:'12px 16px' }}>
                <div style={{ fontWeight:700, fontSize:12, color:'#dc2626', marginBottom:8, display:'flex', alignItems:'center', gap:5 }}>
                  <span className="material-icons" style={{ fontSize:15 }}>remove_circle_outline</span>Deductions
                </div>
                <FnFRow label="Notice Period Shortfall" field="notice_period_deduction" value={form?.notice_period_deduction} onChange={set}/>
                <FnFRow label="PF (Employee)" field="pf_deduction" value={form?.pf_deduction} onChange={set}/>
                <FnFRow label="Professional Tax" field="professional_tax" value={form?.professional_tax} onChange={set}/>
                <FnFRow label="Other Deductions" field="other_deductions" value={form?.other_deductions} onChange={set}/>
                <div style={{ display:'flex', justifyContent:'space-between', paddingTop:8, fontWeight:700, fontSize:13, color:'#dc2626' }}>
                  <span>Total Deductions</span><span>{fmt(ded)}</span>
                </div>
              </div>

              <div style={{ background:net>=0?'rgba(22,163,74,0.06)':'rgba(220,38,38,0.06)', border:`1px solid ${net>=0?'rgba(22,163,74,0.2)':'rgba(220,38,38,0.2)'}`, borderRadius:12, padding:'14px 18px', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <span style={{ fontWeight:700, fontSize:15, color:net>=0?'#166534':'#dc2626' }}>Net Payable</span>
                <span style={{ fontWeight:800, fontSize:22, color:net>=0?'#166534':'#dc2626' }}>{fmt(net)}</span>
              </div>

              <div className="form-group" style={{ marginBottom:0 }}>
                <label className="form-label" htmlFor="fnf-notes">Notes (optional)</label>
                <textarea id="fnf-notes" className="form-textarea" rows={2} value={form?.notes||''} onChange={e=>setForm(f=>({...f,notes:e.target.value}))} placeholder="Any remarks…"/>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={close} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving||loading||!form||!!previewErr}>
            {saving ? <><span className="spinner" style={{ width:13, height:13, borderWidth:2 }}/>Saving…</> : <><span className="material-icons" style={{ fontSize:16 }}>calculate</span>Generate FnF</>}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Detail Drawer ─────────────────────────────────────────────────────────────
const DEVICE_ICONS = { laptop:'laptop', phone:'smartphone', tablet:'tablet', monitor:'desktop_windows', keyboard:'keyboard', mouse:'mouse', headset:'headset', charger:'bolt', other:'devices' }

function ExitDetailDrawer({ exitReq, onClose, onUpdated, isHR, currentUserId }) {
  const [req, setReq]         = useState(exitReq)
  const [saving, setSaving]   = useState({})
  const [showFnF, setShowFnF] = useState(false)
  const [empDevices, setEmpDevices] = useState([])
  const [devicesErr, setDevicesErr] = useState(false)
  const [rejecting, setRejecting]   = useState(null)   // 'manager' | 'hr' | null
  const [rejectReason, setRejectReason] = useState('')
  const [downloading, setDownloading]   = useState(null)
  const confirm = useConfirm()
  const toast   = useToast()

  useEffect(() => {
    if (!isHR || !exitReq.user_id) return
    setDevicesErr(false)
    getEmployeeDevices(exitReq.user_id)
      .then(r => setEmpDevices(Array.isArray(r.data) ? r.data.filter(d => d.active) : []))
      .catch(() => setDevicesErr(true))   // API client already toasted the error
  }, [exitReq.user_id, isHR])

  // The API client toasts failed requests; this keeps the last good data on failure.
  const refresh = useCallback(async () => {
    try { const r = await getExitRequest(req.id); setReq(r.data) } catch { /* toasted by API client */ }
  }, [req.id])

  const anySaving = Object.values(saving).some(Boolean)

  const act = async (key, fn) => {
    if (saving[key]) return
    setSaving(s=>({...s,[key]:true}))
    try {
      await fn()
    } catch (e) {
      // Axios errors are already toasted by the API client; surface anything else.
      if (!e?.isAxiosError) toast.error(friendlyError(e, 'Action failed. Please try again.'))
      setSaving(s=>({...s,[key]:false}))
      return false
    }
    try { await refresh(); onUpdated() }
    finally { setSaving(s=>({...s,[key]:false})) }
    return true
  }

  const submitReject = async () => {
    const step = rejecting
    const reason = rejectReason.trim()
    const ok = step === 'manager'
      ? await act('reject',  () => managerApproveExit(req.id, { approved:false, remarks: reason || 'Rejected at manager approval' }))
      : await act('hreject', () => updateExitRequest(req.id, { status:'rejected', ...(reason ? { remarks: reason } : {}) }))
    if (ok) { setRejecting(null); setRejectReason('') }
  }

  const confirmAct = async (key, opts, fn) => {
    if (!(await confirm(opts))) return
    act(key, fn)
  }

  const downloadDoc = async doc => {
    if (downloading) return
    setDownloading(doc.type)
    try { await downloadExitDoc(req.id, doc.type, `${doc.label.replace(/ /g,'_')}.pdf`) }
    catch (e) { if (!e?.isAxiosError) toast.error(friendlyError(e, 'Download failed')) }
    finally { setDownloading(null) }
  }

  useEffect(() => {
    if (showFnF) return   // FnF modal handles its own Escape
    const onKey = e => {
      if (e.key !== 'Escape') return
      if (document.querySelector('.confirm-overlay')) return   // let the confirm dialog handle it
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showFnF, onClose])

  const clearances = req.clearances || []
  const deptOrder  = ['hr','manager','it','finance','admin']
  const byDept     = deptOrder.reduce((a,d) => { a[d]=clearances.filter(c=>c.department===d); return a },{})
  const DEPT       = { it:'IT', finance:'Finance', admin:'Admin', hr:'HR', manager:'Manager' }
  const DEPT_CLR   = { it:{color:'#1d4ed8',bg:'#dbeafe'}, finance:{color:'#166534',bg:'#dcfce7'}, admin:{color:'#92400e',bg:'#fef3c7'}, hr:{color:'#86198f',bg:'#fae8ff'}, manager:{color:'#b45309',bg:'#fef3c7'} }

  const isOwner   = req.user_id === currentUserId
  const allClear  = req.clearance_summary?.cleared === req.clearance_summary?.total && req.clearance_summary?.total > 0
  const canApproveFnF = isOwner && req.fnf && req.fnf.status === 'approved'
  const docsAvail = req.status === 'completed'

  return (
    <>
      <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.38)', zIndex:200, display:'flex', justifyContent:'flex-end' }} onClick={onClose}>
        <div role="dialog" aria-modal="true" aria-labelledby="exit-drawer-title" style={{ width:660, maxWidth:'96vw', height:'100vh', overflowY:'auto', background:'var(--surface)', boxShadow:'-8px 0 32px rgba(0,0,0,0.18)', display:'flex', flexDirection:'column' }} onClick={e=>e.stopPropagation()}>

          {/* Header */}
          <div style={{ padding:'20px 24px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:14, flexShrink:0, background:'var(--surface)' }}>
            <Avi name={req.employee_name} size={46}/>
            <div style={{ flex:1 }}>
              <div id="exit-drawer-title" style={{ fontWeight:800, fontSize:17 }}>{req.employee_name}</div>
              <div style={{ fontSize:12, color:'var(--text-muted)' }}>{req.employee_id} · {req.department || req.role}</div>
            </div>
            <Badge status={req.status} map={STATUS_CFG}/>
            <button onClick={onClose} aria-label="Close exit details" style={{ background:'none', border:'none', cursor:'pointer', padding:4 }}>
              <span className="material-icons" aria-hidden="true" style={{ color:'var(--text-muted)' }}>close</span>
            </button>
          </div>

          {/* Workflow stepper */}
          <div style={{ padding:'0 24px', borderBottom:'1px solid var(--border)', background:'var(--surface-alt)' }}>
            <WorkflowStepper req={req}/>
          </div>

          {/* Body */}
          <div style={{ padding:24, display:'flex', flexDirection:'column', gap:20, flex:1 }}>

            {/* Notice period countdown */}
            {req.notice_start_date && <NoticePeriodCard req={req}/>}

            {/* Exit details */}
            <div className="card" style={{ padding:0, overflow:'hidden' }}>
              <div style={{ padding:'11px 16px', background:'var(--surface-alt)', fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>info</span>Exit Details
              </div>
              <div style={{ padding:'14px 16px', display:'grid', gridTemplateColumns:'1fr 1fr', gap:14, fontSize:13 }}>
                {[
                  ['Exit Type',        EXIT_TYPES[req.exit_type]||req.exit_type],
                  ['Submitted',        fmtD(req.resignation_date)],
                  ['Notice Period',    `${req.notice_period_days} days`],
                  ['Last Working Day', fmtD(req.last_working_day)],
                ].map(([label, val]) => (
                  <div key={label}>
                    <div style={{ color:'var(--text-muted)', fontSize:11, fontWeight:600, textTransform:'uppercase' }}>{label}</div>
                    <div style={{ fontWeight:600, marginTop:2 }}>{val}</div>
                  </div>
                ))}
                {req.reason && (
                  <div style={{ gridColumn:'1/-1' }}>
                    <div style={{ color:'var(--text-muted)', fontSize:11, fontWeight:600, textTransform:'uppercase' }}>Reason</div>
                    <div style={{ marginTop:2, color:'var(--text-secondary)', fontStyle:'italic' }}>{req.reason}</div>
                  </div>
                )}
              </div>
            </div>

            {/* Approval chain */}
            <div className="card" style={{ padding:0, overflow:'hidden' }}>
              <div style={{ padding:'11px 16px', background:'var(--surface-alt)', fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>how_to_reg</span>Approval Chain
              </div>
              <div style={{ padding:'12px 16px', display:'flex', flexDirection:'column', gap:0 }}>
                {[
                  { label:'Manager',  at: req.manager_approved_at, remarks: req.manager_remarks, done: !!req.manager_approved_at, rejected: req.status==='rejected' && !req.manager_approved_at },
                  { label:'HR / Admin', at: req.approved_at,       remarks: req.remarks,         done: !!req.approved_at,         rejected: req.status==='rejected' && !!req.manager_approved_at },
                ].map((step,i) => (
                  <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 0', borderBottom: i===0 ? '1px solid var(--border)' : 'none' }}>
                    <div style={{ width:28, height:28, borderRadius:'50%', background: step.done ? '#dcfce7' : step.rejected ? '#fee2e2' : 'var(--surface-alt)', border:`2px solid ${step.done?'#10b981':step.rejected?'#dc2626':'var(--border)'}`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:2 }}>
                      <span className="material-icons" style={{ fontSize:14, color: step.done?'#10b981':step.rejected?'#dc2626':'var(--text-muted)' }}>
                        {step.done?'check':step.rejected?'close':'pending'}
                      </span>
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontWeight:600, fontSize:13 }}>{step.label}</div>
                      {step.done && <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>{fmtD(step.at)}</div>}
                      {step.rejected && <div style={{ fontSize:11, color:'#dc2626', marginTop:1 }}>Rejected</div>}
                      {!step.done && !step.rejected && <div style={{ fontSize:11, color:'#b45309', marginTop:1 }}>Awaiting approval</div>}
                      {step.remarks && <div style={{ fontSize:11, color:'var(--text-secondary)', marginTop:3, fontStyle:'italic' }}>{step.remarks}</div>}
                    </div>
                  </div>
                ))}

                {/* Manager actions (for managers/HR) */}
                {isHR && (req.status === 'pending' || req.status === 'manager_approved') && rejecting && (
                  <div style={{ display:'flex', flexDirection:'column', gap:8, paddingTop:10 }}>
                    <label className="form-label" htmlFor="exit-reject-reason" style={{ marginBottom:0 }}>
                      Reason for rejection {rejecting === 'manager' ? '(manager step)' : '(HR step)'} — optional
                    </label>
                    <textarea id="exit-reject-reason" className="form-textarea" rows={2} value={rejectReason}
                      onChange={e=>setRejectReason(e.target.value)} placeholder="Shared with the employee…" autoFocus/>
                    <div style={{ display:'flex', gap:8 }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => { setRejecting(null); setRejectReason('') }} disabled={saving.reject||saving.hreject}>Cancel</button>
                      <button className="btn btn-danger btn-sm" onClick={submitReject} disabled={saving.reject||saving.hreject}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>close</span>
                        {saving.reject||saving.hreject ? 'Rejecting…' : 'Confirm Reject'}
                      </button>
                    </div>
                  </div>
                )}
                {isHR && req.status === 'pending' && !rejecting && (
                  <div style={{ display:'flex', gap:8, paddingTop:10 }}>
                    <button className="btn btn-secondary btn-sm" style={{ color:'var(--danger)', borderColor:'var(--danger)' }}
                      onClick={() => setRejecting('manager')} disabled={anySaving}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>thumb_down</span>Reject
                    </button>
                    <button className="btn btn-primary btn-sm"
                      onClick={() => act('mapprove', () => managerApproveExit(req.id, { approved:true }))} disabled={anySaving}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>thumb_up</span>Approve (as Manager)
                    </button>
                  </div>
                )}
                {isHR && req.status === 'manager_approved' && !rejecting && (
                  <div style={{ display:'flex', gap:8, paddingTop:10 }}>
                    <button className="btn btn-secondary btn-sm" style={{ color:'var(--danger)', borderColor:'var(--danger)' }}
                      onClick={() => setRejecting('hr')} disabled={anySaving}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>close</span>Reject
                    </button>
                    <button className="btn btn-primary btn-sm"
                      onClick={() => act('happrove', () => updateExitRequest(req.id, { status:'approved' }))} disabled={anySaving}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>verified_user</span>Confirm Exit & Start Notice
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Clearance checklist */}
            <div className="card" style={{ padding:0, overflow:'hidden' }}>
              <div style={{ padding:'11px 16px', background:'var(--surface-alt)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <div style={{ fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>checklist</span>Exit Clearance (No-Dues)
                </div>
                <div style={{ fontSize:12, fontWeight:600, color: allClear?'#166534':'var(--text-muted)' }}>
                  {req.clearance_summary?.cleared ?? 0}/{req.clearance_summary?.total ?? 0} cleared
                  {allClear && <span className="material-icons" style={{ fontSize:14, marginLeft:4, verticalAlign:'middle' }}>check_circle</span>}
                </div>
              </div>
              <div style={{ padding:'12px 16px', display:'flex', flexDirection:'column', gap:12 }}>
                {deptOrder.map(dept => {
                  const items = byDept[dept]||[]
                  if (!items.length) return null
                  const dc = DEPT_CLR[dept]||{color:'#5b58e8',bg:'#ede9fe'}
                  const allDone = items.every(c=>c.status!=='pending')
                  return (
                    <div key={dept}>
                      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                        <div style={{ width:6, height:6, borderRadius:'50%', background: allDone?'#10b981':dc.color }}/>
                        <span style={{ fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.05em', color:dc.color }}>
                          {DEPT[dept]} — {items.filter(c=>c.status!=='pending').length}/{items.length}
                        </span>
                      </div>
                      <div style={{ paddingLeft:14, display:'flex', flexDirection:'column', gap:4 }}>
                        {items.map(c => (
                          <div key={c.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'7px 10px', borderRadius:8, background:c.status!=='pending'?'rgba(22,163,74,0.05)':'var(--surface-alt)' }}>
                            <button type="button" role="checkbox" aria-checked={c.status!=='pending'} aria-label={c.item_name}
                              disabled={!isHR||saving[c.id]} onClick={() => act(c.id, () => updateClearance(c.id, { status:c.status!=='pending'?'pending':'cleared' }))}
                              style={{ width:18, height:18, padding:0, borderRadius:4, flexShrink:0, border:`2px solid ${c.status!=='pending'?'var(--success)':'var(--border-strong)'}`, background:c.status!=='pending'?'var(--success)':'var(--surface)', cursor:isHR?'pointer':'default', display:'flex', alignItems:'center', justifyContent:'center' }}>
                              {c.status!=='pending' && <span className="material-icons" aria-hidden="true" style={{ fontSize:12, color:'#fff' }}>check</span>}
                            </button>
                            <span style={{ fontSize:13, flex:1, color:c.status!=='pending'?'var(--text-muted)':'var(--text-primary)', textDecoration:c.status!=='pending'?'line-through':'none' }}>
                              {c.item_name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Devices to Return */}
            {isHR && devicesErr && (
              <div role="alert" style={{ fontSize:12, color:'var(--danger)', display:'flex', alignItems:'center', gap:6 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>error_outline</span>
                Couldn't check allocated devices for this employee. Verify in the Devices section before completing FnF.
              </div>
            )}
            {isHR && empDevices.length > 0 && (
              <div className="card" style={{ padding:0, overflow:'hidden' }}>
                <div style={{ padding:'11px 16px', background:'var(--surface-alt)', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                  <div style={{ fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                    <span className="material-icons" style={{ fontSize:16, color:'#5b58e8' }}>devices</span>
                    Devices to Return
                  </div>
                  <span style={{ padding:'2px 9px', borderRadius:20, fontSize:11, fontWeight:700, background:'rgba(239,68,68,.1)', color:'#dc2626' }}>{empDevices.length} pending</span>
                </div>
                <div style={{ padding:'12px 16px', display:'flex', flexDirection:'column', gap:8 }}>
                  {empDevices.map(d => (
                    <div key={d.allocation_id} style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', borderRadius:10, background:'rgba(239,68,68,.04)', border:'1px solid rgba(239,68,68,.15)' }}>
                      <div style={{ width:34, height:34, borderRadius:9, background:'rgba(91,88,232,.1)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                        <span className="material-icons" style={{ fontSize:17, color:'#5b58e8' }}>{DEVICE_ICONS[d.device_type] || 'devices'}</span>
                      </div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontWeight:600, fontSize:13, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{d.name}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                          {[d.brand, d.model_name].filter(Boolean).join(' · ')}
                          {d.serial_number && <span> · SN: {d.serial_number}</span>}
                        </div>
                      </div>
                      <span style={{ fontSize:10, fontWeight:700, padding:'3px 8px', borderRadius:10, background:'#fee2e2', color:'#dc2626', whiteSpace:'nowrap' }}>Not returned</span>
                    </div>
                  ))}
                  <div style={{ fontSize:11, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:5, paddingTop:2 }}>
                    <span className="material-icons" style={{ fontSize:13 }}>info</span>
                    Mark devices as returned in the Devices section before completing FnF.
                  </div>
                </div>
              </div>
            )}

            {/* FnF Settlement */}
            <div className="card" style={{ padding:0, overflow:'hidden' }}>
              <div style={{ padding:'11px 16px', background:'var(--surface-alt)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <div style={{ fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>account_balance_wallet</span>Full & Final Settlement
                </div>
                {req.fnf && <Badge status={req.fnf.status} map={FNF_CFG}/>}
              </div>
              <div style={{ padding:'16px 16px' }}>
                {!req.fnf ? (
                  <div style={{ textAlign:'center', padding:'18px 0' }}>
                    <span className="material-icons" style={{ fontSize:36, color:'var(--text-muted)', display:'block', marginBottom:8 }}>calculate</span>
                    <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:12 }}>FnF settlement not generated yet</div>
                    {isHR && req.status !== 'rejected' && (
                      <button className="btn btn-primary" onClick={() => setShowFnF(true)}>
                        <span className="material-icons" style={{ fontSize:16 }}>calculate</span>Generate FnF
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:10 }}>
                      {[['Total Earnings','total_earnings','#166534','#dcfce7'],['Deductions','total_deductions','#dc2626','#fee2e2'],['Net Payable','net_payable','#3431cc','#ede9fe']].map(([label,field,color,bg]) => (
                        <div key={label} style={{ background:bg, borderRadius:10, padding:'10px 12px', textAlign:'center' }}>
                          <div style={{ fontSize:10, color, fontWeight:600 }}>{label}</div>
                          <div style={{ fontSize:16, fontWeight:800, color, marginTop:2 }}>{fmt(req.fnf[field])}</div>
                        </div>
                      ))}
                    </div>

                    {/* Breakdown */}
                    {[['Salary Earned','salary_earned'],['Leave Encashment','leave_encashment'],['Gratuity','gratuity'],['Bonus','bonus_payable']].filter(([,f])=>req.fnf[f]>0).map(([label,field]) => (
                      <div key={label} style={{ display:'flex', justifyContent:'space-between', fontSize:12, color:'var(--text-secondary)', padding:'3px 0', borderBottom:'1px dashed var(--border)' }}>
                        <span>{label}</span><span style={{ fontWeight:600 }}>{fmt(req.fnf[field])}</span>
                      </div>
                    ))}

                    {req.fnf.notes && <div style={{ fontSize:12, color:'var(--text-muted)', fontStyle:'italic' }}>{req.fnf.notes}</div>}

                    {/* Approval timeline */}
                    <div style={{ display:'flex', flexDirection:'column', gap:4, fontSize:12 }}>
                      {req.fnf.generated_at && <div style={{ color:'var(--text-muted)' }}>Generated: {fmtD(req.fnf.generated_at)}</div>}
                      {req.fnf.approved_at  && <div style={{ color:'#1d4ed8' }}>HR Approved: {fmtD(req.fnf.approved_at)}</div>}
                      {req.fnf.employee_approved_at && <div style={{ color:'#166534', fontWeight:600 }}>Employee Approved: {fmtD(req.fnf.employee_approved_at)}</div>}
                      {req.fnf.paid_at      && <div style={{ color:'#3431cc', fontWeight:700 }}>Payment Processed: {fmtD(req.fnf.paid_at)}</div>}
                    </div>

                    {/* Actions */}
                    <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                      {isHR && req.fnf.status==='draft' && (
                        <>
                          <button className="btn btn-secondary btn-sm" onClick={() => setShowFnF(true)}><span className="material-icons" style={{ fontSize:14 }}>edit</span>Edit</button>
                          <button className="btn btn-primary btn-sm" onClick={() => act('fnf_approve', () => updateFnFStatus(req.fnf.id,'approved'))} disabled={anySaving}>
                            <span className="material-icons" style={{ fontSize:14 }}>thumb_up</span>HR Approve
                          </button>
                        </>
                      )}
                      {canApproveFnF && (
                        <button className="btn btn-primary btn-sm" style={{ background:'#166534' }} onClick={() => act('emp_approve', () => updateFnFStatus(req.fnf.id,'employee_approved'))} disabled={saving.emp_approve}>
                          <span className="material-icons" style={{ fontSize:14 }}>how_to_reg</span>I Accept This Settlement
                        </button>
                      )}
                      {isHR && req.fnf.status==='employee_approved' && (
                        <button className="btn btn-primary btn-sm" style={{ background:'#166534' }} disabled={anySaving}
                          onClick={() => confirmAct('mark_paid', {
                            title: 'Mark settlement as paid?',
                            message: `Confirm that ${fmt(req.fnf.net_payable)} has been paid to ${req.employee_name || 'the employee'}. This closes the settlement and cannot be undone.`,
                            confirmLabel: 'Mark as paid',
                          }, () => updateFnFStatus(req.fnf.id,'paid'))}>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>payments</span>{saving.mark_paid ? 'Saving…' : 'Mark Payment Done'}
                        </button>
                      )}
                      {req.fnf.status==='paid' && (
                        <div style={{ display:'flex', alignItems:'center', gap:6, color:'#166534', fontWeight:600, fontSize:13 }}>
                          <span className="material-icons" style={{ fontSize:16 }}>check_circle</span>Payment completed — settlement closed
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Exit Documents */}
            {docsAvail && (
              <div className="card" style={{ padding:0, overflow:'hidden' }}>
                <div style={{ padding:'11px 16px', background:'var(--surface-alt)', fontWeight:700, fontSize:13, display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>file_download</span>Exit Documents
                </div>
                <div style={{ padding:'14px 16px', display:'flex', gap:10, flexWrap:'wrap' }}>
                  {[
                    { type:'relieving',  label:'Relieving Letter',       icon:'task' },
                    { type:'experience', label:'Experience Certificate',  icon:'workspace_premium' },
                  ].map(doc => (
                    <button key={doc.type} className="btn btn-secondary" style={{ gap:8, fontSize:13 }}
                      onClick={() => downloadDoc(doc)} disabled={!!downloading} aria-busy={downloading===doc.type}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)' }}>{doc.icon}</span>
                      {doc.label}
                      {downloading===doc.type
                        ? <span className="spinner" aria-hidden="true" style={{ width:13, height:13, borderWidth:2 }}/>
                        : <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>download</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Complete exit button */}
            {isHR && req.status==='approved' && req.fnf?.status==='paid' && (
              <button className="btn btn-primary" style={{ background:'#166534', alignSelf:'flex-end' }}
                disabled={anySaving}
                onClick={() => confirmAct('complete', {
                  title: 'Mark exit as complete?',
                  message: `This closes ${req.employee_name || 'the employee'}'s exit process and makes the relieving letter and experience certificate available.`,
                  confirmLabel: 'Mark complete',
                }, () => updateExitRequest(req.id,{status:'completed'}))}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>done_all</span>{saving.complete ? 'Saving…' : 'Mark Exit Complete'}
              </button>
            )}
          </div>
        </div>
      </div>

      {showFnF && (
        <FnFModal exitReq={req} onClose={() => setShowFnF(false)} onSaved={async()=>{ setShowFnF(false); await refresh(); onUpdated() }}/>
      )}
    </>
  )
}

// ── Submit Resignation Modal ──────────────────────────────────────────────────
function ResignModal({ onClose, onCreated, targetUser, isHR, currentUserId, existingRequests = [] }) {
  const [form, setForm]   = useState({ exit_type:'resignation', notice_period_days:30, reason:'', last_working_day:'' })
  const [saving, setSave] = useState(false)
  const [err, setErr]     = useState('')
  const [employees, setEmployees] = useState([])
  const [empLoading, setEmpLoading] = useState(false)
  const [empErr, setEmpErr] = useState('')
  const [employeeId, setEmployeeId] = useState(targetUser ? String(targetUser.user_id||targetUser.id) : '')
  const set = (k,v) => setForm(f=>({...f,[k]:v}))
  const needsPicker = isHR && !targetUser

  const loadEmployees = useCallback(async () => {
    setEmpLoading(true); setEmpErr('')
    try {
      const r = await getUsers()
      const list = Array.isArray(r.data) ? r.data : []
      setEmployees(list.filter(u => u.status !== 'inactive').sort((a,b) => (a.name||'').localeCompare(b.name||'')))
    } catch (e) { setEmpErr(friendlyError(e, 'Could not load employees.')) }
    finally { setEmpLoading(false) }
  }, [])

  useEffect(() => { if (needsPicker) loadEmployees() }, [needsPicker, loadEmployees])

  // Employees who already have an open exit request can't get a second one (backend rejects it).
  const activeUserIds = new Set(existingRequests.filter(r => ACTIVE_STATUSES.includes(r.status)).map(r => r.user_id))

  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  const submit = async () => {
    if (saving) return
    if (needsPicker && !employeeId) { setErr('Please select the employee'); return }
    if (!form.reason.trim()) { setErr('Please provide a reason'); return }
    setSave(true); setErr('')
    try {
      const uid = targetUser ? (targetUser.user_id||targetUser.id) : (needsPicker ? Number(employeeId) : null)
      const payload = { ...form, ...(uid ? { user_id: uid } : {}) }
      await createExitRequest(payload)
      onCreated()
    } catch(e) { setErr(friendlyError(e, 'Failed to submit')) }
    finally { setSave(false) }
  }

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="resign-modal-title" style={{ width:480, borderRadius:16 }} onClick={e=>e.stopPropagation()}>
        <div className="modal-header">
          <span className="material-icons" aria-hidden="true" style={{ color:'var(--danger)', fontSize:20 }}>exit_to_app</span>
          <div className="modal-title" id="resign-modal-title">{isHR?'Initiate Exit Process':'Submit Resignation'}</div>
          <button className="modal-close" onClick={close} disabled={saving} aria-label="Close"><span className="material-icons" aria-hidden="true">close</span></button>
        </div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {err && <div role="alert" style={{ background:'var(--danger-bg)', color:'var(--danger)', padding:'8px 12px', borderRadius:8, fontSize:13 }}>{err}</div>}
          <div style={{ background:'var(--accent-light)', border:'1px solid var(--border)', borderRadius:10, padding:'10px 14px', fontSize:12, color:'var(--text-secondary)', display:'flex', gap:8 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)', flexShrink:0 }}>info</span>
            {isHR
              ? "The exit request will be sent to the employee's reporting manager for approval. Once approved, HR confirms the exit and the employee's notice period begins."
              : 'Your resignation will be sent to your reporting manager for approval. Once approved, HR will confirm the exit and your notice period will begin.'}
          </div>
          {needsPicker && (
            <div className="form-group">
              <label className="form-label" htmlFor="exit-employee">Employee <span style={{ color:'var(--danger)' }}>*</span></label>
              {empErr ? (
                <div role="alert" style={{ display:'flex', alignItems:'center', gap:8, fontSize:13, color:'var(--danger)' }}>
                  {empErr}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={loadEmployees}>Retry</button>
                </div>
              ) : (
                <select id="exit-employee" className="form-select" value={employeeId} onChange={e=>setEmployeeId(e.target.value)} disabled={empLoading}>
                  <option value="">{empLoading ? 'Loading employees…' : 'Select employee…'}</option>
                  {employees.map(u => (
                    <option key={u.id} value={u.id} disabled={activeUserIds.has(u.id)}>
                      {u.name || u.email}{u.employee_id ? ` (${u.employee_id})` : ''}{u.id === currentUserId ? ' — you' : ''}{activeUserIds.has(u.id) ? ' — exit in progress' : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="exit-type">Exit Type</label>
            <select id="exit-type" className="form-select" value={form.exit_type} onChange={e=>set('exit_type',e.target.value)}>
              {Object.entries(EXIT_TYPES).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="exit-notice">Notice Period (days)</label>
            <input id="exit-notice" className="form-input" type="number" min="0" value={form.notice_period_days} onChange={e=>set('notice_period_days',parseInt(e.target.value)||0)}/>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="exit-lwd">Proposed Last Working Day</label>
            <input id="exit-lwd" className="form-input" type="date" value={form.last_working_day} onChange={e=>set('last_working_day',e.target.value)}/>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="exit-reason">Reason <span style={{ color:'var(--danger)' }}>*</span></label>
            <textarea id="exit-reason" className="form-textarea" rows={3} placeholder={isHR ? 'Reason for the exit…' : 'Please state your reason for leaving…'} value={form.reason} onChange={e=>set('reason',e.target.value)}/>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={close} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" style={{ background:'var(--danger)', borderColor:'var(--danger)' }} onClick={submit} disabled={saving || (needsPicker && (empLoading || !!empErr))}>
            {saving?<><span className="spinner" style={{ width:13,height:13,borderWidth:2}}/>Submitting…</>:(isHR ? 'Initiate Exit' : 'Submit Resignation')}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ExitManagement() {
  const { user }  = useAuth()
  const perms     = usePermissions()
  const isHR      = perms.isAdmin || perms.isHR || perms.isCEO

  const [requests, setRequests]   = useState([])
  const [loading, setLoading]     = useState(true)
  const [loadErr, setLoadErr]     = useState('')
  const [search, setSearch]       = useState('')
  const [filter, setFilter]       = useState('all')
  const [selected, setSelected]   = useState(null)
  const [showModal, setShowModal] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setLoadErr('')
    try {
      const r = await listExitRequests(filter==='all'?null:filter)
      const list = Array.isArray(r.data) ? r.data : []
      setRequests(list)
      // keep an open drawer's record in sync with the reloaded list
      setSelected(sel => sel ? (list.find(x => x.id === sel.id) || sel) : sel)
    }
    catch (e) { setRequests([]); setLoadErr(friendlyError(e, 'Could not load exit requests.')) }
    finally { setLoading(false) }
  }, [filter])

  useEffect(() => { load() }, [load])

  const q = search.trim().toLowerCase()
  const filtered = requests.filter(r =>
    !q || (r.employee_name||'').toLowerCase().includes(q) || String(r.employee_id||'').toLowerCase().includes(q)
  )

  // Rejected / completed requests are closed: the employee may submit a new resignation.
  const myActiveReq = !isHR && requests.find(r => r.user_id===user?.id && ACTIVE_STATUSES.includes(r.status))

  return (
    <div>
      <div className="cmd-bar">
        <span className="material-icons" style={{ color:'#dc2626', fontSize:20 }}>exit_to_app</span>
        <span style={{ fontWeight:700, fontSize:15, marginLeft:4 }}>Exit Management</span>
        <div className="cmd-separator"/>
        {isHR && (
          <div style={{ display:'flex', alignItems:'center', gap:8, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:6, padding:'4px 10px', flex:'0 0 220px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--text-muted)' }}>search</span>
            <input type="search" aria-label="Search employee" style={{ border:'none', outline:'none', fontSize:13, width:'100%', background:'transparent', color:'var(--text-primary)' }} placeholder="Search employee…" value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
        )}
        <button className="cmd-btn" onClick={load} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        {!myActiveReq && !(loading && !isHR) && (
          <button className="btn btn-primary" style={{ marginLeft:'auto', background:'var(--danger)', borderColor:'var(--danger)', fontSize:13 }} onClick={() => setShowModal(true)}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>exit_to_app</span>
            {isHR?'Initiate Exit':'Submit Resignation'}
          </button>
        )}
      </div>

      <div className="page-content">
        {isHR && (
          <div style={{ display:'flex', gap:4, marginBottom:20 }}>
            {['all','pending','manager_approved','approved','completed','rejected'].map(s => (
              <button key={s} onClick={() => setFilter(s)} aria-pressed={filter===s} style={{ padding:'6px 14px', borderRadius:8, border:'none', cursor:'pointer', fontSize:12, fontWeight:filter===s?700:400, textTransform:'capitalize', background:filter===s?'var(--accent-light)':'transparent', color:filter===s?'var(--accent)':'var(--text-muted)' }}>
                {s==='all'?'All':s.replace('_',' ')}
              </button>
            ))}
          </div>
        )}

        {/* Employee own status */}
        {!isHR && myActiveReq && (
          <div className="card" style={{ padding:'20px 24px', marginBottom:20, background:'var(--warning-bg)', border:'1px solid var(--border)' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
              <div>
                <div style={{ fontWeight:700, fontSize:16, marginBottom:6 }}>Your Resignation Request</div>
                <div style={{ fontSize:13, color:'var(--text-secondary)', marginBottom:10 }}>
                  Submitted {fmtD(myActiveReq.resignation_date)} · LWD: {fmtD(myActiveReq.last_working_day)}
                </div>
                <Badge status={myActiveReq.status} map={STATUS_CFG}/>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelected(myActiveReq)}>View Details</button>
            </div>
          </div>
        )}

        {loading ? <div className="loading-spinner"><div className="spinner"/></div>
        : loadErr ? (
          <div className="empty-state" role="alert" style={{ marginTop:60 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:48, color:'var(--danger)', display:'block', marginBottom:12 }}>error_outline</span>
            <div style={{ fontWeight:600, marginBottom:6 }}>Couldn't load exit requests</div>
            <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:14 }}>{loadErr}</div>
            <button className="btn btn-secondary btn-sm" onClick={load}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>refresh</span>Retry
            </button>
          </div>
        )
        : filtered.length===0 ? (
          <div className="empty-state" style={{ marginTop:60 }}>
            <span className="material-icons" style={{ fontSize:48, color:'var(--text-muted)', display:'block', marginBottom:12 }}>exit_to_app</span>
            <div style={{ fontWeight:600, marginBottom:6 }}>No exit requests</div>
            <div style={{ fontSize:13, color:'var(--text-muted)' }}>{q ? 'No requests match your search.' : isHR?'No employees have initiated exit yet.':'No active resignation request.'}</div>
          </div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr><th>Employee</th><th>Type</th><th>LWD</th><th>Notice Left</th><th>Clearance</th><th>FnF</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {filtered.map(r => {
                  const cs = r.clearance_summary||{}
                  const allC = cs.cleared===cs.total && cs.total>0
                  return (
                    <tr key={r.id}>
                      <td>
                        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                          <Avi name={r.employee_name} size={32}/>
                          <div>
                            <div style={{ fontWeight:600, fontSize:13 }}>{r.employee_name}</div>
                            <div style={{ fontSize:11, color:'var(--text-muted)' }}>{r.employee_id}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ fontSize:12, color:'var(--text-secondary)' }}>{EXIT_TYPES[r.exit_type]||r.exit_type}</td>
                      <td style={{ fontSize:12, fontWeight:600 }}>{fmtD(r.last_working_day)}</td>
                      <td>
                        {r.notice_days_left!=null
                          ? <span style={{ fontSize:13, fontWeight:700, color:r.notice_days_left===0?'#10b981':'#3431cc' }}>{r.notice_days_left===0?'Done':`${r.notice_days_left}d`}</span>
                          : <span style={{ color:'var(--text-muted)', fontSize:12 }}>—</span>
                        }
                      </td>
                      <td>
                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                          <div style={{ flex:1, height:6, borderRadius:3, background:'var(--surface-alt)', overflow:'hidden', minWidth:50 }}>
                            <div style={{ height:'100%', borderRadius:3, background:allC?'#10b981':'#3431cc', width:cs.total?`${(cs.cleared/cs.total)*100}%`:'0%', transition:'width 0.3s' }}/>
                          </div>
                          <span style={{ fontSize:11, fontWeight:600, color:allC?'#10b981':'var(--text-muted)' }}>{cs.cleared ?? 0}/{cs.total ?? 0}</span>
                        </div>
                      </td>
                      <td>{r.fnf?<Badge status={r.fnf.status} map={FNF_CFG}/>:<span style={{ fontSize:11, color:'var(--text-muted)' }}>—</span>}</td>
                      <td><Badge status={r.status} map={STATUS_CFG}/></td>
                      <td>
                        <button className="btn btn-secondary btn-sm" onClick={() => setSelected(r)}>
                          <span className="material-icons" style={{ fontSize:14 }}>open_in_new</span>Open
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <ExitDetailDrawer
          exitReq={selected} onClose={() => setSelected(null)}
          onUpdated={() => { load() }}
          isHR={isHR} currentUserId={user?.id}
        />
      )}

      {showModal && (
        <ResignModal onClose={() => setShowModal(false)} onCreated={() => { setShowModal(false); load() }} isHR={isHR}
          currentUserId={user?.id} existingRequests={filter === 'all' ? requests : []}/>
      )}
    </div>
  )
}
