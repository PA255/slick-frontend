import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'

function initials(name) {
  if (!name) return 'U'
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

const ROLE_BADGE = {
  admin:   { bg: '#e8f5e9', color: '#107c41', label: 'Admin' },
  ceo:     { bg: '#f0e6ff', color: '#6b21a8', label: 'CEO' },
  manager: { bg: '#fff4ce', color: '#835c00', label: 'Manager' },
  hr:      { bg: '#fce7f3', color: '#9d174d', label: 'HR' },
  member:  { bg: '#deeeff', color: '#0078d4', label: 'Member' },
}

export default function Sidebar() {
  const { user, logout } = useAuth()
  const perms = usePermissions()
  const navigate = useNavigate()
  const badge = ROLE_BADGE[perms.role] || ROLE_BADGE.member

  const navClass = ({ isActive }) => `nav-item${isActive ? ' active' : ''}`

  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <img src="/logo.png" alt="Slick" className="sidebar-logo" />
        <div className="sidebar-brand-block">
          <span className="sidebar-brand">Slick</span>
          <span className="sidebar-brand-sub">HR Platform</span>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-label">My Work</div>
        <NavLink to="/app/dashboard" className={navClass}>
          <span className="material-icons">dashboard</span>Dashboard
        </NavLink>
        <NavLink to="/app/time" className={navClass}>
          <span className="material-icons">schedule</span>Time Tracking
        </NavLink>
        <NavLink to="/app/leave" className={navClass}>
          <span className="material-icons">event_busy</span>Leave Management
          <span className="nav-badge">4</span>
        </NavLink>

        {/* PEOPLE — admin, hr, manager */}
        {(perms.nav.users || perms.nav.attendance) && (
          <div className="nav-section-label">People</div>
        )}
        {perms.nav.users && (
          <NavLink to="/app/users" className={navClass}>
            <span className="material-icons">group</span>User Management
          </NavLink>
        )}
        {perms.nav.attendance && (
          <NavLink to="/app/attendance" className={navClass}>
            <span className="material-icons">how_to_reg</span>Attendance
          </NavLink>
        )}

        {/* ACCOUNT */}
        <div className="nav-section-label">Account</div>
        {perms.nav.subscription && (
          <NavLink to="/app/subscription" className={navClass}>
            <span className="material-icons">workspace_premium</span>Subscription
          </NavLink>
        )}
        <NavLink to="/app/profile" className={navClass}>
          <span className="material-icons">account_circle</span>My Profile
        </NavLink>

        <div className="nav-section-label">Settings</div>
        <div className="nav-item" style={{ cursor: 'default', color: 'var(--text-muted)' }}>
          <span className="material-icons">settings</span>Settings
        </div>
      </nav>

      <div className="sidebar-footer">
        <div className="user-avatar">{initials(user?.name || 'U')}</div>
        <div className="sidebar-user-info">
          <div className="name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {user?.name || 'User'}
            <span style={{
              background: badge.bg,
              color: badge.color,
              fontSize: 9,
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: 10,
              textTransform: 'uppercase',
            }}>
              {badge.label}
            </span>
          </div>
          <div className="email">{user?.email || ''}</div>
        </div>
        <button className="logout-btn" onClick={() => { logout(); navigate('/') }} title="Logout">
          <span className="material-icons" style={{ fontSize: 18 }}>logout</span>
        </button>
      </div>
    </div>
  )
}
