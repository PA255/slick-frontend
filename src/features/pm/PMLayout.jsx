import React, { useEffect, useState } from 'react'
import { NavLink, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import PMDashboard     from './PMDashboard'
import PMProjects      from './PMProjects'
import PMProjectDetail from './PMProjectDetail'
import PMTasks         from './PMTasks'
import PMTickets       from './PMTickets'
import PMAssets        from './PMAssets'
import PMMembers       from './PMMembers'
import PMClients       from './PMClients'
import PMRoles         from './PMRoles'
import { PMPermProvider, usePMPerm } from './PMPermContext'

// ── Nav definition ────────────────────────────────────────────────────────────
// module: null = always visible, otherwise checked via can(module)
const NAV_DEF = [
  { to: 'dashboard', label: 'Overview',    icon: 'space_dashboard',     module: null },
  { to: 'projects',  label: 'Projects',    icon: 'folder_open',          module: 'projects' },
  { to: 'tasks',     label: 'Tasks',       icon: 'task_alt',             module: 'tasks' },
  { to: 'tickets',   label: 'Tickets',     icon: 'confirmation_number',  module: 'tickets' },
  { to: 'assets',    label: 'Assets',      icon: 'inventory_2',          module: 'assets' },
  { to: 'members',   label: 'Members',     icon: 'group',                module: 'members' },
  { to: 'clients',   label: 'Clients',     icon: 'groups',               module: null },
  { to: 'roles',     label: 'Roles',       icon: 'manage_accounts',      module: null, adminOnly: true },
]

// Narrow-screen detection (no CSS media queries available for inline styles)
function useIsNarrow(query = '(max-width: 900px)') {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false)
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia(query)
    const onChange = () => setNarrow(mq.matches)
    onChange()
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange)
    return () => { mq.removeEventListener ? mq.removeEventListener('change', onChange) : mq.removeListener(onChange) }
  }, [query])
  return narrow
}

// ── Inner layout (has access to perm context) ─────────────────────────────────
function PMLayoutInner() {
  const { can, isAdmin, loading: permLoading, roleName } = usePMPerm()
  const [selectedProject, setSelectedProject] = useState(null)
  const navigate = useNavigate()
  const narrow = useIsNarrow()

  // Route guard: same rules as the nav filter; unauthorised URLs bounce to the PM dashboard
  const allowed = (module, adminOnly) => {
    if (adminOnly) return isAdmin
    if (!module) return true
    return isAdmin || can(module)
  }
  const guard = (module, el, adminOnly = false) =>
    allowed(module, adminOnly) ? el : <Navigate to="/app/pm/dashboard" replace />

  // Filter nav: adminOnly items only for admins; module-gated items require that permission
  const visibleNav = NAV_DEF.filter(n => {
    if (n.adminOnly) return isAdmin
    if (!n.module) return true
    if (isAdmin) return true
    return can(n.module)
  })

  return (
    <div style={{ display: 'flex', flexDirection: narrow ? 'column' : 'row', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}>
      {/* ── Sidebar (horizontal strip on narrow screens) ── */}
      <aside style={narrow ? {
        flexShrink: 0,
        borderBottom: '1px solid var(--border)',
        background: 'var(--surface)',
        display: 'flex', flexDirection: 'row', alignItems: 'center',
        overflowX: 'auto', overflowY: 'hidden',
      } : {
        width: 220, flexShrink: 0,
        borderRight: '1px solid var(--border)',
        background: 'var(--surface)',
        display: 'flex', flexDirection: 'column',
        overflowY: 'auto',
      }}>
        {/* Sidebar header */}
        {!narrow && <div style={{ padding: '20px 16px 14px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ color: '#fff', fontSize: 16 }}>folder_special</span>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>Project Mgmt</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Workspace</div>
            </div>
          </div>
          {/* Role badge under header */}
          {!permLoading && roleName && (
            <div style={{ marginTop: 10, padding: '5px 10px', borderRadius: 8, background: 'var(--accent-light)', fontSize: 11, fontWeight: 600, color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>shield</span>
              {roleName}
            </div>
          )}
          {!permLoading && isAdmin && (
            <div style={{ marginTop: 10, padding: '5px 10px', borderRadius: 8, background: 'var(--danger-bg)', fontSize: 11, fontWeight: 600, color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>admin_panel_settings</span>
              Admin
            </div>
          )}
        </div>}

        {/* Nav items */}
        <nav aria-label="Project management" style={narrow ? { padding: '6px 8px', display: 'flex', gap: 2, flexShrink: 0 } : { padding: '10px 8px', flex: 1 }}>
          {!permLoading && visibleNav.map(n => (
            <NavLink
              key={n.to}
              to={`/app/pm/${n.to}`}   // absolute: React Router 7 resolves relative links in splat routes from the full URL
              onClick={() => { if (n.to === 'projects') setSelectedProject(null) }}
              style={({ isActive }) => ({
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 12px', borderRadius: 9,
                textDecoration: 'none', fontSize: 13, marginBottom: narrow ? 0 : 2,
                whiteSpace: 'nowrap', flexShrink: 0,
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                background: isActive ? 'var(--accent-light)' : 'transparent',
                fontWeight: isActive ? 600 : 400,
                transition: 'all .12s',
              })}
              onMouseEnter={e => { if (!e.currentTarget.getAttribute('aria-current')) e.currentTarget.style.background = 'var(--surface-2)' }}
              onMouseLeave={e => { if (!e.currentTarget.getAttribute('aria-current')) e.currentTarget.style.background = 'transparent' }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>

        {/* Sidebar footer */}
        {!narrow && <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>lock</span>
            {isAdmin ? 'Full access' : roleName ? `${roleName} role` : 'View only'}
          </div>
        </div>}
      </aside>

      {/* ── Main content ── */}
      <div style={{ flex: 1, overflowY: 'auto', minWidth: 0, minHeight: 0 }}>
        {permLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 60 }} role="status" aria-label="Loading permissions">
            <div className="spinner" />
          </div>
        ) : (
        <Routes>
          <Route path="dashboard" element={
            <PMDashboard onSelectProject={p => { setSelectedProject(p); navigate('/app/pm/projects') }} />
          } />
          <Route path="projects" element={guard('projects',
            <>
              <PMProjects onSelectProject={setSelectedProject} />
              {selectedProject && (
                <PMProjectDetail
                  project={selectedProject}
                  onClose={() => setSelectedProject(null)}
                  onUpdateStatus={s => setSelectedProject(p => ({ ...p, status: s }))}
                />
              )}
            </>
          )} />
          <Route path="tasks"   element={guard('tasks',   <PMTasks />)} />
          <Route path="tickets" element={guard('tickets', <PMTickets />)} />
          <Route path="assets"  element={guard('assets',  <PMAssets />)} />
          <Route path="members" element={guard('members', <PMMembers />)} />
          <Route path="clients" element={guard(null,      <PMClients />)} />
          <Route path="roles"   element={guard(null,      <PMRoles />, true)} />
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="*" element={<Navigate to="/app/pm/dashboard" replace />} />
        </Routes>
        )}
      </div>
    </div>
  )
}

// ── Exported layout — wraps inner in permission provider ──────────────────────
export default function PMLayout() {
  return (
    <PMPermProvider>
      <PMLayoutInner />
    </PMPermProvider>
  )
}
