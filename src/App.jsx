import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import TopNav from './components/TopNav'

// Feature-based imports
import Login           from './features/auth/Login'
import Dashboard       from './features/dashboard/Dashboard'
import UserManagement  from './features/users/UserManagement'
import TimeTracking    from './features/time-tracking/TimeTracking'
import Attendance      from './features/attendance/Attendance'
import LeaveManagement from './features/leave/LeaveManagement'
import Subscription    from './features/subscription/Subscription'
import Profile         from './features/profile/Profile'
import AdminLogin      from './features/admin/AdminLogin'
import AdminDashboard  from './features/admin/AdminDashboard'
import Finance         from './features/salary/Finance'

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', background:'#0c0c14' }}>
      <div className="spinner" style={{ width:36, height:36, borderWidth:3, borderTopColor:'#6366f1', borderColor:'rgba(99,102,241,0.2)' }} />
    </div>
  )
  if (!isAuthenticated) return <Navigate to="/" replace />
  return children
}

function AdminProtectedRoute({ children }) {
  const admin = localStorage.getItem('vyom_admin')
  if (!admin) return <Navigate to="/admin" replace />
  return children
}

function AppShell() {
  return (
    <div className="app-shell">
      <TopNav />
      <div className="main-content">
        <Routes>
          <Route path="dashboard"    element={<Dashboard />} />
          <Route path="users"        element={<UserManagement />} />
          <Route path="time"         element={<TimeTracking />} />
          <Route path="attendance"   element={<Attendance />} />
          <Route path="leave"        element={<LeaveManagement />} />
          <Route path="subscription" element={<Subscription />} />
          <Route path="finance"      element={<Finance />} />
          <Route path="profile"      element={<Profile />} />
          <Route index               element={<Navigate to="dashboard" replace />} />
          <Route path="*"            element={<Navigate to="dashboard" replace />} />
        </Routes>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/app/*" element={<ProtectedRoute><AppShell /></ProtectedRoute>} />
            <Route path="/admin" element={<AdminLogin />} />
            <Route path="/admin/dashboard" element={<AdminProtectedRoute><AdminDashboard /></AdminProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}
