import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDashboardStats, getDashboardActivity } from './api'
import { checkIn, checkOut, requestWFH, cancelWFH, reviewWFH, listWFH, getTeamMonthly } from '../attendance/api'
import { getLeaveBalance } from '../leave/api'
import { pmProjectStats, pmListAllTasks } from '../pm/api'
import { useAuth } from '../../context/AuthContext'
import { listNotices } from '../notices/api'
import { usePermissions } from '../../hooks/usePermissions'
import { getMyTeam } from '../users/api'
import { client } from '../../lib/axios'
import { useConfirm } from '../../context/ConfirmContext'
import { todayISO, toLocalISO, formatTime12 } from '../../lib/dates'

function greet() {
  const h = new Date().getHours()
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'
}
function initials(name) {
  return (name || '?').split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}
function avatarUrl(pic) {
  if (!pic) return null
  if (pic.startsWith('http')) return pic
  return `${client.defaults.baseURL}/static/${pic}`
}

// Keyboard support for non-button clickable elements (Enter / Space)
function clickable(fn, label) {
  return {
    role: 'button', tabIndex: 0, onClick: fn, 'aria-label': label,
    onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } },
  }
}

function Avatar({ user, size = 32 }) {
  const url = avatarUrl(user?.profile_picture)
  const bg = ['#5b58e8','#10b981','#f59e0b','#ec4899','#8b5cf6'][user?.id % 5 || 0]
  return (
    <div style={{ width:size, height:size, borderRadius:'50%', overflow:'hidden', background: url ? 'transparent' : bg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:size*0.38, fontWeight:700, color:'#fff', flexShrink:0 }}>
      {url ? <img src={url} alt={user?.name} style={{ width:'100%', height:'100%', objectFit:'cover' }} onError={e => { e.currentTarget.style.display='none' }} /> : initials(user?.name)}
    </div>
  )
}

function AvatarStack({ users = [], max = 3, size = 28 }) {
  const visible = users.slice(0, max)
  const rest = users.length - max
  return (
    <div style={{ display:'flex', alignItems:'center' }}>
      {visible.map((u, i) => (
        <div key={u.id || i} style={{ marginLeft: i === 0 ? 0 : -8, zIndex: visible.length - i }}>
          <Avatar user={u} size={size} />
        </div>
      ))}
      {rest > 0 && (
        <div style={{ marginLeft:-8, width:size, height:size, borderRadius:'50%', background:'var(--surface-3)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, fontWeight:700, color:'var(--text-muted)', border:'2px solid var(--surface)' }}>
          +{rest}
        </div>
      )}
    </div>
  )
}

// ── Quick Access Card ─────────────────────────────────────────────────────────
function QACard({ icon, iconColor, iconBg, title, subtitle, children, onClick, action, loading }) {
  return (
    <div {...(onClick ? clickable(onClick) : {})} style={{
      background:'var(--surface)', border:'1px solid var(--border)',
      borderRadius:14, padding:'16px 18px', cursor: onClick ? 'pointer' : 'default',
      transition:'box-shadow .15s, border-color .15s',
    }}
    onMouseEnter={e => { if(onClick) { e.currentTarget.style.boxShadow='0 4px 20px rgba(0,0,0,0.07)'; e.currentTarget.style.borderColor='var(--border-strong)' } }}
    onMouseLeave={e => { e.currentTarget.style.boxShadow='none'; e.currentTarget.style.borderColor='var(--border)' }}
    >
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12 }}>
        <div style={{ display:'flex', alignItems:'center', gap:12, flex:1, minWidth:0 }}>
          <div style={{ width:42, height:42, borderRadius:12, background:iconBg||'var(--accent-light)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:20, color:iconColor||'var(--accent)' }}>{icon}</span>
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)', marginBottom:2 }}>{title}</div>
            {subtitle && <div style={{ fontSize:12, color:'var(--text-muted)' }}>{subtitle}</div>}
          </div>
        </div>
        {action}
      </div>
      {children && <div style={{ marginTop:12 }}>{children}</div>}
    </div>
  )
}

// ── WFH Approval Row ─────────────────────────────────────────────────────────
function WFHApprovalRow({ request, onReview }) {
  const [acting, setActing] = useState(false)
  const confirm = useConfirm()
  const handle = async (status) => {
    if (acting) return
    if (status === 'rejected' && !(await confirm({ title: 'Reject WFH request?', message: `Reject ${request.user_name || 'this employee'}'s work-from-home request for ${request.date}?`, confirmLabel: 'Reject', danger: true }))) return
    setActing(true)
    try { await reviewWFH(request.id, status, ''); onReview() }
    catch (_) { /* error toast shown by API client */ }
    finally { setActing(false) }
  }
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:'1px solid var(--border)' }}>
      <Avatar user={request} size={28} />
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:12, fontWeight:600, color:'var(--text-primary)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{request.user_name}</div>
        <div style={{ fontSize:11, color:'var(--text-muted)' }}>{request.date} · {request.reason || 'No reason'}</div>
      </div>
      <button type="button" className="btn btn-success btn-sm" onClick={() => handle('approved')} disabled={acting} aria-label={`Approve WFH for ${request.user_name}`}>Approve</button>
      <button type="button" className="btn btn-danger btn-sm" onClick={() => handle('rejected')} disabled={acting} aria-label={`Reject WFH for ${request.user_name}`}>Reject</button>
    </div>
  )
}

// ── Status dot config ─────────────────────────────────────────────────────────
const STATUS_DOT = {
  present:  { bg:'#22c55e', title:'Present' },
  late:     { bg:'#f59e0b', title:'Late' },
  leave:    { bg:'#a78bfa', title:'On Leave' },
  absent:   { bg:'#ef4444', title:'Absent' },
  wfh:      { bg:'#38bdf8', title:'Work From Home' },
}

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

