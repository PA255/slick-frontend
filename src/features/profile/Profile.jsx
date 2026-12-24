import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import AvatarFill from '../../components/AvatarFill'
import { getProfile, uploadProfilePicture, submitChangeRequest, cancelChangeRequest } from './api'
import { useAuth } from '../../context/AuthContext'
import { useConfirm } from '../../context/ConfirmContext'
import { financialYearLabel } from '../../lib/dates'
import { listExitRequests, createExitRequest, downloadExitDoc } from '../exit/api'
import { getMyDevices, getMyDeviceHistory } from '../devices/api'
import { client, getHeaders, friendlyError } from '../../lib/axios'
const getMyTeam = () => client.get('/users/my-team', { headers: getHeaders() })

const STATUS_CFG = {
  pending:          { label:'Pending Manager',  color:'var(--warning)', bg:'var(--warning-bg)', icon:'hourglass_top' },
  manager_approved: { label:'Pending HR',       color:'var(--info)',    bg:'var(--info-bg)',    icon:'supervisor_account' },
  approved:         { label:'Notice Period',    color:'var(--success)', bg:'var(--success-bg)', icon:'hourglass_top' },
  completed:        { label:'Completed',        color:'var(--accent)',  bg:'var(--accent-light)', icon:'check_circle' },
  rejected:         { label:'Rejected',         color:'var(--danger)',  bg:'var(--danger-bg)',  icon:'cancel' },
}

const ROLE_COLORS_P = { admin:'#10b981', ceo:'#8b5cf6', manager:'#f59e0b', hr:'#ec4899', member:'#5b58e8' }

function Avi({ name, size=32, color }) {
  const initials = (name||'?').split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()
  const bg = color || 'var(--accent)'
  return (
    <div aria-hidden="true" style={{ width:size, height:size, borderRadius:'50%', background:bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, fontSize:size*0.35, fontWeight:700, color:'white' }}>
      {initials}
    </div>
  )
}

function MyTeamSection() {
  const [tree, setTree] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getMyTeam()
      .then(r => setTree(r.data || null))
      .catch(() => setTree(null))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return null
  if (!tree) return null

  const chain   = tree.reporting_chain || []
  const reports = tree.direct_reports  || []
  const peers   = tree.peers           || []
  if (chain.length === 0 && reports.length === 0 && peers.length === 0) return null

  const SectionLabel = ({ children, count }) => (
    <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:8, display:'flex', alignItems:'center', gap:6 }}>
      {children}
      {count != null && <span style={{ background:'rgba(91,88,232,.1)', color:'#5b58e8', padding:'1px 7px', borderRadius:10 }}>{count}</span>}
    </div>
  )

  const PersonRow = ({ p, accent }) => (
    <div style={{ display:'flex', alignItems:'center', gap:9, padding:'8px 11px', borderRadius:10, background: accent ? 'rgba(91,88,232,.05)' : 'var(--surface-alt)', border: `1px solid ${accent ? 'rgba(91,88,232,.18)' : 'var(--border)'}` }}>
      <Avi name={p.name} size={30} color={ROLE_COLORS_P[p.role]} />
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontWeight:700, fontSize:12, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.name}</div>
        <div style={{ fontSize:10, color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.designation || p.role}{p.department ? ` · ${p.department}` : ''}</div>
      </div>
    </div>
  )

  return (
    <div className="card">
      <div className="card-header">
        <span className="material-icons" style={{ color:'#5b58e8' }}>account_tree</span>
        <span className="card-title">My Reporting Structure</span>
      </div>

      <div style={{ padding:'0 16px 16px', display:'flex', flexDirection:'column', gap:14 }}>

        {/* ── Manager chain ── */}
        {chain.length > 0 && (
          <div>
            <SectionLabel>I Report To</SectionLabel>
            <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
              {chain.map((mgr, i) => (
                <div key={mgr.id} style={{ display:'flex', alignItems:'center', gap:10, paddingLeft: i * 14 }}>
                  {i > 0 && <div style={{ width:2, height:14, background:'var(--border)', borderRadius:2, marginLeft:-7, marginRight:3, flexShrink:0 }} />}
                  <div style={{ display:'flex', alignItems:'center', gap:9, padding:'8px 12px', borderRadius:10, background:'var(--surface-alt)', border:'1px solid var(--border)', flex:1 }}>
                    <Avi name={mgr.name} size={32} color={ROLE_COLORS_P[mgr.role]} />
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{mgr.name}</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                        {mgr.designation || mgr.role}{mgr.department && <span> · {mgr.department}</span>}
                      </div>
                    </div>
                    <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:10, background: i===0 ? 'rgba(245,158,11,.12)' : 'rgba(91,88,232,.1)', color: i===0 ? '#b45309' : '#5b58e8', whiteSpace:'nowrap', flexShrink:0 }}>
                      {i === 0 ? 'Manager' : 'Skip Level'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Peers ── */}
        {peers.length > 0 && (
          <div>
            <SectionLabel count={peers.length}>Peers</SectionLabel>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:7 }}>
              {peers.map(p => <PersonRow key={p.id} p={p} />)}
            </div>
          </div>
        )}

        {/* ── Direct reports ── */}
        {reports.length > 0 && (
          <div>
            <SectionLabel count={reports.length}>My Team</SectionLabel>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:7 }}>
              {reports.map(r => <PersonRow key={r.id} p={r} accent />)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const DEVICE_TYPE_ICONS = { laptop:'laptop', phone:'smartphone', tablet:'tablet', monitor:'desktop_windows', keyboard:'keyboard', mouse:'mouse', headset:'headset', charger:'bolt', other:'devices' }

function MyDevicesSection() {
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getMyDevices()
      .then(r => setDevices(Array.isArray(r.data) ? r.data : []))
      .catch(() => setDevices([]))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return null
  if (devices.length === 0) return null

  const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'

  return (
    <div className="card">
      <div className="card-header">
        <span className="material-icons" style={{ color:'#5b58e8' }}>devices</span>
        <span className="card-title">My Devices</span>
        <span style={{ marginLeft:'auto', padding:'2px 9px', borderRadius:20, fontSize:11, fontWeight:700, background:'rgba(91,88,232,.1)', color:'#5b58e8' }}>{devices.length}</span>
      </div>
      <div style={{ padding:'0 16px 14px', display:'flex', flexDirection:'column', gap:10 }}>
        {devices.map(d => (
          <div key={d.allocation_id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 12px', borderRadius:10, background:'var(--surface-alt)', border:'1px solid var(--border)' }}>
            <div style={{ width:38, height:38, borderRadius:10, background:'rgba(91,88,232,.1)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:20, color:'#5b58e8' }}>{DEVICE_TYPE_ICONS[d.device_type] || 'devices'}</span>
            </div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{d.name}</div>
              <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                {[d.brand, d.model_name].filter(Boolean).join(' · ')}
                {d.serial_number && <span> · SN: {d.serial_number}</span>}
              </div>
            </div>
            <div style={{ textAlign:'right', flexShrink:0 }}>
              {d.allocated_date && <div style={{ fontSize:11, color:'var(--text-muted)' }}>Since {fmtD(d.allocated_date)}</div>}
              {d.condition_at_allocation && (
                <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:10, background:'rgba(16,185,129,.1)', color:'#059669', textTransform:'capitalize' }}>{d.condition_at_allocation}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function MyDeviceDiarySection() {
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getMyDeviceHistory()
      .then(r => setHistory(Array.isArray(r.data) ? r.data : []))
      .catch(() => setHistory([]))
      .finally(() => setLoading(false))
  }, [])

  const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'

  if (loading) return (
    <div style={{ display:'flex', justifyContent:'center', padding:48 }}>
      <div className="spinner" style={{ width:24, height:24, borderWidth:2 }}/>
    </div>
  )

  if (history.length === 0) return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center', gap:14, padding:'60px 24px' }}>
      <div style={{ width:64, height:64, borderRadius:18, background:'rgba(91,88,232,.08)', border:'1.5px dashed rgba(91,88,232,.3)', display:'flex', alignItems:'center', justifyContent:'center' }}>
        <span className="material-icons" style={{ fontSize:30, color:'#5b58e8' }}>devices</span>
      </div>
      <div style={{ fontWeight:700, fontSize:15, color:'var(--text-primary)' }}>No devices assigned yet</div>
      <div style={{ fontSize:13, color:'var(--text-muted)', maxWidth:320, lineHeight:1.6 }}>Your device assignment history will appear here once a device is allocated to you.</div>
    </div>
  )

  const active  = history.filter(d => d.active)
  const past    = history.filter(d => !d.active)

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:24, maxWidth:860, margin:'0 auto' }}>

      {active.length > 0 && (
        <div>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom:12 }}>
            Currently Assigned <span style={{ background:'rgba(16,185,129,.12)', color:'#059669', padding:'2px 8px', borderRadius:10, marginLeft:6 }}>{active.length}</span>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {active.map(d => <DeviceDiaryRow key={d.allocation_id} d={d} fmtD={fmtD} />)}
          </div>
        </div>
      )}

      {past.length > 0 && (
        <div>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom:12 }}>
            Past Assignments <span style={{ background:'rgba(91,88,232,.1)', color:'#5b58e8', padding:'2px 8px', borderRadius:10, marginLeft:6 }}>{past.length}</span>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {past.map(d => <DeviceDiaryRow key={d.allocation_id} d={d} fmtD={fmtD} />)}
          </div>
        </div>
      )}
    </div>
  )
}

function DeviceDiaryRow({ d, fmtD }) {
  const typeIcon = { laptop:'laptop', phone:'smartphone', tablet:'tablet', monitor:'desktop_windows', keyboard:'keyboard', mouse:'mouse', headset:'headset', charger:'bolt', other:'devices' }
  const condColor = c => ({ good:'#059669', excellent:'#059669', fair:'#d97706', poor:'#dc2626' })[c] || '#6b7280'
  const condBg    = c => ({ good:'rgba(5,150,105,.1)', excellent:'rgba(5,150,105,.1)', fair:'rgba(217,119,6,.1)', poor:'rgba(220,38,38,.1)' })[c] || 'rgba(107,114,128,.1)'

  return (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 16px', borderRadius:14, background:'var(--surface)', border:`1.5px solid ${d.active ? 'rgba(16,185,129,.3)' : 'var(--border)'}`, position:'relative', overflow:'hidden' }}>
      {d.active && <div style={{ position:'absolute', left:0, top:0, bottom:0, width:4, background:'#10b981', borderRadius:'14px 0 0 14px' }}/>}
      <div style={{ width:44, height:44, borderRadius:12, background: d.active ? 'rgba(16,185,129,.1)' : 'rgba(91,88,232,.08)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
        <span className="material-icons" style={{ fontSize:22, color: d.active ? '#10b981' : '#5b58e8' }}>{typeIcon[d.device_type] || 'devices'}</span>
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
          <span style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)' }}>{d.name}</span>
          {d.active
            ? <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:20, background:'rgba(16,185,129,.12)', color:'#059669' }}>Active</span>
            : <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:20, background:'rgba(107,114,128,.1)', color:'#6b7280' }}>Returned</span>
          }
        </div>
        <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>
          {[d.brand, d.model_name].filter(Boolean).join(' · ')}
          {d.serial_number && <span> · SN: {d.serial_number}</span>}
        </div>
        <div style={{ display:'flex', gap:14, marginTop:5, flexWrap:'wrap' }}>
          <span style={{ fontSize:11, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:4 }}>
            <span className="material-icons" style={{ fontSize:13 }}>login</span>Assigned {fmtD(d.allocated_date)}
          </span>
          {!d.active && d.returned_date && (
            <span style={{ fontSize:11, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:4 }}>
              <span className="material-icons" style={{ fontSize:13 }}>logout</span>Returned {fmtD(d.returned_date)}
            </span>
          )}
        </div>
      </div>
      <div style={{ display:'flex', flexDirection:'column', gap:5, alignItems:'flex-end', flexShrink:0 }}>
        {d.condition_at_allocation && (
          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:10, background:condBg(d.condition_at_allocation), color:condColor(d.condition_at_allocation), textTransform:'capitalize' }}>
            {d.condition_at_allocation} at issue
          </span>
        )}
        {!d.active && d.condition_at_return && (
          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:10, background:condBg(d.condition_at_return), color:condColor(d.condition_at_return), textTransform:'capitalize' }}>
            {d.condition_at_return} at return
          </span>
        )}
      </div>
    </div>
  )
}

