import React, { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { ConfirmProvider } from './context/ConfirmContext'
import TopNav from './components/TopNav'
import ErrorBoundary from './components/ErrorBoundary'
import { PageLoader, NotFound } from './components/StateScreens'
import Login from './features/auth/Login'

// Screens load on first visit, so sign-in doesn't download the whole app.
// After a deploy, an open tab may ask for a chunk that no longer exists — reload once to get the new build.
function lazyScreen(load) {
  const key = 'slick_chunk_reload'
  return lazy(() => load().then(mod => {
    sessionStorage.removeItem(key)
    return mod
  }).catch(err => {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1')
      window.location.reload()
      return new Promise(() => {})
    }
    sessionStorage.removeItem(key)
    throw err
  }))
}

const Dashboard        = lazyScreen(() => import('./features/dashboard/Dashboard'))
const UserManagement   = lazyScreen(() => import('./features/users/UserManagement'))
const TimeTracking     = lazyScreen(() => import('./features/time-tracking/TimeTracking'))
const Attendance       = lazyScreen(() => import('./features/attendance/Attendance'))
const Shifts           = lazyScreen(() => import('./features/shifts/Shifts'))
const Contractors      = lazyScreen(() => import('./features/contractors/Contractors'))
const LeaveManagement  = lazyScreen(() => import('./features/leave/LeaveManagement'))
const Subscription     = lazyScreen(() => import('./features/subscription/Subscription'))
const Profile          = lazyScreen(() => import('./features/profile/Profile'))
const AdminLogin       = lazyScreen(() => import('./features/admin/AdminLogin'))
const AdminDashboard   = lazyScreen(() => import('./features/admin/AdminDashboard'))
const Finance          = lazyScreen(() => import('./features/salary/Finance'))
const Directory        = lazyScreen(() => import('./features/directory/Directory'))
const Geofence         = lazyScreen(() => import('./features/geofence/Geofence'))
const Notices          = lazyScreen(() => import('./features/notices/Notices'))
const Documents        = lazyScreen(() => import('./features/documents/Documents'))
const ExitManagement   = lazyScreen(() => import('./features/exit/ExitManagement'))
const OrgSettings      = lazyScreen(() => import('./features/settings/OrgSettings'))
const DeviceManagement = lazyScreen(() => import('./features/devices/DeviceManagement'))
const PMLayout         = lazyScreen(() => import('./features/pm/PMLayout'))
const Messenger        = lazyScreen(() => import('./features/messenger/Messenger'))

const TITLES = {
  dashboard: 'Dashboard', users: 'People', time: 'Time', attendance: 'Attendance', shifts: 'Shifts', contractors: 'Contractors',
  leave: 'Leave', subscription: 'Billing', finance: 'Finance', profile: 'My profile',
  directory: 'Directory', geofence: 'Locations', notices: 'Notices', documents: 'Documents',
  exit: 'Exit management', devices: 'Devices', settings: 'Settings', pm: 'Projects',
  messenger: 'Messenger', admin: 'Platform admin',
}

// Browser-tab title per screen + scroll back to top on navigation
function RouteEffects() {
  const { pathname } = useLocation()
  useEffect(() => {
    const parts = pathname.split('/').filter(Boolean)
    const key = parts[0] === 'app' ? parts[1] : parts[0]
    document.title = TITLES[key] ? `${TITLES[key]} · Slick` : 'Slick — HR Workspace'
    document.querySelector('.main-content')?.scrollTo(0, 0)
  }, [pathname])
  return null
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return <PageLoader fullscreen label="Signing you in" />
  if (!isAuthenticated) return <Navigate to="/" replace />
  return children
}

function readAdminSession() {
  try {
    const admin = JSON.parse(localStorage.getItem('vyom_admin') || 'null')
    return admin?.token ? admin : null
  } catch {
    return null
  }
}

function AdminProtectedRoute({ children }) {
  if (!readAdminSession()) {
    localStorage.removeItem('vyom_admin')
    return <Navigate to="/admin" replace />
  }
  return children
}

// Core pages every plan includes; everything else is a plan module
const CORE_FEATURES = ['users', 'subscription', 'dashboard', 'reports']

