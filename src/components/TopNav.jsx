import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'
import { useTheme } from '../context/ThemeContext'
import NotificationBell from './NotificationBell'
import Logo from './Logo'
import { getDashboardStats } from '../features/dashboard/api'
import { reviewCounts } from '../features/shifts/api'

function initials(name) {
  if (!name) return 'U'
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

const ROLE_COLORS = {
  admin: '#16a34a', ceo: '#b45309', manager: '#d97706', hr: '#db2777', member: '#3431cc',
}
const ROLE_LABELS = {
  admin: 'Admin', ceo: 'CEO', manager: 'Manager', hr: 'HR', member: 'Member',
}

function NavItem({ to, icon, label, badge = 0 }) {
  const full = badge > 0 ? `${label}, ${badge} waiting for review` : label
  return (
    <NavLink
      to={to}
      title={full}
      aria-label={full}
      className={({ isActive }) => `snav-item${isActive ? ' active' : ''}`}
      end={to === '/app/dashboard'}
      style={badge > 0 ? { position: 'relative' } : undefined}
    >
      <span className="material-icons snav-icon" aria-hidden="true">{icon}</span>
      {badge > 0 && (
        <span aria-hidden="true" style={{ position: 'absolute', top: 2, left: 30, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, pointerEvents: 'none' }}>
          {badge > 99 ? '99+' : badge}
        </span>
      )}
      <span className="snav-label">{label}</span>
    </NavLink>
  )
}

export default function TopNav() {
  const { user, logout } = useAuth()
  const perms = usePermissions()
  const navigate = useNavigate()
  const { isDark, toggleTheme } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  const roleColor = ROLE_COLORS[perms.role] || '#3431cc'
  const roleLabel = user?.custom_role_name || ROLE_LABELS[perms.role] || perms.role

  const hasFeat = useCallback(key => {
    if (key === 'pm') return user?.plan_has_pm !== false
    return !user?.plan_features?.length || user.plan_features.includes(key)
  }, [user])

  // ── Open attendance reviews (badge on Shifts) ─────────────────────────────
  const [reviewOpen, setReviewOpen] = useState(0)
  const canSeeShifts = (perms.nav.shifts || perms.isMgmt) && hasFeat('attendance')
  useEffect(() => {
    if (!canSeeShifts) return
    const fetchCounts = () => reviewCounts().then(r => setReviewOpen(r.data?.total || 0)).catch(() => {})
    fetchCounts()
    window.addEventListener('focus', fetchCounts)
    document.addEventListener('slick:review-changed', fetchCounts)
    return () => {
      window.removeEventListener('focus', fetchCounts)
      document.removeEventListener('slick:review-changed', fetchCounts)
    }
  }, [canSeeShifts])

  // ── Attendance timer ──────────────────────────────────────────────────────
  const [timerCheckIn, setTimerCheckIn] = useState(null)
  const [timerBase,    setTimerBase]    = useState(0)
  const [timerStatus,  setTimerStatus]  = useState(null)
  const [timerTick,    setTimerTick]    = useState(new Date())

  const fetchAttendance = useCallback(async () => {
    if (!user) return
    try {
      const res = await getDashboardStats()
      const s = res.data
      const isActive  = s?.my_status === 'present' || s?.my_status === 'late'
      const isStopped = s?.my_status === 'checked_out'
      setTimerCheckIn(isActive ? s.my_check_in : null)
      setTimerBase(s?.my_hours_today ?? 0)
      setTimerStatus(isActive ? 'active' : isStopped ? 'stopped' : null)
    } catch (_) {}
  }, [user])

  useEffect(() => { fetchAttendance() }, [fetchAttendance])

  useEffect(() => {
    const onFocus  = () => fetchAttendance()
    const onVis    = () => { if (!document.hidden) fetchAttendance() }
    const onChange = () => fetchAttendance()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    document.addEventListener('slick:attendance-changed', onChange)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
      document.removeEventListener('slick:attendance-changed', onChange)
    }
  }, [fetchAttendance])

  useEffect(() => {
    if (timerStatus !== 'active') return
    const t = setInterval(() => setTimerTick(new Date()), 1000)
    return () => clearInterval(t)
  }, [timerStatus])

  const elapsedStr = useMemo(() => {
    if (!timerStatus) return null
    let totalSecs = Math.round(timerBase * 3600)
    if (timerStatus === 'active' && timerCheckIn) {
      const [h, m] = timerCheckIn.split(':').map(Number)
      const start = new Date(); start.setHours(h, m, 0, 0)
      if (start > timerTick) start.setDate(start.getDate() - 1)   // night shift that began yesterday
      totalSecs += Math.max(0, Math.floor((timerTick - start) / 1000))
    }
    const hh = Math.floor(totalSecs / 3600)
    const mm = Math.floor((totalSecs % 3600) / 60)
    const ss = totalSecs % 60
    return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`
  }, [timerBase, timerCheckIn, timerStatus, timerTick])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false) }
    const onKey  = e => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  return (
    <>
      {/* ══════════════════════════════════════════════════════
          LEFT SIDEBAR  (MEDIX style — rounded right, icon circles)
      ══════════════════════════════════════════════════════ */}
      <aside className="snav">
        {/* Main nav icons */}
        <nav className="snav-list" aria-label="Main">
          <NavItem to="/app/dashboard"    icon="space_dashboard"   label="Dashboard" />

          {perms.nav.time && hasFeat('time_tracking') && (
            <NavItem to="/app/time"        icon="schedule"          label="Time" />
          )}
          {perms.nav.leave && hasFeat('leave') && (
            <NavItem to="/app/leave"       icon="event_busy"        label="Leave" />
          )}
          {perms.nav.users && hasFeat('users') && (
            <NavItem to="/app/users"       icon="group"             label="People" />
          )}
          {perms.nav.attendance && hasFeat('attendance') && (
            <NavItem to="/app/attendance"  icon="how_to_reg"        label="Attendance" />
          )}
          {(perms.nav.shifts || perms.isMgmt) && hasFeat('attendance') && (
            <NavItem to="/app/shifts"      icon="calendar_month"    label="Shifts" badge={reviewOpen} />
          )}
          {(perms.nav.contractors || perms.canManageContractors) && hasFeat('contractors') && (
            <NavItem to="/app/contractors" icon="engineering"       label="Contractors" />
          )}
          {perms.nav.subscription && hasFeat('subscription') && (
            <NavItem to="/app/subscription" icon="workspace_premium" label="Billing" />
          )}
          {perms.nav.finance && hasFeat('salary') && (
            <NavItem to="/app/finance"     icon="payments"          label="Finance" />
          )}
          {perms.nav.directory && hasFeat('directory') && (
            <NavItem to="/app/directory"   icon="contacts"          label="Directory" />
          )}
          {perms.nav.notices && hasFeat('notices') && (
            <NavItem to="/app/notices"     icon="campaign"          label="Notices" />
          )}
          {perms.canViewPM && hasFeat('pm') && (
            <NavItem to="/app/pm"          icon="folder_special"    label="Projects" />
          )}
        </nav>

        {/* Bottom — settings, help, logout */}
        <div className="snav-bottom">
          {(perms.isAdmin || perms.isCEO) && (
            <button className="snav-bottom-btn" onClick={() => navigate('/app/settings')} title="Settings">
              <span className="material-icons" aria-hidden="true" style={{ fontSize:20, flexShrink:0 }}>settings</span>
              <span className="snav-btn-label">Settings</span>
            </button>
          )}
          <button className="snav-bottom-btn" onClick={() => navigate('/app/profile')} title="My Profile">
            <span className="material-icons" aria-hidden="true" style={{ fontSize:20, flexShrink:0 }}>help_outline</span>
            <span className="snav-btn-label">Help</span>
          </button>
          <button className="snav-bottom-btn snav-logout" onClick={() => { logout(); navigate('/') }} title="Sign out">
            <span className="material-icons" aria-hidden="true" style={{ fontSize:20, flexShrink:0 }}>logout</span>
            <span className="snav-btn-label">Sign out</span>
          </button>
        </div>
      </aside>

      {/* ══════════════════════════════════════════════════════
          TOP BAR  (MEDIX style — logo left, actions right)
      ══════════════════════════════════════════════════════ */}
      <header className="tbar">
        {/* Left: logo + brand + optional timer */}
        <div className="tbar-left">
          <NavLink to="/app/dashboard" className="tbar-brand" aria-label="Slick — go to dashboard">
            <Logo size={32} />
          </NavLink>

          {/* Attendance timer badge */}
          {elapsedStr && (() => {
            const active = timerStatus === 'active'
            const clr = active ? 'var(--success)' : 'var(--danger)'
            const bg  = active ? 'var(--success-bg)' : 'var(--danger-bg)'
            return (
              <div
                role="timer"
                aria-label={active ? `Checked in, ${elapsedStr} worked today` : `Checked out, ${elapsedStr} worked today`}
                style={{ display:'flex', alignItems:'center', gap:7, background:bg, borderRadius:999, padding:'5px 12px', marginLeft:16, flexShrink:0 }}
              >
                <div style={{ width:6, height:6, borderRadius:'50%', background:clr }} aria-hidden="true" />
                <span style={{ fontFamily:'var(--font-mono)', fontSize:12, fontWeight:700, color:clr, letterSpacing:'0.04em', fontVariantNumeric:'tabular-nums' }}>{elapsedStr}</span>
              </div>
            )
          })()}
        </div>

        {/* Right: theme + settings + bell + profile */}
        <div className="tbar-right">
          {/* Theme toggle */}
          <button className="tbar-btn" onClick={toggleTheme} title={isDark ? 'Light mode' : 'Dark mode'} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:19 }}>
              {isDark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          {/* Notification bell */}
          <NotificationBell />

          {/* Profile chip */}
          <div ref={menuRef} style={{ position:'relative' }}>
            <button
              type="button"
              className="tbar-profile"
              onClick={() => setMenuOpen(o => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Account menu for ${user?.name || 'user'}`}
            >
              {/* Avatar */}
              <div className="tbar-avatar" style={{ background: user?.profile_picture ? 'transparent' : roleColor }}>
                {user?.profile_picture
                  ? <img src={user.profile_picture} alt={user.name}
                      style={{ width:'100%', height:'100%', objectFit:'cover', borderRadius:'50%' }}
                      onError={e => { e.currentTarget.style.display='none'; e.currentTarget.parentElement.style.background=roleColor; e.currentTarget.parentElement.textContent=initials(user?.name) }} />
                  : initials(user?.name)}
              </div>
              {/* Name + role */}
              <div className="tbar-profile-text">
                <span className="tbar-profile-name">{user?.name || 'User'}</span>
                <span className="tbar-profile-role" style={{ color: roleColor }}>{roleLabel}</span>
              </div>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--text-muted)' }}>
                {menuOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {/* Dropdown menu */}
            {menuOpen && (
              <div role="menu" aria-label="Account" style={{ position:'absolute', top:'calc(100% + 10px)', right:0, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, boxShadow:'var(--shadow-lg)', minWidth:220, zIndex:999, overflow:'hidden' }}>
                <div style={{ padding:'14px 16px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ width:38, height:38, borderRadius:'50%', flexShrink:0, background:user?.profile_picture?'transparent':roleColor, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, color:'#fff', overflow:'hidden' }}>
                    {user?.profile_picture ? <img src={user.profile_picture} alt={user.name} style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : initials(user?.name)}
                  </div>
                  <div>
                    <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)' }}>{user?.name || 'User'}</div>
                    <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>{user?.email}</div>
                  </div>
                </div>

                {[
                  { label:'My Profile',          icon:'account_circle',         action:()=>navigate('/app/profile') },
                  ...(perms.isAdmin||perms.isCEO ? [{ label:'Settings', icon:'tune', action:()=>navigate('/app/settings') }] : []),
                  ...(perms.canViewDevices ? [{ label:'Devices', icon:'devices', action:()=>navigate('/app/devices') }] : []),
                  ...(perms.nav.geofence && hasFeat('geofence') ? [{ label:'Location', icon:'location_on', action:()=>navigate('/app/geofence') }] : []),
                  { label:'My Devices',           icon:'devices',                action:()=>navigate('/app/profile?tab=device-diary') },
                  { label:'FnF Settlement',       icon:'account_balance_wallet', action:()=>navigate('/app/profile?tab=fnf') },
                  { label:'Policy Documents',     icon:'folder_open',            action:()=>navigate('/app/documents') },
                ].map(item => (
                  <button key={item.label}
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); item.action() }}
                    style={{ width:'100%', display:'flex', alignItems:'center', gap:10, padding:'10px 16px', background:'none', border:'none', cursor:'pointer', fontSize:13, color:'var(--text-primary)', textAlign:'left' }}
                    onMouseEnter={e => e.currentTarget.style.background='var(--surface-2)'}
                    onMouseLeave={e => e.currentTarget.style.background='none'}
                  >
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--text-muted)' }}>{item.icon}</span>
                    {item.label}
                  </button>
                ))}

                <div style={{ height:1, background:'var(--border)' }} />
                <button
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); logout(); navigate('/') }}
                  style={{ width:'100%', display:'flex', alignItems:'center', gap:10, padding:'10px 16px', background:'none', border:'none', cursor:'pointer', fontSize:13, color:'var(--danger)', textAlign:'left' }}
                  onMouseEnter={e => e.currentTarget.style.background='var(--danger-bg)'}
                  onMouseLeave={e => e.currentTarget.style.background='none'}
                >
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>logout</span>
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  )
}