function MyFnFSection() {
  const [req, setReq]       = useState(null)
  const [loading, setLoad]  = useState(true)

  useEffect(() => {
    listExitRequests(null, true)
      .then(r => { const rows = Array.isArray(r.data) ? r.data : []; setReq(rows[0] || null) })
      .catch(() => setReq(null))
      .finally(() => setLoad(false))
  }, [])

  const fmt  = v => v != null ? `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 })}` : '—'
  const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'

  if (loading) return (
    <div style={{ display:'flex', justifyContent:'center', padding:48 }}>
      <div className="spinner" style={{ width:24, height:24, borderWidth:2 }}/>
    </div>
  )

  if (!req) return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center', gap:14, padding:'60px 24px' }}>
      <div style={{ width:64, height:64, borderRadius:18, background:'rgba(220,38,38,.07)', border:'1.5px dashed rgba(220,38,38,.3)', display:'flex', alignItems:'center', justifyContent:'center' }}>
        <span className="material-icons" style={{ fontSize:30, color:'#dc2626' }}>account_balance_wallet</span>
      </div>
      <div style={{ fontWeight:700, fontSize:15, color:'var(--text-primary)' }}>No FnF settlement yet</div>
      <div style={{ fontSize:13, color:'var(--text-muted)', maxWidth:340, lineHeight:1.6 }}>Full & Final settlement details will appear here once your exit process begins and HR generates the settlement.</div>
      <Link to="/app/exit" style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'9px 20px', borderRadius:10, border:'1px solid rgba(220,38,38,.3)', background:'rgba(220,38,38,.06)', color:'var(--danger)', fontWeight:600, fontSize:13, textDecoration:'none', marginTop:4 }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>exit_to_app</span>Go to Exit Management
      </Link>
    </div>
  )

  const fnf = req.fnf
  const STATUS_STYLE = {
    pending:           { label:'Pending Generation',  color:'var(--warning)', bg:'var(--warning-bg)' },
    generated:         { label:'Awaiting Approval',   color:'var(--info)',    bg:'var(--info-bg)' },
    approved:          { label:'Awaiting Your Review',color:'var(--accent)',  bg:'var(--accent-light)' },
    employee_approved: { label:'Approved — Processing',color:'var(--success)',bg:'var(--success-bg)' },
    paid:              { label:'Paid',                color:'var(--success)', bg:'var(--success-bg)' },
  }
  const sty = fnf ? (STATUS_STYLE[fnf.status] || STATUS_STYLE.pending) : null

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20, maxWidth:860, margin:'0 auto' }}>

      {/* Header row */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
        <div>
          <div style={{ fontWeight:800, fontSize:16, color:'var(--text-primary)' }}>Full & Final Settlement</div>
          <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>
            Exit type: <strong style={{ textTransform:'capitalize' }}>{req.exit_type?.replace('_',' ')}</strong>
            {req.last_working_day && <> · Last day: <strong>{fmtD(req.last_working_day)}</strong></>}
          </div>
        </div>
        {fnf && sty && (
          <span style={{ fontSize:12, fontWeight:700, padding:'5px 14px', borderRadius:20, background:sty.bg, color:sty.color }}>{sty.label}</span>
        )}
      </div>

      {!fnf ? (
        /* FnF not yet generated */
        <div style={{ padding:'32px 20px', borderRadius:16, border:'1px dashed var(--border)', background:'var(--surface-alt)', display:'flex', flexDirection:'column', alignItems:'center', gap:10, textAlign:'center' }}>
          <span className="material-icons" style={{ fontSize:32, color:'var(--text-muted)' }}>pending_actions</span>
          <div style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)' }}>Settlement not generated yet</div>
          <div style={{ fontSize:12, color:'var(--text-muted)', maxWidth:340, lineHeight:1.6 }}>
            Your exit request is <strong style={{ textTransform:'capitalize' }}>{req.status?.replace('_',' ')}</strong>. HR will generate the FnF settlement once your exit is confirmed.
          </div>
          <Link to="/app/exit" style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:6, fontSize:12, fontWeight:600, color:'var(--accent)', textDecoration:'none' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>arrow_forward</span>View exit details
          </Link>
        </div>
      ) : (
        /* FnF breakdown */
        <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

          {/* Earnings + Deductions columns */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>

            {/* Earnings */}
            <div style={{ borderRadius:14, border:'1px solid rgba(16,185,129,.25)', background:'rgba(16,185,129,.03)', overflow:'hidden' }}>
              <div style={{ padding:'12px 16px', background:'rgba(16,185,129,.08)', borderBottom:'1px solid rgba(16,185,129,.2)', display:'flex', alignItems:'center', gap:8 }}>
                <span className="material-icons" style={{ fontSize:16, color:'#059669' }}>trending_up</span>
                <span style={{ fontWeight:700, fontSize:13, color:'#065f46' }}>Earnings</span>
              </div>
              <div style={{ padding:'10px 0' }}>
                {[
                  ['Salary Earned',      fnf.salary_earned],
                  ['Leave Encashment',   fnf.leave_encashment],
                  ['Gratuity',           fnf.gratuity],
                  ['Bonus',              fnf.bonus_payable],
                  ['Other Earnings',     fnf.other_earnings],
                ].map(([label, val]) => val != null && Number(val) > 0 ? (
                  <div key={label} style={{ display:'flex', justifyContent:'space-between', padding:'7px 16px', fontSize:13 }}>
                    <span style={{ color:'var(--text-secondary)' }}>{label}</span>
                    <span style={{ fontWeight:600, color:'var(--text-primary)' }}>{fmt(val)}</span>
                  </div>
                ) : null)}
                <div style={{ display:'flex', justifyContent:'space-between', padding:'9px 16px', borderTop:'1px solid rgba(16,185,129,.2)', marginTop:4 }}>
                  <span style={{ fontWeight:700, fontSize:13, color:'#065f46' }}>Total Earnings</span>
                  <span style={{ fontWeight:800, fontSize:14, color:'#059669' }}>{fmt(fnf.total_earnings)}</span>
                </div>
              </div>
            </div>

            {/* Deductions */}
            <div style={{ borderRadius:14, border:'1px solid rgba(220,38,38,.25)', background:'rgba(220,38,38,.02)', overflow:'hidden' }}>
              <div style={{ padding:'12px 16px', background:'rgba(220,38,38,.07)', borderBottom:'1px solid rgba(220,38,38,.18)', display:'flex', alignItems:'center', gap:8 }}>
                <span className="material-icons" style={{ fontSize:16, color:'#dc2626' }}>trending_down</span>
                <span style={{ fontWeight:700, fontSize:13, color:'#7f1d1d' }}>Deductions</span>
              </div>
              <div style={{ padding:'10px 0' }}>
                {[
                  ['Notice Period',       fnf.notice_period_deduction],
                  ['PF Deduction',        fnf.pf_deduction],
                  ['Professional Tax',    fnf.professional_tax],
                  ['Other Deductions',    fnf.other_deductions],
                ].map(([label, val]) => val != null && Number(val) > 0 ? (
                  <div key={label} style={{ display:'flex', justifyContent:'space-between', padding:'7px 16px', fontSize:13 }}>
                    <span style={{ color:'var(--text-secondary)' }}>{label}</span>
                    <span style={{ fontWeight:600, color:'var(--text-primary)' }}>{fmt(val)}</span>
                  </div>
                ) : null)}
                <div style={{ display:'flex', justifyContent:'space-between', padding:'9px 16px', borderTop:'1px solid rgba(220,38,38,.18)', marginTop:4 }}>
                  <span style={{ fontWeight:700, fontSize:13, color:'#7f1d1d' }}>Total Deductions</span>
                  <span style={{ fontWeight:800, fontSize:14, color:'#dc2626' }}>{fmt(fnf.total_deductions)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Net Payable */}
          <div style={{ borderRadius:14, background:'var(--accent)', padding:'18px 22px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <div>
              <div style={{ fontSize:11, fontWeight:700, color:'rgba(255,255,255,.65)', textTransform:'uppercase', letterSpacing:'.06em' }}>Net Payable</div>
              <div style={{ fontSize:28, fontWeight:800, color:'white', lineHeight:1.2, marginTop:2 }}>{fmt(fnf.net_payable)}</div>
              {fnf.days_worked != null && (
                <div style={{ fontSize:12, color:'rgba(255,255,255,.65)', marginTop:4 }}>{fnf.days_worked} days worked</div>
              )}
            </div>
            <div style={{ textAlign:'right' }}>
              {fnf.generated_at && <div style={{ fontSize:11, color:'rgba(255,255,255,.6)' }}>Generated {fmtD(fnf.generated_at)}</div>}
              {fnf.paid_at       && <div style={{ fontSize:11, color:'rgba(255,255,255,.6)', marginTop:3 }}>Paid {fmtD(fnf.paid_at)}</div>}
              {fnf.status === 'paid' && (
                <div style={{ display:'flex', alignItems:'center', gap:5, justifyContent:'flex-end', marginTop:6 }}>
                  <span className="material-icons" style={{ fontSize:16, color:'#4ade80' }}>check_circle</span>
                  <span style={{ fontSize:12, fontWeight:700, color:'#4ade80' }}>Settlement Paid</span>
                </div>
              )}
            </div>
          </div>

          {/* Notes */}
          {fnf.notes && (
            <div style={{ padding:'12px 16px', borderRadius:12, background:'var(--surface-alt)', border:'1px solid var(--border)', fontSize:12, color:'var(--text-secondary)', display:'flex', gap:9 }}>
              <span className="material-icons" style={{ fontSize:15, color:'var(--text-muted)', flexShrink:0, marginTop:1 }}>notes</span>
              <span>{fnf.notes}</span>
            </div>
          )}

          {/* Timeline */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(180px,1fr))', gap:10 }}>
            {[
              { label:'Generated',           date:fnf.generated_at,         icon:'description',   color:'#5b58e8' },
              { label:'HR Approved',          date:fnf.approved_at,          icon:'verified_user', color:'#059669' },
              { label:'Employee Accepted',    date:fnf.employee_approved_at, icon:'how_to_reg',    color:'#d97706' },
              { label:'Payment Released',     date:fnf.paid_at,              icon:'payments',      color:'#dc2626' },
            ].filter(s => s.date).map(s => (
              <div key={s.label} style={{ padding:'10px 14px', borderRadius:12, background:'var(--surface-alt)', border:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:30, height:30, borderRadius:8, background:`${s.color}18`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  <span className="material-icons" style={{ fontSize:15, color:s.color }}>{s.icon}</span>
                </div>
                <div>
                  <div style={{ fontSize:10, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{s.label}</div>
                  <div style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)', marginTop:1 }}>{fmtD(s.date)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function MyExitSection() {
  const confirm = useConfirm()
  const [req, setReq]       = useState(null)
  const [loading, setLoad]  = useState(true)
  const [loadErr, setLoadErr] = useState(false)
  const [showForm, setShow] = useState(false)
  const [form, setForm]     = useState({ exit_type:'resignation', notice_period_days:30, reason:'', last_working_day:'' })
  const [saving, setSaving]       = useState(false)
  const [err, setErr]             = useState('')
  const [docDl, setDocDl]         = useState(null)  // 'relieving' | 'experience' | null

  const load = useCallback(async () => {
    setLoad(true); setLoadErr(false)
    try {
      // mine=true forces backend to always return only the current user's own requests,
      // regardless of role (HR/admin would otherwise see all org requests)
      const r = await listExitRequests(null, true)
      const rows = Array.isArray(r.data) ? r.data : []
      setReq(rows[0] || null)  // most recent (backend orders by created_at desc)
    } catch {
      // Don't fall through to the "No active resignation" state: that would allow a duplicate submission
      setReq(null); setLoadErr(true)
    }
    finally { setLoad(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const submit = async () => {
    if (saving) return
    if (!form.reason.trim()) { setErr('Please provide a reason'); return }
    const ok = await confirm({
      title: 'Submit your resignation?',
      message: `This starts your exit process and notifies your reporting manager. Notice period: ${form.notice_period_days || 0} day${form.notice_period_days === 1 ? '' : 's'}. You can't withdraw it from here once submitted.`,
      confirmLabel: 'Submit Resignation',
      danger: true,
    })
    if (!ok) return
    setSaving(true); setErr('')
    try { await createExitRequest(form); setShow(false); await load() }
    catch(e) { setErr(friendlyError(e, 'Failed to submit')) }
    finally { setSaving(false) }
  }

  const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'
  const cfg  = req ? (STATUS_CFG[req.status] || STATUS_CFG.pending) : null

  // ── Workflow steps for the active-request view ──
  const steps = req ? [
    { label:'Submitted',       done:true,                             icon:'edit_note' },
    { label:'Manager Approved',done:!!req.manager_approved_at,        icon:'supervisor_account', active:req.status==='pending' },
    { label:'HR Confirmed',    done:!!req.approved_at,                icon:'verified_user',      active:req.status==='manager_approved' },
    { label:'Notice Period',   done:req.notice_days_left===0&&req.notice_start_date, icon:'hourglass_top', active:req.status==='approved'&&req.notice_days_left>0 },
    { label:'Settlement',      done:req.fnf?.status==='paid',         icon:'payments',           active:req.fnf && req.fnf.status!=='paid' },
  ] : []

  return (
    <div style={{ borderRadius:16, border:'1px solid var(--border)', background:'var(--surface)', overflow:'hidden' }}>

      {/* Header */}
      <div style={{ padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between', borderBottom:'1px solid var(--border)', background:'var(--surface-alt)' }}>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <div style={{ width:30, height:30, borderRadius:8, background:'rgba(220,38,38,0.1)', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--danger)' }}>exit_to_app</span>
          </div>
          <h3 style={{ margin:0, fontWeight:700, fontSize:14, color:'var(--text-primary)' }}>My Exit / Resignation</h3>
        </div>
        {req && <span style={{ fontSize:11, fontWeight:700, padding:'3px 10px', borderRadius:20, background:cfg.bg, color:cfg.color }}>{cfg.label}</span>}
      </div>

      {loading ? (
        <div style={{ padding:32, display:'flex', justifyContent:'center' }}>
          <div className="spinner" style={{ width:22, height:22, borderWidth:2 }}/>
        </div>

      ) : loadErr ? (
        <div role="alert" style={{ padding:'28px 24px', display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center', gap:10 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:28, color:'var(--danger)' }}>cloud_off</span>
          <div style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)' }}>Couldn't load your exit status</div>
          <div style={{ fontSize:12, color:'var(--text-muted)' }}>Resignation is unavailable until we can confirm you don't already have an open request.</div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load} style={{ marginTop:4 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>refresh</span>Retry
          </button>
        </div>

      ) : req ? (
        /* ── Active request view ── */
        <div style={{ padding:18, display:'flex', flexDirection:'column', gap:16 }}>

          {/* Mini workflow stepper */}
          <div style={{ display:'flex', alignItems:'center', gap:0 }}>
            {steps.map((s, i) => {
              const clr = s.done ? 'var(--success)' : s.active ? 'var(--accent)' : 'var(--border)'
              return (
                <React.Fragment key={i}>
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:3 }}>
                    <div style={{ width:28, height:28, borderRadius:'50%', border:`2px solid ${clr}`, background: s.done?'var(--success-bg)':s.active?'var(--accent-light)':'var(--surface-alt)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      {s.done
                        ? <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:'var(--success)' }}>check</span>
                        : <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:clr }}>{s.icon}</span>
                      }
                    </div>
                    <span style={{ fontSize:8.5, fontWeight:600, color: s.done?'var(--success)':s.active?'var(--accent)':'var(--text-muted)', textAlign:'center', lineHeight:1.2, maxWidth:44 }}>{s.label}</span>
                  </div>
                  {i < steps.length-1 && <div style={{ flex:1, height:2, background:s.done?'var(--success)':'var(--border)', marginBottom:14, minWidth:8 }}/>}
                </React.Fragment>
              )
            })}
          </div>

          {/* Notice period bar */}
          {req.notice_days_left != null && (
            <div style={{ background: req.notice_days_left===0?'rgba(22,163,74,0.06)':'rgba(52,49,204,0.05)', border:`1px solid ${req.notice_days_left===0?'rgba(22,163,74,0.25)':'rgba(52,49,204,0.2)'}`, borderRadius:12, padding:'12px 14px' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color:req.notice_days_left===0?'var(--success)':'var(--accent)' }}>hourglass_top</span>
                  <span style={{ fontSize:12, fontWeight:600, color:req.notice_days_left===0?'var(--success)':'var(--accent)' }}>Notice Period</span>
                </div>
                <div style={{ textAlign:'right' }}>
                  <div style={{ fontSize:18, fontWeight:800, color:req.notice_days_left===0?'var(--success)':'var(--accent)', lineHeight:1, display:'flex', alignItems:'center', gap:3, justifyContent:'flex-end' }}>
                    {req.notice_days_left===0
                      ? <><span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>check</span>Done</>
                      : `${req.notice_days_left}d`}
                  </div>
                  {req.notice_days_left > 0 && <div style={{ fontSize:9, color:'var(--text-muted)' }}>remaining</div>}
                </div>
              </div>
              <div style={{ height:5, borderRadius:3, background:'var(--border)', overflow:'hidden' }}>
                <div style={{ height:'100%', borderRadius:3, background:req.notice_days_left===0?'var(--success)':'var(--accent)', width:`${req.notice_period_days > 0 ? Math.max(0, Math.min(100, Math.round(((req.notice_period_days-(req.notice_days_left||0))/req.notice_period_days)*100))) : (req.notice_days_left===0 ? 100 : 0)}%`, transition:'width 0.5s' }}/>
              </div>
              {req.notice_end_date && <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:5 }}>Ends {fmtD(req.notice_end_date)}</div>}
            </div>
          )}

          {/* Key info grid */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            {[
              { label:'Submitted', val:fmtD(req.resignation_date), icon:'event_note' },
              { label:'Last Working Day', val:fmtD(req.last_working_day), icon:'event_available' },
              { label:'No-Dues', val:`${req.clearance_summary?.cleared||0}/${req.clearance_summary?.total||0} cleared`, icon:'checklist' },
              { label:'FnF Status', val: req.fnf?.status ? req.fnf.status.replace('_',' ') : 'Pending', icon:'account_balance_wallet' },
            ].map(({ label, val, icon }) => (
              <div key={label} style={{ background:'var(--surface-alt)', borderRadius:10, padding:'10px 12px', display:'flex', alignItems:'flex-start', gap:8 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color:'var(--text-muted)', marginTop:1 }}>{icon}</span>
                <div>
                  <div style={{ fontSize:9.5, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em' }}>{label}</div>
                  <div style={{ fontWeight:700, fontSize:12, marginTop:2, color:'var(--text-primary)', textTransform:'capitalize' }}>{val}</div>
                </div>
              </div>
            ))}
          </div>

          {/* FnF action alert — pending employee approval */}
          {req.fnf?.status === 'approved' && (
            <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', background:'rgba(22,163,74,0.07)', border:'1px solid rgba(22,163,74,0.25)', borderRadius:10 }}>
              <span className="material-icons" style={{ fontSize:18, color:'#166534', flexShrink:0 }}>notifications_active</span>
              <div style={{ flex:1, fontSize:12 }}>
                <div style={{ fontWeight:700, color:'#166534' }}>Action Required</div>
                <div style={{ color:'var(--text-secondary)', marginTop:1 }}>Your FnF settlement is ready — please review and approve.</div>
              </div>
            </div>
          )}

          {/* Completed — show document download buttons */}
          {req.status === 'completed' ? (
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:'rgba(22,163,74,0.06)', border:'1px solid rgba(22,163,74,0.2)', borderRadius:10 }}>
                <span className="material-icons" style={{ fontSize:18, color:'#166534' }}>verified</span>
                <div style={{ fontSize:12, color:'#166534', fontWeight:600 }}>Your exit is complete. Documents are ready to download.</div>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                {[
                  { type:'relieving',   label:'Relieving Letter',        icon:'description' },
                  { type:'experience',  label:'Experience Certificate',  icon:'workspace_premium' },
                ].map(({ type, label, icon }) => (
                  <button key={type} onClick={async () => {
                    setDocDl(type)
                    try { await downloadExitDoc(req.id, type, `${label.replace(/ /g,'_')}.pdf`) }
                    catch { /* toast shown by axios interceptor */ }
                    finally { setDocDl(null) }
                  }} disabled={docDl !== null}
                    style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:6, padding:'10px 12px', borderRadius:10, border:'1.5px solid rgba(30,64,175,0.3)', background:'rgba(30,64,175,0.05)', color:'#1e40af', fontWeight:600, fontSize:12, cursor: docDl ? 'not-allowed' : 'pointer', opacity: docDl && docDl !== type ? 0.5 : 1 }}>
                    {docDl === type
                      ? <><span className="spinner" style={{ width:12, height:12, borderWidth:2, borderTopColor:'#1e40af', borderColor:'rgba(30,64,175,0.2)' }}/> Downloading…</>
                      : <><span className="material-icons" style={{ fontSize:15 }}>{icon}</span>{label}</>
                    }
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Link to="/app/exit" style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:6, padding:'9px 0', borderRadius:10, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--accent)', fontWeight:600, fontSize:12, textDecoration:'none' }}
              onMouseEnter={e=>e.currentTarget.style.background='var(--accent-light)'} onMouseLeave={e=>e.currentTarget.style.background='var(--surface-alt)'}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>arrow_forward</span>View Full Exit Details
            </Link>
          )}
        </div>

      ) : showForm ? (
        /* ── Resignation form ── */
        <div style={{ padding:20, display:'flex', flexDirection:'column', gap:16 }}>

          {err && (
            <div role="alert" style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:'var(--danger-bg)', border:'1px solid var(--border)', borderRadius:10, fontSize:12, color:'var(--danger)' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:15, flexShrink:0 }}>error_outline</span>{err}
            </div>
          )}

          {/* Info banner */}
          <div style={{ display:'flex', gap:10, padding:'12px 14px', background:'rgba(52,49,204,0.05)', border:'1px solid rgba(52,49,204,0.18)', borderRadius:10 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)', flexShrink:0, marginTop:1 }}>info</span>
            <p style={{ margin:0, fontSize:12, color:'var(--text-secondary)', lineHeight:1.6 }}>
              Your resignation will be sent to your <strong>reporting manager</strong> for approval. Once confirmed by HR, the notice period countdown begins.
            </p>
          </div>

          {/* 2-col row */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <div>
              <label htmlFor="exit-notice-days" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:6 }}>Notice Period (days)</label>
              <div style={{ position:'relative' }}>
                <span className="material-icons" aria-hidden="true" style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', fontSize:15, color:'var(--text-muted)', pointerEvents:'none' }}>timer</span>
                <input id="exit-notice-days" type="number" min="0" value={form.notice_period_days} onChange={e=>setForm(p=>({...p,notice_period_days:parseInt(e.target.value)||0}))}
                  style={{ width:'100%', padding:'9px 10px 9px 34px', border:'1px solid var(--border)', borderRadius:10, fontSize:13, fontWeight:600, outline:'none', background:'var(--surface)', color:'var(--text-primary)', boxSizing:'border-box' }}
                  onFocus={e=>e.target.style.borderColor='var(--accent)'} onBlur={e=>e.target.style.borderColor='var(--border)'}/>
              </div>
            </div>
            <div>
              <label htmlFor="exit-last-day" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:6 }}>Last Working Day</label>
              <div style={{ position:'relative' }}>
                <span className="material-icons" aria-hidden="true" style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', fontSize:15, color:'var(--text-muted)', pointerEvents:'none' }}>event</span>
                <input id="exit-last-day" type="date" value={form.last_working_day} onChange={e=>setForm(p=>({...p,last_working_day:e.target.value}))}
                  style={{ width:'100%', padding:'9px 10px 9px 34px', border:'1px solid var(--border)', borderRadius:10, fontSize:13, outline:'none', background:'var(--surface)', color:'var(--text-primary)', boxSizing:'border-box' }}
                  onFocus={e=>e.target.style.borderColor='var(--accent)'} onBlur={e=>e.target.style.borderColor='var(--border)'}/>
              </div>
            </div>
          </div>

          {/* Reason */}
          <div>
            <label htmlFor="exit-reason" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:6 }}>
              Reason <span aria-hidden="true" style={{ color:'var(--danger)' }}>*</span>
            </label>
            <textarea id="exit-reason" required value={form.reason} onChange={e=>setForm(p=>({...p,reason:e.target.value}))} rows={4}
              placeholder="Briefly describe your reason for leaving…"
              style={{ width:'100%', padding:'10px 12px', border:'1px solid var(--border)', borderRadius:10, fontSize:13, outline:'none', background:'var(--surface)', color:'var(--text-primary)', resize:'vertical', lineHeight:1.6, boxSizing:'border-box', fontFamily:'inherit' }}
              onFocus={e=>e.target.style.borderColor='var(--accent)'} onBlur={e=>e.target.style.borderColor='var(--border)'}/>
          </div>

          {/* Action buttons */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, paddingTop:2 }}>
            <button type="button" onClick={()=>{ setShow(false); setErr('') }}
              style={{ padding:'10px 0', borderRadius:10, border:'1px solid var(--border)', background:'var(--surface-alt)', color:'var(--text-secondary)', fontWeight:600, fontSize:13, cursor:'pointer' }}>
              Cancel
            </button>
            <button type="button" onClick={submit} disabled={saving}
              style={{ padding:'10px 0', borderRadius:10, border:'none', background:'var(--danger)', opacity: saving ? 0.7 : 1, color:'white', fontWeight:700, fontSize:13, cursor:saving?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6, transition:'background 0.15s' }}>
              {saving
                ? <><span className="spinner" style={{ width:13, height:13, borderWidth:2, borderTopColor:'white', borderColor:'rgba(255,255,255,0.3)' }}/>Submitting…</>
                : <><span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>send</span>Submit Resignation</>
              }
            </button>
          </div>
        </div>

      ) : (
        /* ── Empty state ── */
        <div style={{ padding:'32px 24px', display:'flex', flexDirection:'column', alignItems:'center', textAlign:'center', gap:12 }}>
          <div style={{ width:56, height:56, borderRadius:16, background:'rgba(220,38,38,0.07)', border:'1.5px dashed rgba(220,38,38,0.3)', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:26, color:'var(--danger)' }}>exit_to_app</span>
          </div>
          <div>
            <div style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)', marginBottom:4 }}>No active resignation</div>
            <div style={{ fontSize:12, color:'var(--text-muted)', lineHeight:1.6 }}>
              Leaving the company? Submit your resignation and track the full exit process here.
            </div>
          </div>
          <button type="button" onClick={()=>setShow(true)}
            style={{ display:'flex', alignItems:'center', gap:7, padding:'9px 22px', borderRadius:10, border:'1.5px solid var(--danger)', background:'rgba(220,38,38,0.06)', color:'var(--danger)', fontWeight:700, fontSize:13, cursor:'pointer', marginTop:4, transition:'background 0.15s' }}
            onMouseEnter={e=>e.currentTarget.style.background='rgba(220,38,38,0.12)'} onMouseLeave={e=>e.currentTarget.style.background='rgba(220,38,38,0.06)'}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>logout</span>Submit Resignation
          </button>
        </div>
      )}
    </div>
  )
}

function initials(name) { return name?.split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()||'U' }
function docIcon(type='') {
  const t = type.toLowerCase()
  if (t.includes('identity'))   return { cls:'identity',   icon:'badge',           color:'var(--accent)',   bg:'var(--info-bg)' }
  if (t.includes('employment')) return { cls:'employment', icon:'work',            color:'var(--success)',  bg:'var(--success-bg)' }
  if (t.includes('financial'))  return { cls:'financial',  icon:'account_balance', color:'var(--warning)',  bg:'var(--warning-bg)' }
  if (t.includes('education'))  return { cls:'identity',   icon:'school',          color:'#8764b8',         bg:'rgba(135,100,184,0.16)' }
  if (t.includes('medical'))    return { cls:'identity',   icon:'medical_services', color:'var(--danger)',   bg:'var(--danger-bg)' }
  return                               { cls:'identity',   icon:'description',     color:'var(--accent)',   bg:'var(--info-bg)' }
}
const ROLE_LABEL = { ceo:'CEO', admin:'Admin', manager:'Manager', hr:'HR', member:'Team Member' }

// Mask PAN like Aadhaar/bank: keep first 2 and last 2 characters ("AB••••••3F")
function maskPan(pan) {
  if (!pan) return '—'
  const v = String(pan).trim()
  if (v.length <= 4) return '•'.repeat(v.length)
  return `${v.slice(0, 2)}${'•'.repeat(v.length - 4)}${v.slice(-2)}`
}

function DocumentsCard({ documents, onOpen }) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>folder</span>
        <h3 className="card-title" style={{ margin:0 }}>My Documents</h3>
        <span className="tag tag-info" style={{ marginLeft:'auto' }}>{documents?.length||0} uploaded</span>
      </div>
      <div className="card-body">
        {!documents?.length ? (
          <div className="empty-state" style={{ padding:24 }}>
            <span className="material-icons" aria-hidden="true">folder_open</span>
            <p>No documents yet — ask HR or your manager to upload them.</p>
          </div>
        ) : documents.map(doc => {
          const di = docIcon(doc.doc_type)
          return (
            <div key={doc.id} className="doc-item">
              <div className={`doc-icon ${di.cls}`} style={{ background:di.bg, color:di.color }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>{di.icon}</span>
              </div>
              <div style={{ flex:1 }}>
                <div className="doc-name">{doc.doc_name}</div>
                <div className="doc-meta">
                  {[doc.doc_type, doc.file_size, doc.upload_date?new Date(doc.upload_date).toLocaleDateString('en-IN',{month:'short',day:'numeric',year:'numeric'}):null].filter(Boolean).join(' · ')}
                </div>
                <div style={{ display:'flex', gap:6, marginTop:3, flexWrap:'wrap' }}>
                  {doc.verified && <span className="doc-verified"><span className="material-icons" aria-hidden="true" style={{ fontSize:12 }}>verified</span> Verified</span>}
                  <span className={`tag ${doc.has_file ? 'tag-success' : 'tag-neutral'}`} style={{ fontSize:10 }}>
                    {doc.has_file ? 'File available' : 'Record only'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                title={doc.has_file ? `Open ${doc.doc_name}` : 'No file uploaded yet'}
                aria-label={doc.has_file ? `Open ${doc.doc_name}` : `${doc.doc_name}: no file uploaded yet`}
                onClick={() => onOpen(doc)}
                disabled={!doc.has_file || !doc.file_url}
                style={{ opacity: doc.has_file && doc.file_url ? 1 : 0.35 }}
              >
                <span className="material-icons" aria-hidden="true">open_in_new</span>
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const FIELD_LABELS = { name: 'Full Name', phone: 'Phone', address: 'Address', birthdate: 'Date of Birth' }

export default function Profile() {
  const { user, updateUser } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [profile,       setProfile]       = useState(null)
  const [loading,       setLoading]       = useState(true)
  const [error,         setError]         = useState(null)
  const [picUploading,  setPicUploading]  = useState(false)
  const [picUrl,        setPicUrl]        = useState(null)
  const picInputRef = useRef()

  // Edit modal
  const [editOpen,    setEditOpen]    = useState(false)
  const [editForm,    setEditForm]    = useState({ name: '', phone: '', address: '', birthdate: '' })
  const [submitting,  setSubmitting]  = useState(false)
  const [submitError, setSubmitError] = useState(null)

  // Cancel pending request
  const [cancelling, setCancelling] = useState(false)

  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'overview')

  useEffect(() => {
    setActiveTab(searchParams.get('tab') || 'overview')
  }, [searchParams])

  // Keep the URL in sync so refresh/back/shared links open the same tab
  const selectTab = id => {
    setActiveTab(id)
    setSearchParams(id === 'overview' ? {} : { tab: id }, { replace: true })
  }

  const load = useCallback(async () => {
    if (!user?.id) return
    setLoading(true); setError(null)
    try {
      const r = await getProfile(user.id)
      setProfile(r.data)
      const picUrl = r.data.profile_picture_url || null
      setPicUrl(picUrl)
      if (picUrl !== (user.profile_picture || null)) {
        updateUser({ profile_picture: picUrl })
      }
    }
    catch (e) { setError(friendlyError(e, 'Failed to load profile.')) }
    finally { setLoading(false) }
  }, [user?.id])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!editOpen) return
    const onKey = e => { if (e.key === 'Escape' && !submitting) setEditOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [editOpen, submitting])

  const openEdit = () => {
    setEditForm({
      name:      profile.name      || '',
      phone:     profile.phone     || '',
      address:   profile.address   || '',
      birthdate: profile.birthdate || '',
    })
    setSubmitError(null)
    setEditOpen(true)
  }

  const handleSubmitEdit = async () => {
    setSubmitError(null)
    // Only send fields that actually changed
    const changed = {}
    if (editForm.name      !== (profile.name      || '')) changed.name      = editForm.name
    if (editForm.phone     !== (profile.phone     || '')) changed.phone     = editForm.phone
    if (editForm.address   !== (profile.address   || '')) changed.address   = editForm.address
    if (editForm.birthdate !== (profile.birthdate || '')) changed.birthdate = editForm.birthdate

    if (!Object.keys(changed).length) {
      setSubmitError('No changes detected.')
      return
    }
    setSubmitting(true)
    try {
      await submitChangeRequest(user.id, changed)
      setEditOpen(false)
      await load()
    } catch (e) {
      setSubmitError(friendlyError(e, 'Failed to submit request.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleCancelRequest = async () => {
    if (!profile?.change_request?.id) return
    setCancelling(true)
    try {
      await cancelChangeRequest(profile.change_request.id)
      await load()
    } catch {
      // interceptor shows the error toast
    } finally {
      setCancelling(false)
    }
  }

  const handlePicClick  = () => { if (!picUploading && picInputRef.current) picInputRef.current.click() }
  const handlePicChange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setPicUploading(true)
    try {
      const r = await uploadProfilePicture(user.id, file)
      setPicUrl(r.data.profile_picture_url)
      updateUser({ profile_picture: r.data.profile_picture_url })
    } catch {
      // interceptor shows the error toast
    } finally {
      setPicUploading(false)
      if (picInputRef.current) picInputRef.current.value = ''
    }
  }

  // Button is disabled unless the document has a file URL
  const handleDocOpen = (doc) => {
    if (doc.has_file && doc.file_url) window.open(doc.file_url, '_blank', 'noopener')
  }

  if (loading) return <div className="loading-spinner" style={{ paddingTop:80 }}><div className="spinner"/><p>Loading profile…</p></div>
  if (error) return (
    <div className="page-content" style={{ display:'flex', justifyContent:'center', paddingTop:60 }}>
      <div className="card" style={{ maxWidth:380, padding:32, textAlign:'center' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize:44, color:'var(--danger)', marginBottom:10 }}>error_outline</span>
        <div style={{ fontWeight:700, fontSize:15, marginBottom:8 }}>Could not load profile</div>
        <div style={{ color:'var(--text-secondary)', fontSize:13, marginBottom:20 }}>{error}</div>
        <button type="button" className="btn btn-primary" onClick={load}><span className="material-icons" aria-hidden="true">refresh</span> Retry</button>
      </div>
    </div>
  )
  if (!profile) return null

  const lb         = profile.leave_balance
  const avatarBg   = 'var(--accent)'
  const cr         = profile.change_request   // most recent request (any status)
  const isPending  = cr?.status === 'pending'
  const isApproved = cr?.status === 'approved'
  const isRejected = cr?.status === 'rejected'

  return (
    <div>
      {/* Hidden file input for profile picture */}
      <input
        ref={picInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        style={{ display:'none' }}
        tabIndex={-1}
        aria-hidden="true"
        onChange={handlePicChange}
      />

      <div className="page-content">

        {/* ── Change request status banner ── */}
        {cr && (
          <div style={{
            marginBottom: 16,
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 14,
            background: isPending  ? 'rgba(245,158,11,0.08)'  :
                        isApproved ? 'rgba(16,185,129,0.08)'  :
                                     'rgba(239,68,68,0.08)',
            border: `1px solid ${isPending  ? 'rgba(245,158,11,0.3)'  :
                                  isApproved ? 'rgba(16,185,129,0.3)' :
                                               'rgba(239,68,68,0.3)'}`,
          }}>
            <span className="material-icons" aria-hidden="true" style={{
              fontSize: 22, marginTop: 1,
              color: isPending  ? 'var(--warning)' : isApproved ? 'var(--success)' : 'var(--danger)',
            }}>
              {isPending ? 'hourglass_top' : isApproved ? 'check_circle' : 'cancel'}
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4,
                color: isPending  ? 'var(--warning)' : isApproved ? 'var(--success)' : 'var(--danger)',
              }}>
                {isPending  ? 'Profile update request pending review'  :
                 isApproved ? 'Profile update request approved'        :
                              'Profile update request rejected'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
                {Object.entries(cr.requested_data || {}).map(([k, v]) => (
                  <span key={k}><strong>{FIELD_LABELS[k] || k}:</strong> {v || '—'}</span>
                ))}
              </div>
              {isRejected && cr.rejection_reason && (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--danger)', fontStyle: 'italic' }}>
                  Reason: {cr.rejection_reason}
                </div>
              )}
              {cr.reviewed_at && (
                <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>
                  Reviewed by {cr.reviewed_by_name} on {new Date(cr.reviewed_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                </div>
              )}
            </div>
            {isPending && (
              <button
                type="button"
                onClick={handleCancelRequest}
                disabled={cancelling}
                style={{ flexShrink: 0, background: 'transparent', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 8, padding: '5px 12px', fontSize: 12, color: 'var(--warning)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>close</span>
                {cancelling ? 'Cancelling…' : 'Cancel Request'}
              </button>
            )}
          </div>
        )}

        {/* Profile hero */}
        <div className="profile-hero">
          <div className="profile-banner"/>
          <div className="profile-meta">
            <div className="profile-hero-actions">
              <button type="button" className="icon-btn" onClick={load} aria-label="Refresh profile" title="Refresh profile">
                <span className="material-icons" aria-hidden="true">refresh</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={openEdit}>
                <span className="material-icons" aria-hidden="true">edit</span>Edit profile
              </button>
            </div>
            <div className="profile-avatar-wrap">
              <button
                type="button"
                onClick={handlePicClick}
                disabled={picUploading}
                aria-label={picUploading ? 'Uploading profile picture' : 'Change profile picture'}
                aria-busy={picUploading}
                title="Change profile picture"
                className={`profile-avatar-btn${picUploading ? ' is-uploading' : ''}`}
              >
                <div
                  className="profile-avatar-large"
                  style={{ background: avatarBg, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                >
                  <AvatarFill url={picUrl} name={profile.name} />
                </div>
                <div className="profile-avatar-overlay" aria-hidden="true">
                  {picUploading
                    ? <span className="spinner" style={{ width:22, height:22, borderWidth:3, borderColor:'rgba(255,255,255,0.4)', borderTopColor:'white' }} />
                    : <span className="material-icons" aria-hidden="true" style={{ fontSize:24, opacity:0.9 }}>photo_camera</span>}
                </div>
              </button>
            </div>

            <div className="profile-name">{profile.name}</div>
            <div className="profile-role-dept">
              <span className={`tag role-${profile.role}`}>{ROLE_LABEL[profile.role]||profile.role}</span>
              {profile.department&&<span className="profile-dept"><span className="material-icons" aria-hidden="true">apartment</span>{profile.department}</span>}
              <span className={`tag ${profile.status==='active'?'tag-success':'tag-warning'}`}>{profile.status}</span>
            </div>
            <div className="profile-meta-row">
              <div className="profile-meta-item"><span className="material-icons" aria-hidden="true">email</span>{profile.email}</div>
              {profile.phone&&<div className="profile-meta-item"><span className="material-icons" aria-hidden="true">phone</span>{profile.phone}</div>}
              {profile.address&&<div className="profile-meta-item"><span className="material-icons" aria-hidden="true">location_on</span>{profile.address.split(',').slice(-2).join(',').trim()}</div>}
              <div className="profile-meta-item"><span className="material-icons" aria-hidden="true">badge</span>{profile.employee_id}</div>
            </div>
          </div>
        </div>

        {/* ── Tab bar ── */}
        {(() => {
          const TABS = [
            { id:'overview',      label:'Overview',       icon:'person'                  },
            { id:'documents',     label:'Documents',      icon:'folder'                  },
            { id:'device-diary',  label:'Device Diary',   icon:'devices'                 },
            { id:'fnf',           label:'FnF Settlement', icon:'account_balance_wallet'  },
          ]
          return (
            <div role="tablist" aria-label="Profile sections" className="people-tabs" style={{ marginBottom:20 }}>
              {TABS.map(t => (
                <button key={t.id} type="button" role="tab" aria-selected={activeTab===t.id} onClick={() => selectTab(t.id)} className={`people-tab${activeTab===t.id ? ' active' : ''}`}>
                  <span className="material-icons" aria-hidden="true">{t.icon}</span>
                  {t.label}
                </button>
              ))}
            </div>
          )
        })()}

        {activeTab === 'device-diary' && (
          <div className="card" style={{ padding:20 }}>
            <div className="card-header" style={{ marginBottom:16 }}>
              <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>devices</span>
              <span className="card-title">Device Assignment Diary</span>
            </div>
            <MyDeviceDiarySection />
          </div>
        )}

        {activeTab === 'fnf' && (
          <div className="card" style={{ padding:20 }}>
            <div className="card-header" style={{ marginBottom:16 }}>
              <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>account_balance_wallet</span>
              <span className="card-title">Full &amp; Final Settlement</span>
            </div>
            <MyFnFSection />
          </div>
        )}

        {activeTab === 'documents' && (
          <DocumentsCard documents={profile.documents} onOpen={handleDocOpen} />
        )}

        {activeTab === 'overview' && <div className="profile-grid">
          {/* Personal info */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>person</span>
              <span className="card-title">Personal Information</span>
              <span style={{ marginLeft:'auto', fontSize:11, color:'var(--text-muted)' }}>Visible to HR and managers</span>
            </div>
            <div className="card-body" style={{ padding:'0 20px' }}>
              {[
                ['Full Name',    profile.name],
                ['Employee ID',  profile.employee_id],
                ['Email',        profile.email],
                ['Phone',        profile.phone||'—'],
                ['Department',   profile.department||'—'],
                ['Role',         ROLE_LABEL[profile.role]||profile.role],
                ['Status',       profile.status],
                ['Joined',       profile.join_date?new Date(profile.join_date).toLocaleDateString('en-IN',{year:'numeric',month:'long',day:'numeric'}):'—'],
                ['Date of Birth',profile.birthdate?new Date(profile.birthdate).toLocaleDateString('en-IN',{year:'numeric',month:'long',day:'numeric'}):'—'],
                ['Address',      profile.address||'—'],
                ['PAN',          maskPan(profile.pan)],
                ['Aadhaar',      profile.aadhaar_masked||'—'],
                ['Bank Account', profile.bank_account_masked||'—'],
              ].map(([label,value])=>(
                <div key={label} className="info-row"><div className="info-label">{label}</div><div className="info-value">{value}</div></div>
              ))}
            </div>
          </div>

          {/* Right column */}
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

            {/* Leave Balance */}
            {lb && (
              <div className="card">
                <div className="card-header">
                  <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>account_balance_wallet</span>
                  <span className="card-title">Leave Balance — {financialYearLabel()}</span>
                </div>
                <div className="leave-tiles">
                  {[
                    {type:'Casual', value:lb.casual, color:'var(--accent)',  note:'days left'},
                    {type:'Sick',   value:lb.sick,   color:'var(--success)', note:'days left'},
                    {type:'Earned', value:lb.earned, color:'var(--warning)', note:'days left'},
                    {type:'Unpaid', value:lb.unpaid, color:'var(--danger)',  note:'days taken'},
                  ].map(item=>(
                    <div key={item.type} className="leave-tile">
                      <div className="leave-tile-label"><i style={{ background:item.color }} aria-hidden="true" />{item.type} leave</div>
                      <div className="leave-tile-value">{item.value ?? 0}<span>{item.note}</span></div>
                    </div>
                  ))}
                </div>
                <div style={{ padding:'0 16px 14px', fontSize:12, color:'var(--text-muted)' }}>
                  Total: {(lb.casual||0)+(lb.sick||0)+(lb.earned||0)} days remaining
                </div>
              </div>
            )}

            <MyTeamSection />
            <MyDevicesSection />
            <MyExitSection />
          </div>
        </div>}

      </div>

      {/* ── Edit Profile Modal ── */}
      {editOpen && (
        <div
          className="modal-overlay"
          style={{ backdropFilter:'blur(6px)', background:'rgba(0,0,0,0.5)' }}
          onClick={() => !submitting && setEditOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-profile-title"
            style={{ width:'100%', maxWidth:500, borderRadius:20, background:'var(--surface)', boxShadow:'0 32px 80px rgba(0,0,0,0.35)', overflow:'hidden' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ background:'var(--accent)', padding:'20px 24px', display:'flex', alignItems:'center', gap:12, position:'relative' }}>
              <div style={{ width:44, height:44, borderRadius:12, background:'rgba(255,255,255,0.2)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ color:'white', fontSize:22 }}>edit_note</span>
              </div>
              <div>
                <h2 id="edit-profile-title" style={{ margin:0, color:'white', fontWeight:800, fontSize:16 }}>Edit Profile</h2>
                <div style={{ color:'rgba(255,255,255,0.65)', fontSize:12 }}>Changes will be sent for approval</div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => !submitting && setEditOpen(false)}
                style={{ position:'absolute', top:14, right:16, background:'rgba(255,255,255,0.15)', border:'none', borderRadius:8, width:30, height:30, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', color:'white' }}
              >
                <span className="material-icons" aria-hidden="true" style={{ fontSize:17 }}>close</span>
              </button>
            </div>

            {/* Info note */}
            <div style={{ margin:'16px 24px 0', padding:'10px 14px', background:'rgba(52,49,204,0.07)', borderRadius:10, border:'1px solid rgba(52,49,204,0.15)', fontSize:12, color:'var(--text-secondary)', display:'flex', alignItems:'center', gap:8 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)', flexShrink:0 }}>info</span>
              Only changed fields will be submitted. HR or Admin will review and approve.
            </div>

            {/* Fields */}
            <div style={{ padding:'16px 24px', display:'flex', flexDirection:'column', gap:14 }}>
              {[
                { key:'name',      label:'Full Name',     type:'text',  placeholder:'Your full name',      icon:'badge' },
                { key:'phone',     label:'Phone',          type:'tel',   placeholder:'+91 98765 43210',     icon:'phone' },
                { key:'address',   label:'Address',        type:'text',  placeholder:'City, State, PIN',    icon:'location_on' },
                { key:'birthdate', label:'Date of Birth',  type:'date',  placeholder:'',                    icon:'cake' },
              ].map(({ key, label, type, placeholder, icon }) => (
                <div key={key}>
                  <label htmlFor={`edit-profile-${key}`} style={{ display:'block', fontSize:12, fontWeight:600, color:'var(--text-secondary)', marginBottom:6 }}>{label}</label>
                  <div style={{ position:'relative' }}>
                    <span className="material-icons" aria-hidden="true" style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', fontSize:16, color:'var(--text-muted)', pointerEvents:'none' }}>{icon}</span>
                    <input
                      id={`edit-profile-${key}`}
                      className="form-input"
                      type={type}
                      style={{ paddingLeft:38 }}
                      value={editForm[key]}
                      onChange={e => setEditForm({ ...editForm, [key]: e.target.value })}
                      placeholder={placeholder}
                    />
                  </div>
                </div>
              ))}

              {submitError && (
                <div role="alert" style={{ fontSize:12, color:'var(--danger)', padding:'8px 12px', background:'var(--danger-bg)', borderRadius:8 }}>
                  {submitError}
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ padding:'0 24px 20px', display:'flex', gap:10, justifyContent:'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(false)} disabled={submitting} style={{ borderRadius:100 }}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleSubmitEdit} disabled={submitting} style={{ borderRadius:100, minWidth:160 }}>
                {submitting
                  ? <><span className="spinner" style={{ width:14, height:14, borderWidth:2 }}/>Submitting…</>
                  : <><span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>send</span>Submit for Approval</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