function TeamSummary({ stats, teamMonthly, teamLoading, teamError, onRetry, calYear, calMonth, setCalYear, setCalMonth }) {
  const today = new Date()
  const isCurrentMonth = calYear === today.getFullYear() && calMonth === (today.getMonth() + 1)

  const daysInMonth  = teamMonthly?.days_in_month || new Date(calYear, calMonth, 0).getDate()
  const days         = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  const users        = teamMonthly?.users || []
  const records      = teamMonthly?.records || {}

  const prevMonth = () => {
    if (calMonth === 1) { setCalYear(y => y - 1); setCalMonth(12) }
    else setCalMonth(m => m - 1)
  }
  const nextMonth = () => {
    if (calMonth === 12) { setCalYear(y => y + 1); setCalMonth(1) }
    else setCalMonth(m => m + 1)
  }

  const notInYet = (stats?.total_members || 0) - (stats?.present_today || 0) - (stats?.on_leave || 0)
  const lateCount = teamMonthly
    ? Object.values(records).reduce((acc, days) => acc + Object.values(days).filter(s => s === 'late').length, 0)
    : 0

  return (
    <div style={{ marginTop:28 }}>
      <div style={{ fontSize:13, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:14 }}>Team Summary</div>

      {/* ── Stat chips ───────────────────────────────────────────────────── */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:10, marginBottom:18 }}>
        {[
          { label:'Present today',    value: stats?.present_today ?? '—', color:'var(--success)', bg:'var(--success-bg)', icon:'check_circle' },
          { label:'Late arrivals',    value: lateCount,                    color:'var(--warning)', bg:'var(--warning-bg)', icon:'watch_later' },
          { label:'WFH / On Duty',   value: stats?.wfh_users?.length ?? 0, color:'var(--info)', bg:'var(--info-bg)', icon:'home_work' },
          { label:'Not in yet',       value: Math.max(0, notInYet),        color:'var(--danger)', bg:'var(--danger-bg)', icon:'person_off' },
        ].map(s => (
          <div key={s.label} style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:12, padding:'14px 16px', display:'flex', alignItems:'center', gap:12 }}>
            <div style={{ width:38, height:38, borderRadius:10, background:s.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:18, color:s.color }}>{s.icon}</span>
            </div>
            <div>
              <div style={{ fontSize:22, fontWeight:800, color:'var(--text-primary)', lineHeight:1 }}>{s.value}</div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Team Calendar ─────────────────────────────────────────────────── */}
      <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, overflow:'hidden', marginBottom:18 }}>
        {/* Calendar header */}
        <div style={{ padding:'14px 20px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div style={{ fontSize:14, fontWeight:700, color:'var(--text-primary)' }}>Team Calendar</div>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {/* Legend */}
            <div style={{ display:'flex', gap:10, marginRight:10, flexWrap:'wrap' }}>
              {Object.entries(STATUS_DOT).map(([k, v]) => (
                <div key={k} style={{ display:'flex', alignItems:'center', gap:4 }}>
                  <div style={{ width:8, height:8, borderRadius:'50%', background:v.bg }} />
                  <span style={{ fontSize:10, color:'var(--text-muted)' }}>{v.title}</span>
                </div>
              ))}
            </div>
            {/* Month nav */}
            <button type="button" onClick={prevMonth} aria-label="Previous month" style={{ width:28, height:28, borderRadius:6, border:'1px solid var(--border)', background:'var(--surface-2)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>chevron_left</span>
            </button>
            <span style={{ fontSize:13, fontWeight:600, color:'var(--text-primary)', minWidth:90, textAlign:'center' }}>
              {MONTH_NAMES[calMonth - 1]} {calYear}
            </span>
            <button type="button" onClick={nextMonth} disabled={isCurrentMonth} aria-label="Next month" style={{ width:28, height:28, borderRadius:6, border:'1px solid var(--border)', background:'var(--surface-2)', cursor: isCurrentMonth ? 'not-allowed' : 'pointer', opacity: isCurrentMonth ? 0.4 : 1, display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>chevron_right</span>
            </button>
          </div>
        </div>

        {/* Calendar table */}
        {teamLoading ? (
          <div style={{ padding:'32px', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>Loading team data…</div>
        ) : teamError ? (
          <div role="alert" style={{ padding:'32px', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>
            <div style={{ marginBottom:10 }}>Couldn&apos;t load team attendance.</div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Retry</button>
          </div>
        ) : users.length === 0 ? (
          <div style={{ padding:'32px', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>No team members found</div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', minWidth: 600 }}>
              <thead>
                <tr style={{ background:'var(--surface-2)' }}>
                  <th style={{ padding:'8px 16px', textAlign:'left', fontSize:11, fontWeight:600, color:'var(--text-muted)', position:'sticky', left:0, background:'var(--surface-2)', zIndex:2, minWidth:160 }}>Member</th>
                  {days.map(d => {
                    const dayDate = new Date(calYear, calMonth - 1, d)
                    const isToday = isCurrentMonth && d === today.getDate()
                    const dow = dayDate.getDay()
                    const isWeekend = dow === 0 || dow === 6
                    return (
                      <th key={d} style={{ padding:'6px 2px', textAlign:'center', fontSize:10, fontWeight: isToday ? 800 : 500, color: isToday ? 'var(--accent)' : isWeekend ? 'var(--text-muted)' : 'var(--text-secondary)', minWidth:28, background:'var(--surface-2)' }}>
                        <div>{d}</div>
                        <div style={{ fontSize:9, opacity:0.7 }}>{'SMTWTFS'[dow]}</div>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {users.map((u, ri) => {
                  const userRec = records[String(u.id)] || {}
                  return (
                    <tr key={u.id} style={{ borderTop:'1px solid var(--border)', background: ri % 2 === 0 ? 'transparent' : 'var(--surface-2)' }}>
                      <td style={{ padding:'8px 16px', position:'sticky', left:0, background: ri % 2 === 0 ? 'var(--surface)' : 'var(--surface-2)', zIndex:1 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                          <Avatar user={u} size={26} />
                          <div>
                            <div style={{ fontSize:12, fontWeight:600, color:'var(--text-primary)', whiteSpace:'nowrap' }}>{u.name}</div>
                            <div style={{ fontSize:10, color:'var(--text-muted)' }}>{u.designation || u.department || ''}</div>
                          </div>
                        </div>
                      </td>
                      {days.map(d => {
                        const dayDate = new Date(calYear, calMonth - 1, d)
                        const ds      = `${calYear}-${String(calMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`
                        const status  = userRec[ds]
                        const dow     = dayDate.getDay()
                        const isWeekend = dow === 0 || dow === 6
                        const isToday = isCurrentMonth && d === today.getDate()
                        const dot     = STATUS_DOT[status]
                        return (
                          <td key={d} style={{ textAlign:'center', padding:'4px 2px', background: isToday ? 'rgba(52,49,204,0.04)' : 'transparent' }}>
                            {dot ? (
                              <div role="img" aria-label={`${u.name}, ${ds}: ${dot.title}`} title={dot.title} style={{ width:10, height:10, borderRadius:'50%', background:dot.bg, margin:'0 auto', boxShadow:`0 0 4px ${dot.bg}55` }} />
                            ) : isWeekend ? (
                              <div style={{ width:6, height:6, borderRadius:'50%', background:'var(--border)', margin:'0 auto', opacity:0.5 }} />
                            ) : (
                              <div style={{ width:6, height:1, background:'var(--border)', margin:'0 auto', opacity:0.4 }} />
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Peers ─────────────────────────────────────────────────────────── */}
      {users.length > 0 && (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, overflow:'hidden' }}>
          <div style={{ padding:'14px 20px', borderBottom:'1px solid var(--border)' }}>
            <div style={{ fontSize:14, fontWeight:700, color:'var(--text-primary)' }}>Peers ({users.length})</div>
          </div>
          <div style={{ padding:16, display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(220px, 1fr))', gap:12 }}>
            {users.map(u => {
              const userRec = records[String(u.id)] || {}
              const todayDs = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
              const todayStatus = userRec[todayDs]
              const dot = STATUS_DOT[todayStatus]
              return (
                <div key={u.id} style={{ background:'var(--surface-2)', border:'1px solid var(--border)', borderRadius:12, padding:'14px 16px', display:'flex', alignItems:'flex-start', gap:12 }}>
                  <div style={{ position:'relative', flexShrink:0 }}>
                    <Avatar user={u} size={44} />
                    {dot && (
                      <div style={{ position:'absolute', bottom:0, right:0, width:12, height:12, borderRadius:'50%', background:dot.bg, border:'2px solid var(--surface-2)' }} title={dot.title} role="img" aria-label={`Today: ${dot.title}`} />
                    )}
                  </div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)', marginBottom:1 }}>{u.name}</div>
                    {u.designation && <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>{u.designation}</div>}
                    {u.department && (
                      <div style={{ fontSize:10, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:3 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:11 }}>business</span>
                        {u.department}
                      </div>
                    )}
                    {dot && (
                      <div style={{ marginTop:5, display:'inline-flex', alignItems:'center', gap:4, background: dot.bg + '22', borderRadius:5, padding:'1px 6px' }}>
                        <div style={{ width:6, height:6, borderRadius:'50%', background:dot.bg }} />
                        <span style={{ fontSize:10, fontWeight:600, color:dot.bg }}>{dot.title}</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const perms = usePermissions()
  const isMgmt = ['admin','ceo','hr','manager'].includes(user?.role)

  const [stats,       setStats]       = useState(null)
  const [activity,    setActivity]    = useState([])
  const [notices,     setNotices]     = useState([])
  const [wfhPending,  setWfhPending]  = useState([])
  const [loading,     setLoading]     = useState(true)
  const [statsError,  setStatsError]  = useState(false)
  const [clockNow,    setClockNow]    = useState(new Date())

  // Attendance state
  const [checkedIn,   setCheckedIn]   = useState(false)
  const [checkInTime, setCheckInTime] = useState(null)
  const [dayActing,   setDayActing]   = useState(false)
  const [dayMsg,      setDayMsg]      = useState(null)

  // WFH modal
  const [showWfhModal, setShowWfhModal] = useState(false)
  const [wfhReason,    setWfhReason]    = useState('')
  const [wfhActing,    setWfhActing]    = useState(false)
  const [wfhMsg,       setWfhMsg]       = useState(null)
  const [wfhDone,      setWfhDone]      = useState(false)
  const [wfhCancelling, setWfhCancelling] = useState(false)
  const wfhCloseTimer = useRef(null)
  const confirm = useConfirm()

  // Active tab (right column)
  const [activeTab, setActiveTab] = useState('birthdays')

  // Leave balance
  const [leaveBalance, setLeaveBalance] = useState(null)
  const [leaveBalLoading, setLeaveBalLoading] = useState(false)
  const [leaveBalError, setLeaveBalError] = useState(false)

  // Project management
  const [pmStats,      setPmStats]      = useState(null)
  const [pmTasks,      setPmTasks]      = useState([])
  const [pmTasksLoad,  setPmTasksLoad]  = useState(false)
  const [pmTaskTab,    setPmTaskTab]    = useState('all')   // all | in_progress | completed | overdue

  // Team Summary
  const [teamMonthly, setTeamMonthly]   = useState(null)
  const [teamLoading, setTeamLoading]   = useState(false)
  const [teamError,   setTeamError]     = useState(false)
  const [calYear,     setCalYear]        = useState(new Date().getFullYear())
  const [calMonth,    setCalMonth]       = useState(new Date().getMonth() + 1)

  const feats   = user?.plan_features
  const hasFeat = k => !feats?.length || feats.includes(k)

  const load = useCallback(async () => {
    setLoading(true)
    const [sRes, aRes, nRes, wRes] = await Promise.allSettled([
      getDashboardStats(),
      getDashboardActivity(),
      hasFeat('notices') ? listNotices() : Promise.resolve({ data: [] }),
      isMgmt ? listWFH({ status: 'pending' }) : Promise.resolve({ data: [] }),
    ])
    setStatsError(sRes.status === 'rejected')
    if (sRes.status === 'fulfilled') {
      const s = sRes.value.data
      setStats(s)
      const active = s?.my_status === 'present' || s?.my_status === 'late'
      setCheckedIn(active)
      setCheckInTime(active ? s.my_check_in : null)
    }
    if (aRes.status === 'fulfilled') setActivity(aRes.value.data || [])
    if (nRes.status === 'fulfilled') setNotices(nRes.value.data || [])
    if (wRes.status === 'fulfilled') setWfhPending(wRes.value.data || [])
    setLoading(false)
  }, [user, isMgmt])

  const loadTeam = useCallback(async (y, m) => {
    setTeamLoading(true); setTeamError(false)
    try {
      const r = await getTeamMonthly(y, m)
      setTeamMonthly(r.data)
    } catch (_) { setTeamError(true) }
    setTeamLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const loadLeaveBalance = useCallback(() => {
    if (!user?.id) return
    setLeaveBalLoading(true); setLeaveBalError(false)
    getLeaveBalance(user.id)
      .then(r => setLeaveBalance(r.data || null))
      .catch(() => setLeaveBalError(true))
      .finally(() => setLeaveBalLoading(false))
  }, [user?.id])
  useEffect(() => { loadLeaveBalance() }, [loadLeaveBalance])
  useEffect(() => () => clearTimeout(wfhCloseTimer.current), [])

  useEffect(() => {
    if (!hasFeat('pm')) return
    setPmTasksLoad(true)
    Promise.allSettled([
      pmProjectStats(),
      pmListAllTasks({}),
    ]).then(([sRes, tRes]) => {
      if (sRes.status === 'fulfilled') setPmStats(sRes.value.data || null)
      if (tRes.status === 'fulfilled') setPmTasks(tRes.value.data || [])
    }).finally(() => setPmTasksLoad(false))
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadTeam(calYear, calMonth) }, [loadTeam, calYear, calMonth])
  useEffect(() => {
    const t = setInterval(() => setClockNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // ── Attendance actions ─────────────────────────────────────────────────────
  const handleCheckInOut = async () => {
    if (!user?.id || dayActing) return
    setDayActing(true); setDayMsg(null)
    try {
      if (checkedIn) {
        const r = await checkOut(user.id)
        setCheckedIn(false); setCheckInTime(null)
        setDayMsg({ ok: true, text: `Checked out · ${r.data.hours_worked}h logged` })
      } else {
        let lat = null, lon = null
        try {
          if (navigator.geolocation) {
            const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 6000 }))
            lat = pos.coords.latitude; lon = pos.coords.longitude
          }
        } catch (_) {}
        const r = await checkIn(user.id, lat ? 'GPS Location' : 'Office', lat, lon)
        setCheckedIn(true); setCheckInTime(r.data.check_in_time)
        setDayMsg({ ok: true, text: `Checked in at ${formatTime12(r.data.check_in_time)}` })
      }
      document.dispatchEvent(new CustomEvent('slick:attendance-changed'))
      load()
    } catch (_) {
      // API client already shows an error toast
    } finally { setDayActing(false) }
  }

  // ── WFH request ───────────────────────────────────────────────────────────
  const closeWfhModal = useCallback(() => {
    clearTimeout(wfhCloseTimer.current)
    setShowWfhModal(false); setWfhReason(''); setWfhMsg(null); setWfhDone(false)
  }, [])

  const handleWFHRequest = async () => {
    if (wfhActing || wfhDone) return
    setWfhActing(true); setWfhMsg(null)
    try {
      await requestWFH(todayISO(), wfhReason)
      setWfhDone(true)
      setWfhMsg({ ok: true, text: 'WFH request submitted! Awaiting approval.' })
      wfhCloseTimer.current = setTimeout(() => { closeWfhModal(); load() }, 1800)
    } catch (e) {
      setWfhMsg({ ok: false, text: e?.response?.data?.message || 'Failed to submit.' })
    } finally { setWfhActing(false) }
  }

  useEffect(() => {
    if (!showWfhModal) return
    const onKey = e => { if (e.key === 'Escape') closeWfhModal() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showWfhModal, closeWfhModal])

  const handleCancelWFH = async () => {
    if (!stats?.my_wfh_id || wfhCancelling) return
    if (!(await confirm({ title: 'Cancel WFH request?', message: 'Your pending work-from-home request for today will be withdrawn.', confirmLabel: 'Cancel request', danger: true }))) return
    setWfhCancelling(true)
    try { await cancelWFH(stats.my_wfh_id); load() }
    catch (_) { /* error toast shown by API client */ }
    finally { setWfhCancelling(false) }
  }

  const firstName  = user?.name?.split(' ')[0] || 'there'
  const inboxCount = (stats?.pending_approvals || 0) + (stats?.pending_wfh || 0)

  // ── Derived values ─────────────────────────────────────────────────────────
  const hrsSince = () => {
    if (!checkedIn || !checkInTime) return '0h 0m'
    const [h, m] = checkInTime.split(':').map(Number)
    const tot = clockNow.getHours() * 60 + clockNow.getMinutes() - (h * 60 + m)
    if (tot <= 0) return '0m'
    return `${Math.floor(tot/60)}h ${tot%60}m`
  }

  // Weekly attendance heat-map from teamMonthly
  const myRec = teamMonthly?.records?.[String(user?.id)] || {}
  const _dow   = (clockNow.getDay() + 6) % 7
  const _wkStart = new Date(clockNow); _wkStart.setDate(clockNow.getDate() - _dow)
  const weekDates7 = Array.from({length:7}, (_, i) => { const d = new Date(_wkStart); d.setDate(_wkStart.getDate()+i); return toLocalISO(d) })
  const todayIso   = toLocalISO(clockNow)
  const weekStatus = weekDates7.map(ds => ({ ds, status: ds===todayIso ? (stats?.my_status||null) : (myRec[ds]||null), isWknd: new Date(ds+'T00:00:00').getDay()%6===0 }))
  const weekPresent  = weekStatus.filter(d => d.status==='present'||d.status==='late').length
  const weekLate     = weekStatus.filter(d => d.status==='late').length
  const workWkDays   = weekStatus.filter(d => !d.isWknd && d.ds<=todayIso).length
  const attRate      = workWkDays > 0 ? Math.round(weekPresent/workWkDays*100) : 0

  // PM derived
  const isOverdue   = t => t.due_date && new Date(t.due_date) < clockNow && t.status !== 'completed' && t.status !== 'cancelled'
  const pmTotal     = pmTasks.filter(t => t.status !== 'cancelled').length
  const pmDone      = pmTasks.filter(t => t.status === 'completed').length
  const pmInProg    = pmTasks.filter(t => t.status === 'in_progress').length
  const pmOverdue   = pmTasks.filter(t => isOverdue(t)).length
  const pmPct       = pmTotal > 0 ? Math.round(pmDone/pmTotal*100) : 0
  const tasksDueToday = pmTasks.filter(t => t.due_date && t.due_date.startsWith(todayIso)).length

  const STATUS_CFG = {
    pending:     { label:'To Do',       color:'var(--text-muted)', bg:'var(--surface-3)' },
    in_progress: { label:'In Progress', color:'var(--warning)', bg:'var(--warning-bg)' },
    completed:   { label:'Done',        color:'var(--success)', bg:'var(--success-bg)' },
    cancelled:   { label:'Cancelled',   color:'var(--danger)', bg:'var(--danger-bg)' },
  }
  const fmtDue = ds => {
    if (!ds) return null
    const d = new Date(ds), diff = Math.round((d - clockNow) / 86400000)
    if (diff < 0) return { text:`${Math.abs(diff)}d overdue`, color:'#ef4444' }
    if (diff === 0) return { text:'Due today', color:'#f59e0b' }
    if (diff === 1) return { text:'Due tomorrow', color:'#f59e0b' }
    return { text:`Due ${d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})}`, color:'var(--text-muted)' }
  }
  const pmFiltered = pmTasks.filter(t => {
    if (pmTaskTab === 'in_progress') return t.status === 'in_progress'
    if (pmTaskTab === 'completed')   return t.status === 'completed'
    if (pmTaskTab === 'overdue')     return isOverdue(t)
    return t.status !== 'cancelled'
  })

  // Upcoming events: holidays + birthdays
  const upcomingEvents = [
    ...(stats?.upcoming_holidays||[]).map(h => ({ type:'holiday', label:h.title, sub:'All Day', date:h.date, icon:'celebration', color:'#f59e0b', bg:'#fef3c7' })),
    ...(stats?.birthdays||[]).map(b => ({ type:'birthday', label:b.name+"'s Birthday", sub: b.days_away===0 ? 'Today' : b.days_away===1 ? 'Tomorrow' : `In ${b.days_away} days`, date:null, icon:'cake', color:'#ec4899', bg:'#fce7f3' })),
    ...(stats?.anniversaries||[]).map(a => ({ type:'anniversary', label:a.name, sub:`${a.years} year anniversary`, date:null, icon:'workspace_premium', color:'#8b5cf6', bg:'#ede9fe' })),
  ].slice(0, 6)

  // Time slots for heatmap
  const HEAT_HOURS   = [10, 12, 14, 16, 18]
  const HEAT_LABELS  = ['10 AM','12 PM','2 PM','4 PM','6 PM']
  const DOW_SHORT    = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

  const heatColor = (ds, hour) => {
    const st = weekStatus.find(w => w.ds === ds)
    if (!st || ds > todayIso) return 'var(--surface-3)'
    if (st.isWknd && !st.status) return '#ede9fe'
    if (!st.status || st.status === 'absent') return 'var(--surface-3)'
    if (st.status === 'present' || st.status === 'late') {
      if (st.status === 'late' && hour === HEAT_HOURS[0]) return '#fde68a'
      return '#16a34a'
    }
    if (st.status === 'wfh') return '#bae6fd'
    if (st.status === 'leave') return '#c4b5fd'
    return 'var(--surface-3)'
  }

  return (
    <div style={{ background:'var(--bg)', minHeight:'100%' }}>

      {/* ══════════════════════ HERO BANNER ══════════════════════ */}
      <section className="dash-hero" aria-labelledby="dash-greeting">
        <div className="dash-hero-top">
          <div style={{ flex:1, minWidth:0 }}>
            <p className="dash-hero-date">
              {new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'short', year:'numeric' })}
            </p>
            <h1 id="dash-greeting" className="dash-hero-title">
              {greet()}, {firstName}
              <span className="material-icons" aria-hidden="true">waving_hand</span>
            </h1>
            <p className="dash-hero-sub">Here&apos;s what&apos;s happening across your workspace today.</p>
            {dayMsg && (
              <div className={`dash-hero-daymsg${dayMsg.ok ? '' : ' is-warn'}`}>
                <span className="material-icons" aria-hidden="true">{dayMsg.ok ? 'check_circle' : 'error'}</span>{dayMsg.text}
              </div>
            )}
          </div>
          <figure className="dash-hero-quote">
            <span className="material-icons" aria-hidden="true">format_quote</span>
            <blockquote>Small progress every day adds up to big results.</blockquote>
            <figcaption>Keep going</figcaption>
          </figure>
        </div>

        <ul className="dash-hero-stats">
          {[
            { icon:'task_alt',  label:'Tasks due today',  value: hasFeat('pm') ? (pmTasksLoad ? '…' : tasksDueToday) : '—', tone:'green' },
            { icon:'inbox',     label:'Pending actions',  value: loading ? '…' : inboxCount,                                 tone:'amber' },
            { icon:'av_timer',  label:'Focus time today', value: checkedIn ? hrsSince() : '0h 0m',                          tone:'indigo' },
          ].map(p => (
            <li key={p.label} className="dash-hero-stat">
              <span className={`dash-hero-stat-icon is-${p.tone}`} aria-hidden="true">
                <span className="material-icons">{p.icon}</span>
              </span>
              <span>
                <span className="dash-hero-stat-value">{p.value}</span>
                <span className="dash-hero-stat-label">{p.label}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ══════════════════════ MAIN CONTENT ══════════════════════ */}
      <div style={{ padding:'20px 28px 32px' }}>

        {statsError && !loading && (
          <div role="alert" style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', marginBottom:16, borderRadius:10, background:'var(--danger-bg)', color:'var(--danger)', fontSize:13, fontWeight:600 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>error_outline</span>
            <span style={{ flex:1 }}>Couldn&apos;t load your dashboard stats. The numbers below may be incomplete.</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>Retry</button>
          </div>
        )}

        {/* ── PM KPI Strip ──────────────────────────────────────── */}
        {hasFeat('pm') && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14, marginBottom:20 }}>
            {[
              { label:'Total Tasks', value:pmTasksLoad?'…':pmTotal, icon:'task_alt', color:'#5b58e8', bg:'#eef0ff', sub:'Across all projects', tab:'all' },
              { label:'Completed',   value:pmTasksLoad?'…':pmDone,  icon:'check_circle', color:'#16a34a', bg:'#dcfce7', sub:`${pmPct}% completion rate`, tab:'completed' },
              { label:'In Progress', value:pmTasksLoad?'…':pmInProg,icon:'pending_actions', color:'#f59e0b', bg:'#fef3c7', sub:'Currently active', tab:'in_progress' },
              { label:'Projects',    value:pmTasksLoad?'…':(pmStats?.total||0), icon:'folder_open', color:'#8b5cf6', bg:'#ede9fe', sub:pmOverdue>0?`${pmOverdue} overdue`:'All on track', tab:null },
            ].map(k => (
              <div key={k.label} {...clickable(() => k.tab ? (setPmTaskTab(k.tab), document.getElementById('pm-row')?.scrollIntoView({behavior:'smooth'})) : navigate('/app/pm'), `${k.label}: ${k.value}`)}
                style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, padding:'16px 20px', cursor:'pointer', display:'flex', alignItems:'center', gap:14, boxShadow:'0 1px 4px rgba(0,0,0,0.04)', transition:'box-shadow .15s' }}
                onMouseEnter={e => e.currentTarget.style.boxShadow='0 4px 16px rgba(0,0,0,0.08)'}
                onMouseLeave={e => e.currentTarget.style.boxShadow='0 1px 4px rgba(0,0,0,0.04)'}>
                <div style={{ width:46, height:46, borderRadius:12, background:k.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:22, color:k.color }}>{k.icon}</span>
                </div>
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:28, fontWeight:800, color:'var(--text-primary)', lineHeight:1 }}>{k.value}</div>
                  <div style={{ fontSize:12, fontWeight:700, color:'var(--text-secondary)', marginTop:2 }}>{k.label}</div>
                  <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:1 }}>{k.sub}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Row: Attendance Insights + Quick Actions ───────────── */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 360px', gap:16, marginBottom:16 }}>

          {/* ══ Attendance Insights ══ */}
          {hasFeat('attendance') && (
            <div style={{ background:'var(--surface)', borderRadius:16, border:'1px solid var(--border)', padding:'20px 24px', boxShadow:'0 1px 6px rgba(0,0,0,0.04)' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:18 }}>
                <div>
                  <div style={{ fontSize:16, fontWeight:800, color:'var(--text-primary)' }}>My Attendance Insights</div>
                  <div style={{ fontSize:12, color:'var(--text-muted)' }}>Your activity this week</div>
                </div>
                <div style={{ fontSize:12, fontWeight:600, color:'var(--text-muted)' }}>
                  This Week
                </div>
              </div>

              {/* 3-col body */}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:16, marginBottom:16 }}>

                {/* Col 1: Check-in */}
                <div style={{ background:'var(--surface-alt)', borderRadius:12, padding:'14px' }}>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8 }}>Checked In</div>
                  {checkedIn ? (
                    <>
                      <div style={{ display:'flex', alignItems:'center', gap:5, marginBottom:6 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:14, color:'#16a34a' }}>location_on</span>
                        <span style={{ fontSize:12, fontWeight:700, color:'#16a34a' }}>Checked In</span>
                      </div>
                      <div style={{ fontSize:26, fontWeight:800, color:'var(--text-primary)', fontFamily:'monospace', lineHeight:1, letterSpacing:'-1px' }}>
                        {formatTime12(checkInTime).split(' ')[0]} <span style={{ fontSize:13, fontWeight:600, color:'var(--text-muted)' }}>{formatTime12(checkInTime).split(' ')[1] || ''}</span>
                      </div>
                      <div style={{ display:'flex', alignItems:'center', gap:4, marginTop:6, fontSize:11, color:'var(--text-muted)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:12 }}>business</span>
                        {stats?.my_location || 'Working From Office'}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize:13, color:'var(--text-muted)', marginTop:8 }}>Not checked in</div>
                  )}
                  {hasFeat('attendance') && (
                    <button type="button" className="btn btn-sm" onClick={handleCheckInOut} disabled={dayActing}
                      style={{ marginTop:12, width:'100%', justifyContent:'center', border:'none', background: checkedIn?'var(--danger-bg)':'var(--success-bg)', color:checkedIn?'var(--danger)':'var(--success)' }}>
                      {dayActing ? 'Please wait…' : <><span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>{checkedIn ? 'logout' : 'login'}</span>{checkedIn ? 'Check Out' : 'Check In'}</>}
                    </button>
                  )}
                </div>

                {/* Col 2: Weekly Overview */}
                <div>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:10 }}>Weekly Overview</div>
                  {[
                    { label:'Days Present', value:`${weekPresent}/${workWkDays||5}`, pct:weekPresent/(workWkDays||5), color:'#16a34a' },
                    { label:'Attendance Rate', value:`${attRate}%`, pct:attRate/100, color:'#5b58e8' },
                    { label:'On Time',  value:`${weekPresent-weekLate}/${weekPresent||0}`, pct:weekPresent>0?(weekPresent-weekLate)/weekPresent:0, color:'#f59e0b' },
                  ].map(row => (
                    <div key={row.label} style={{ marginBottom:10 }}>
                      <div style={{ display:'flex', justifyContent:'space-between', marginBottom:3 }}>
                        <span style={{ fontSize:11, color:'var(--text-muted)' }}>{row.label}</span>
                        <span style={{ fontSize:11, fontWeight:700, color:row.color }}>{row.value}</span>
                      </div>
                      <div style={{ height:5, background:'var(--surface-3)', borderRadius:3 }}>
                        <div style={{ height:'100%', background:row.color, borderRadius:3, width:`${Math.min(100, Math.round(row.pct*100))}%`, transition:'width .4s' }} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Col 3: Heatmap */}
                <div>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:8 }}>Daily Pattern</div>
                  <div style={{ display:'flex', gap:3 }}>
                    {weekDates7.map((ds, di) => (
                      <div key={ds} style={{ display:'flex', flexDirection:'column', gap:3, alignItems:'center', flex:1 }}>
                        {HEAT_HOURS.map(hr => (
                          <div key={hr} style={{ width:'100%', aspectRatio:'1', borderRadius:3, background:heatColor(ds, hr), minWidth:12, maxWidth:20 }} title={ds} aria-hidden="true" />
                        ))}
                        <div style={{ fontSize:8, color:'var(--text-muted)', marginTop:2, fontWeight:600 }}>{DOW_SHORT[di].charAt(0)}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap' }}>
                    {[['#16a34a','Present'],['#fde68a','Late'],['#bae6fd','WFH'],['var(--surface-3)','Absent']].map(([c,l]) => (
                      <div key={l} style={{ display:'flex', alignItems:'center', gap:3 }}>
                        <div style={{ width:8, height:8, borderRadius:2, background:c }} />
                        <span style={{ fontSize:9, color:'var(--text-muted)', fontWeight:600 }}>{l}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Footer stat chips */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, paddingTop:14, borderTop:'1px solid var(--border)' }}>
                {[
                  { icon:'schedule',     label:'Avg Working Hours', value: checkedIn ? hrsSince() : (stats?.avg_hours ? `${stats.avg_hours}h` : '—') },
                  { icon:'calendar_today', label:'Working Days',    value: workWkDays },
                  { icon:'watch_later',  label:'Late Check-ins',    value: weekLate },
                  { icon:'event_available', label:'Leave Balance',  error: leaveBalError, value: leaveBalance ? `${(leaveBalance.casual||0)+(leaveBalance.sick||0)+(leaveBalance.earned||0)}d` : '—' },
                ].map(s => (
                  <div key={s.label} style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <div style={{ width:34, height:34, borderRadius:10, background:'var(--surface-3)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:17, color:'var(--text-muted)' }}>{s.icon}</span>
                    </div>
                    <div>
                      <div style={{ fontSize:15, fontWeight:800, color:'var(--text-primary)', lineHeight:1 }}>{s.error ? <button type="button" className="btn btn-ghost btn-sm" style={{ padding:'0 4px', fontSize:11 }} onClick={loadLeaveBalance} aria-label="Leave balance failed to load. Retry">Retry</button> : (loading||leaveBalLoading?'…':s.value)}</div>
                      <div style={{ fontSize:9, color:'var(--text-muted)', fontWeight:600, marginTop:2, lineHeight:1.2 }}>{s.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ══ Quick Actions ══ */}
          <div style={{ background:'var(--surface)', borderRadius:16, border:'1px solid var(--border)', padding:'20px 24px', boxShadow:'0 1px 6px rgba(0,0,0,0.04)' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
              <div>
                <div style={{ fontSize:16, fontWeight:800, color:'var(--text-primary)' }}>Quick Actions</div>
                <div style={{ fontSize:12, color:'var(--text-muted)' }}>Shortcuts to essential features</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/app/attendance')} style={{ whiteSpace:'nowrap' }}>
                Go to Attendance
              </button>
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
              {[
                { icon:'login',         label: checkedIn?'Check Out':'Check In', sub:'Mark your attendance',   color:'#16a34a', bg:'#dcfce7', action: handleCheckInOut },
                { icon:'folder_open',   label:'Work Plan',   sub:'Manage your tasks',     color:'#5b58e8', bg:'#eef0ff', action: () => navigate(hasFeat('pm')?'/app/pm':'/app/attendance') },
                { icon:'campaign',      label:'Announcements', sub:'Company updates',     color:'#f59e0b', bg:'#fef3c7', action: () => navigate('/app/notices') },
                { icon:'event_available', label:'Leave',     sub:'View leave balances',   color:'#ec4899', bg:'#fce7f3', action: () => navigate('/app/leave') },
              ].map(a => (
                <div key={a.label} {...clickable(a.action)} aria-disabled={a.icon === 'login' && dayActing ? true : undefined} style={{ background:'var(--surface-alt)', borderRadius:12, padding:'16px', cursor:'pointer', transition:'background .15s' }}
                  onMouseEnter={e => e.currentTarget.style.background='var(--surface-3)'}
                  onMouseLeave={e => e.currentTarget.style.background='var(--surface-alt)'}>
                  <div style={{ width:40, height:40, borderRadius:10, background:a.bg, display:'flex', alignItems:'center', justifyContent:'center', marginBottom:10 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:20, color:a.color }}>{a.icon}</span>
                  </div>
                  <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{a.label}</div>
                  <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>{a.sub}</div>
                </div>
              ))}
            </div>

            {/* WFH + On-leave status */}
            {(stats?.wfh_users?.length > 0 || stats?.on_leave_users?.length > 0) && (
              <div style={{ marginTop:14, paddingTop:14, borderTop:'1px solid var(--border)' }}>
                {stats?.on_leave_users?.length > 0 && (
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                    <span style={{ fontSize:11, color:'var(--text-muted)', fontWeight:600, minWidth:80 }}>On Leave</span>
                    <AvatarStack users={stats.on_leave_users} max={5} size={24} />
                    <span style={{ fontSize:11, color:'var(--text-muted)' }}>{stats.on_leave_users.length} employee{stats.on_leave_users.length>1?'s':''}</span>
                  </div>
                )}
                {stats?.wfh_users?.length > 0 && (
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ fontSize:11, color:'var(--text-muted)', fontWeight:600, minWidth:80 }}>Remote</span>
                    <AvatarStack users={stats.wfh_users} max={5} size={24} />
                    <span style={{ fontSize:11, color:'var(--text-muted)' }}>{stats.wfh_users.length} working remotely</span>
                  </div>
                )}
              </div>
            )}

            {/* Manager: WFH approval */}
            {isMgmt && wfhPending.length > 0 && (
              <div style={{ marginTop:14, paddingTop:14, borderTop:'1px solid var(--border)' }}>
                <div style={{ fontSize:11, fontWeight:700, color:'#f59e0b', marginBottom:6, display:'flex', alignItems:'center', gap:4 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:13 }}>pending_actions</span>
                  {wfhPending.length} WFH request{wfhPending.length>1?'s':''} pending
                </div>
                {wfhPending.slice(0, 2).map(r => (
                  <WFHApprovalRow key={r.id} request={r} onReview={load} />
                ))}
              </div>
            )}

            {/* WFH request button for employees */}
            {!isMgmt && hasFeat('attendance') && (
              <div style={{ marginTop:14 }}>
                {stats?.my_wfh_status === 'pending' ? (
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, fontSize:12, color:'var(--warning)', fontWeight:600 }}>
                    WFH request pending approval
                    {stats?.my_wfh_id && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={handleCancelWFH} disabled={wfhCancelling}>
                        {wfhCancelling ? 'Cancelling…' : 'Cancel'}
                      </button>
                    )}
                  </div>
                ) : stats?.my_wfh_status === 'approved' ? (
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:4, fontSize:12, color:'var(--success)', fontWeight:600 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>check_circle</span>WFH approved for today</div>
                ) : (
                  <button type="button" className="btn btn-sm" onClick={() => setShowWfhModal(true)} style={{ width:'100%', justifyContent:'center', background:'var(--success-bg)', color:'var(--success)', border:'1px solid var(--border)' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>home_work</span>
                    Request Work From Home
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Row 3: My Tasks | Announcements | Events ─────────── */}
        <div id="pm-row" style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:16, marginBottom:16 }}>

          {/* My Tasks */}
          <div style={{ background:'var(--surface)', borderRadius:16, border:'1px solid var(--border)', padding:'18px 20px', boxShadow:'0 1px 6px rgba(0,0,0,0.04)' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
              <div style={{ fontSize:14, fontWeight:800, color:'var(--text-primary)' }}>My Tasks</div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/pm')}>View All</button>
            </div>

            {hasFeat('pm') ? (
              <>
                {/* Tab strip */}
                <div style={{ display:'flex', gap:0, background:'var(--surface-3)', borderRadius:8, overflow:'hidden', marginBottom:12 }}>
                  {[
                    {key:'all',label:`All(${pmTotal})`},
                    {key:'in_progress',label:`In Progress(${pmInProg})`},
                    {key:'completed',label:`Complete(${pmDone})`},
                    {key:'overdue',label:`Overdue(${pmOverdue})`,warn:pmOverdue>0},
                  ].map(tab => (
                    <button type="button" key={tab.key} onClick={() => setPmTaskTab(tab.key)} aria-pressed={pmTaskTab===tab.key}
                      style={{ flex:1, padding:'5px 2px', border:'none', cursor:'pointer', fontSize:9.5, fontWeight:700,
                        background: pmTaskTab===tab.key?'var(--surface)':'transparent',
                        color: pmTaskTab===tab.key?'var(--text-primary)':tab.warn?'var(--danger)':'var(--text-muted)',
                        borderRadius: pmTaskTab===tab.key?6:0, margin: pmTaskTab===tab.key?2:0, boxShadow: pmTaskTab===tab.key?'0 1px 3px rgba(0,0,0,0.1)':undefined }}>
                      {tab.label}
                    </button>
                  ))}
                </div>

                {pmTasksLoad ? <div className="loading-spinner"><div className="spinner" /></div>
                : pmFiltered.length === 0 ? (
                  <div style={{ textAlign:'center', padding:'20px 0', color:'var(--text-muted)', fontSize:12 }}>
                    <span className="material-icons" aria-hidden="true" style={{ display:'block', fontSize:28, marginBottom:4, opacity:0.3 }}>task_alt</span>
                    No tasks here
                  </div>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:8, maxHeight:280, overflowY:'auto' }}>
                    {pmFiltered.slice(0, 6).map(t => {
                      const sc = STATUS_CFG[t.status] || STATUS_CFG.pending
                      const due = fmtDue(t.due_date)
                      const over = isOverdue(t)
                      return (
                        <div key={t.id} {...clickable(() => navigate('/app/pm'))} style={{ display:'flex', gap:10, padding:'10px', background:'var(--surface-alt)', borderRadius:10, cursor:'pointer', borderLeft:`3px solid ${over?'#ef4444':sc.color}` }}>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
                              <span style={{ fontSize:9, fontWeight:700, color:'#8b5cf6', background:'#ede9fe', padding:'1px 5px', borderRadius:4, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:80 }}>{t.project_name||'Project'}</span>
                              <span style={{ fontSize:9, fontWeight:700, color:sc.color, background:sc.bg, padding:'1px 5px', borderRadius:4, marginLeft:'auto' }}>{sc.label}</span>
                            </div>
                            <div style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{t.title}</div>
                            <div style={{ fontSize:11, color:'var(--text-secondary)', marginTop:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', opacity:0.65 }}>{t.description||''}</div>
                          </div>
                          <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:4, flexShrink:0 }}>
                            {due && <span style={{ fontSize:9, fontWeight:700, color:due.color, whiteSpace:'nowrap' }}>{due.text}</span>}
                            {t.assignee && (
                              <div style={{ width:20, height:20, borderRadius:'50%', background:'#5b58e8', display:'flex', alignItems:'center', justifyContent:'center', fontSize:8, fontWeight:800, color:'#fff' }}>
                                {(t.assignee.name||'?').split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign:'center', padding:'24px 0', color:'var(--text-muted)', fontSize:12 }}>
                <span className="material-icons" aria-hidden="true" style={{ display:'block', fontSize:32, marginBottom:6, opacity:0.3 }}>lock</span>
                Project management not enabled
              </div>
            )}
          </div>

          {/* Company Announcements */}
          <div style={{ background:'var(--surface)', borderRadius:16, border:'1px solid var(--border)', padding:'18px 20px', boxShadow:'0 1px 6px rgba(0,0,0,0.04)' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
              <div style={{ fontSize:14, fontWeight:800, color:'var(--text-primary)' }}>Company Announcements</div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/notices')}>View All</button>
            </div>
            {notices.length === 0 ? (
              <div style={{ textAlign:'center', padding:'24px 0', color:'var(--text-muted)', fontSize:12 }}>
                <span className="material-icons" aria-hidden="true" style={{ display:'block', fontSize:30, marginBottom:6, opacity:0.3 }}>campaign</span>
                No announcements
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:0, maxHeight:310, overflowY:'auto' }}>
                {notices.slice(0, 5).map((n, i) => (
                  <div key={n.id} style={{ padding:'10px 0', borderBottom: i < Math.min(notices.length,5)-1 ? '1px solid var(--border)' : 'none', display:'flex', gap:10, alignItems:'flex-start' }}>
                    <div style={{ width:32, height:32, borderRadius:8, background:'#fef3c7', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color:'#f59e0b' }}>campaign</span>
                    </div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)', marginBottom:2 }}>{n.title}</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)', overflow:'hidden', display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical' }}>{n.body}</div>
                    </div>
                    <div style={{ fontSize:9, color:'var(--text-muted)', flexShrink:0, fontWeight:600 }}>{n.time_ago || '—'}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Events */}
          <div style={{ background:'var(--surface)', borderRadius:16, border:'1px solid var(--border)', padding:'18px 20px', boxShadow:'0 1px 6px rgba(0,0,0,0.04)' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
              <div style={{ fontSize:14, fontWeight:800, color:'var(--text-primary)' }}>Upcoming Events</div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/app/notices')}>View Notices</button>
            </div>
            {upcomingEvents.length === 0 ? (
              <div style={{ textAlign:'center', padding:'24px 0', color:'var(--text-muted)', fontSize:12 }}>
                <span className="material-icons" aria-hidden="true" style={{ display:'block', fontSize:30, marginBottom:6, opacity:0.3 }}>event</span>
                No upcoming events
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:0, maxHeight:310, overflowY:'auto' }}>
                {upcomingEvents.map((ev, i) => (
                  <div key={i} style={{ padding:'10px 0', borderBottom: i < upcomingEvents.length-1 ? '1px solid var(--border)':'none', display:'flex', gap:12, alignItems:'center' }}>
                    <div style={{ width:36, height:36, borderRadius:10, background:ev.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:17, color:ev.color }}>{ev.icon}</span>
                    </div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{ev.label}</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)' }}>{ev.sub}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* New joiners */}
            {stats?.new_joiners?.length > 0 && (
              <div style={{ marginTop:14, paddingTop:14, borderTop:'1px solid var(--border)' }}>
                <div style={{ fontSize:11, fontWeight:700, color:'var(--text-primary)', marginBottom:8, display:'flex', alignItems:'center', gap:4 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:14, color:'#16a34a' }}>person_add</span>
                  {stats.new_joiners.length} New Joiner{stats.new_joiners.length>1?'s':''}
                </div>
                {stats.new_joiners.slice(0,3).map(j => (
                  <div key={j.id} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 0' }}>
                    <Avatar user={j} size={26} />
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:11, fontWeight:700, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{j.name}</div>
                      <div style={{ fontSize:10, color:'var(--text-muted)' }}>{j.designation||'Team Member'}</div>
                    </div>
                    <span style={{ fontSize:9, background:'#dcfce7', color:'#15803d', padding:'1px 6px', borderRadius:4, fontWeight:700 }}>New</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Team Summary (managers) ────────────────────────────── */}
        {isMgmt && (
          <TeamSummary
            stats={stats}
            teamMonthly={teamMonthly}
            teamLoading={teamLoading}
            teamError={teamError}
            onRetry={() => loadTeam(calYear, calMonth)}
            calYear={calYear}
            calMonth={calMonth}
            setCalYear={setCalYear}
            setCalMonth={setCalMonth}
          />
        )}

      </div>

      {/* ── WFH Request Modal ─────────────────────────────────────── */}
      {showWfhModal && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000 }} onClick={closeWfhModal}>
          <div role="dialog" aria-modal="true" aria-labelledby="wfh-modal-title" style={{ background:'var(--surface)', borderRadius:16, padding:28, width:420, maxWidth:'90vw', boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:20 }}>
              <div style={{ width:44, height:44, borderRadius:12, background:'var(--info-bg)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:22, color:'var(--info)' }}>home_work</span>
              </div>
              <div>
                <div id="wfh-modal-title" style={{ fontSize:16, fontWeight:800, color:'var(--text-primary)' }}>Request Work From Home</div>
                <div style={{ fontSize:12, color:'var(--text-muted)' }}>For today · {new Date().toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' })}</div>
              </div>
            </div>
            <div style={{ marginBottom:16 }}>
              <label htmlFor="wfh-reason" style={{ fontSize:12, fontWeight:600, color:'var(--text-secondary)', display:'block', marginBottom:6 }}>Reason (optional)</label>
              <textarea
                id="wfh-reason"
                autoFocus
                value={wfhReason}
                onChange={e => setWfhReason(e.target.value)}
                placeholder="e.g., Personal work, health reason…"
                rows={3}
                style={{ width:'100%', padding:'10px 12px', border:'1px solid var(--border)', borderRadius:10, fontSize:13, color:'var(--text-primary)', background:'var(--surface-alt)', resize:'none', outline:'none', fontFamily:'inherit', boxSizing:'border-box' }}
              />
            </div>
            {wfhMsg && (
              <div role={wfhMsg.ok ? 'status' : 'alert'} style={{ padding:'8px 12px', borderRadius:8, background: wfhMsg.ok ? 'var(--success-bg)' : 'var(--danger-bg)', color: wfhMsg.ok ? 'var(--success)' : 'var(--danger)', fontSize:12, fontWeight:600, marginBottom:14 }}>
                {wfhMsg.text}
              </div>
            )}
            <div style={{ display:'flex', gap:10 }}>
              <button type="button" className="btn btn-secondary" onClick={closeWfhModal} style={{ flex:1, justifyContent:'center' }}>
                {wfhDone ? 'Close' : 'Cancel'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleWFHRequest} disabled={wfhActing || wfhDone} style={{ flex:1, justifyContent:'center' }}>
                {wfhActing ? 'Submitting…' : wfhDone ? 'Submitted' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
