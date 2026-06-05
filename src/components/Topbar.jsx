import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'
import { useTheme } from '../context/ThemeContext'

function initials(name) {
  if (!name) return 'U'
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

export default function Topbar() {
  const { user, logout } = useAuth()
  const perms = usePermissions()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const navClass = ({ isActive }) => `top-nav-item${isActive ? ' active' : ''}`

  return (
    <div className="top-header">
      {/* Brand Logo on Left */}
      <div className="header-brand-block" onClick={() => navigate('/app/dashboard')}>
        <div className="header-logo-mark">V</div>
        <div className="header-brand-text">
          <span className="brand-name">Vyom</span>
          <span className="brand-sub">Workspace</span>
        </div>
      </div>

      {/* Center Navigation Links (Horizontal Menu) */}
      <nav className="header-nav">
        <NavLink to="/app/dashboard" className={navClass}>Dashboard</NavLink>
        <NavLink to="/app/time" className={navClass}>Time Tracking</NavLink>
        <NavLink to="/app/leave" className={navClass}>Leaves</NavLink>
        {perms.nav.users && (
          <NavLink to="/app/users" className={navClass}>People</NavLink>
        )}
        {perms.nav.attendance && (
          <NavLink to="/app/attendance" className={navClass}>Attendance</NavLink>
        )}
        {perms.nav.subscription && (
          <NavLink to="/app/subscription" className={navClass}>Subscription</NavLink>
        )}
        <NavLink to="/app/profile" className={navClass}>My Profile</NavLink>
      </nav>

      {/* Right Controls */}
      <div className="header-right">
        {/* Theme Toggle */}
        <button className="topbar-icon-btn" onClick={toggleTheme} title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}>
          <span className="material-icons" style={{ fontSize: 18 }}>{theme === 'dark' ? 'light_mode' : 'dark_mode'}</span>
        </button>

        {/* Notifications */}
        <button className="topbar-icon-btn" title="Notifications">
          <span className="material-icons" style={{ fontSize: 18 }}>notifications</span>
          <span className="notif-dot" />
        </button>

        {/* User Profile dropdown */}
        <div className="header-user-block">
          <div className="header-avatar">{initials(user?.name)}</div>
          <div className="header-user-info">
            <span className="name">{user?.name || 'User'}</span>
            <span className="role">{user?.role?.toUpperCase() || 'MEMBER'}</span>
          </div>
          <button className="header-logout-btn" onClick={() => { logout(); navigate('/') }} title="Logout">
            <span className="material-icons" style={{ fontSize: 16 }}>logout</span>
          </button>
        </div>
      </div>
    </div>
  )
}
