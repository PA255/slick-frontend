import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'
import { useTheme } from '../context/ThemeContext'

function initials(name) {
  if (!name) return 'U'
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

const ROLE_COLORS = {
  admin:   '#10b981',
  ceo:     '#8b5cf6',
  manager: '#f59e0b',
  hr:      '#ec4899',
  member:  '#6366f1',
}
const ROLE_LABELS = {
  admin: 'Admin', ceo: 'CEO', manager: 'Manager', hr: 'HR', member: 'Member',
}

export default function TopNav() {
  const { user, logout } = useAuth()
  const perms = usePermissions()
  const navigate = useNavigate()
  const { isDark, toggleTheme } = useTheme()

  const roleColor = ROLE_COLORS[perms.role] || '#6366f1'
  const roleLabel = ROLE_LABELS[perms.role] || perms.role

  const navCls = ({ isActive }) => `nav-pill${isActive ? ' active' : ''}`

  return (
    <header className="top-nav">
      {/* ── Brand ── */}
      <div className="top-nav-logo" onClick={() => navigate('/app/dashboard')}>
        <img src="/logo.png" alt="Slick" className="top-nav-logo-img" />
        <span className="top-nav-brand" style={{
          background: 'linear-gradient(90deg, #FBFF2C 0%, #b040ff 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
        }}>Slick</span>
      </div>

      <div className="top-nav-sep" />

      {/* ── Navigation pills ── */}
      <nav className="top-nav-items">
        <NavLink to="/app/dashboard" className={navCls}>
          <span className="material-icons">dashboard</span>
          Dashboard
        </NavLink>

        <NavLink to="/app/time" className={navCls}>
          <span className="material-icons">schedule</span>
          Time
        </NavLink>

        <NavLink to="/app/leave" className={navCls}>
          <span className="material-icons">event_busy</span>
          Leave
          <span className="nav-count">4</span>
        </NavLink>

        {perms.nav.users && (
          <NavLink to="/app/users" className={navCls}>
            <span className="material-icons">group</span>
            People
          </NavLink>
        )}

        {perms.nav.attendance && (
          <NavLink to="/app/attendance" className={navCls}>
            <span className="material-icons">how_to_reg</span>
            Attendance
          </NavLink>
        )}

        {perms.nav.subscription && (
          <NavLink to="/app/subscription" className={navCls}>
            <span className="material-icons">workspace_premium</span>
            Billing
          </NavLink>
        )}

        <NavLink to="/app/finance" className={navCls}>
          <span className="material-icons">payments</span>
          Finance
        </NavLink>

        <NavLink to="/app/profile" className={navCls}>
          <span className="material-icons">account_circle</span>
          Profile
        </NavLink>
      </nav>

      {/* ── Right actions ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {/* Theme toggle */}
        <button
          className="top-nav-action"
          onClick={toggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          style={{ position: 'relative' }}
        >
          <span className="material-icons" style={{ fontSize: 18, transition: 'transform .3s', transform: isDark ? 'rotate(0deg)' : 'rotate(180deg)' }}>
            {isDark ? 'light_mode' : 'dark_mode'}
          </span>
        </button>

        {/* Notifications */}
        <button className="top-nav-action" title="Notifications">
          <span className="material-icons">notifications_none</span>
        </button>

        {/* User chip */}
        <div className="top-nav-user">
          <div className="top-nav-avatar" style={{ background: roleColor }}>
            {initials(user?.name)}
          </div>
          <div className="top-nav-user-info">
            <div className="top-nav-user-name">{user?.name?.split(' ')[0] || 'User'}</div>
            <div className="top-nav-user-role" style={{ color: roleColor }}>{roleLabel}</div>
          </div>
          <button
            className="top-nav-action"
            style={{ border: 'none', background: 'none', marginLeft: 2 }}
            onClick={() => { logout(); navigate('/') }}
            title="Sign out"
          >
            <span className="material-icons" style={{ fontSize: 15, color: 'var(--text-muted)' }}>logout</span>
          </button>
        </div>
      </div>
    </header>
  )
}