// Redirects to dashboard if the org's plan doesn't include this feature key.
// Prefers the modules from /auth/permissions (fresh on every load) over the sign-in copy.
function PlanRoute({ feature, children }) {
  const { user, permissions } = useAuth()
  if (CORE_FEATURES.includes(feature)) return children
  const modules = permissions?.modules
  if (Array.isArray(modules)) {
    return modules.includes(feature) ? children : <Navigate to="/app/dashboard" replace />
  }
  const feats = user?.plan_features
  if (!feats?.length || feats.includes(feature)) return children
  return <Navigate to="/app/dashboard" replace />
}

// Admin/CEO see a reminder on every page once the subscription has lapsed
function SubscriptionBanner() {
  const { user, permissions } = useAuth()
  const sub = permissions?.subscription
  if (!sub || !['admin', 'ceo'].includes(user?.role)) return null
  if (sub.status !== 'past_due' && sub.status !== 'expired') return null
  const fmt = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const expired = sub.status === 'expired'
  return (
    <div role="status" className="subscription-lapse-banner" style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', fontSize: 13,
      background: expired ? 'var(--danger-bg)' : 'var(--warning-bg)',
      borderBottom: `1px solid ${expired ? 'var(--danger)' : 'var(--warning)'}`,
      color: 'var(--text-primary)',
    }}>
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: expired ? 'var(--danger)' : 'var(--warning)' }}>
        {expired ? 'error' : 'warning'}
      </span>
      <span style={{ flex: 1 }}>
        {expired
          ? <>Your {sub.plan_name} subscription expired on {fmt(sub.expires_at)}. You can't add employees until you renew.</>
          : <>Your {sub.plan_name} payment is overdue. Renew by {fmt(sub.grace_ends_at)} to keep adding employees.</>}
      </span>
      <Link to="/app/subscription" className="btn btn-primary btn-sm">Renew</Link>
    </div>
  )
}

function AppShell() {
  const { pathname } = useLocation()
  return (
    <div className="app-shell">
      <TopNav />
      <main className="main-content" id="main">
        <SubscriptionBanner />
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="dashboard"    element={<Dashboard />} />
              <Route path="users"        element={<PlanRoute feature="users"><UserManagement /></PlanRoute>} />
              <Route path="time"         element={<PlanRoute feature="time_tracking"><TimeTracking /></PlanRoute>} />
              <Route path="attendance"   element={<PlanRoute feature="attendance"><Attendance /></PlanRoute>} />
              <Route path="shifts"       element={<PlanRoute feature="shifts"><Shifts /></PlanRoute>} />
              <Route path="contractors"  element={<PlanRoute feature="contractors"><Contractors /></PlanRoute>} />
              <Route path="leave"        element={<PlanRoute feature="leave"><LeaveManagement /></PlanRoute>} />
              <Route path="subscription" element={<PlanRoute feature="subscription"><Subscription /></PlanRoute>} />
              <Route path="finance"      element={<PlanRoute feature="salary"><Finance /></PlanRoute>} />
              <Route path="profile"      element={<Profile />} />
              <Route path="directory"    element={<PlanRoute feature="directory"><Directory /></PlanRoute>} />
              <Route path="geofence"     element={<PlanRoute feature="geofence"><Geofence /></PlanRoute>} />
              <Route path="notices"      element={<PlanRoute feature="notices"><Notices /></PlanRoute>} />
              <Route path="documents"    element={<Documents />} />
              <Route path="exit"         element={<PlanRoute feature="exit"><ExitManagement /></PlanRoute>} />
              <Route path="devices"      element={<PlanRoute feature="devices"><DeviceManagement /></PlanRoute>} />
              <Route path="settings"     element={<OrgSettings />} />
              <Route path="pm/*"         element={<PlanRoute feature="pm"><PMLayout /></PlanRoute>} />
              <Route path="messenger"    element={<Messenger />} />
              <Route index               element={<Navigate to="dashboard" replace />} />
              <Route path="*"            element={<NotFound inApp />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <RouteEffects />
            <ErrorBoundary>
              <Suspense fallback={<PageLoader fullscreen />}>
                <Routes>
                  <Route path="/" element={<Login />} />
                  <Route path="/app/*" element={<ProtectedRoute><AppShell /></ProtectedRoute>} />
                  <Route path="/admin" element={<AdminLogin />} />
                  <Route path="/admin/dashboard" element={<AdminProtectedRoute><AdminDashboard /></AdminProtectedRoute>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}
