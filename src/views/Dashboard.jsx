import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { getDashboardStats, getDashboardActivity, getTimeTracking } from '../api/client'
import { useAuth } from '../context/AuthContext'

const MODULES = [
  { id: 'users',        icon: 'group',            color: '#0078d4', bg: '#deeeff', path: '/app/users',        label: 'User Management',  desc: 'Manage team members and roles' },
  { id: 'time',         icon: 'schedule',          color: '#107c41', bg: '#e8f5e9', path: '/app/time',         label: 'Time Tracking',    desc: 'Daily progress and team hours' },
  { id: 'attendance',   icon: 'how_to_reg',        color: '#8764b8', bg: '#f0e6ff', path: '/app/attendance',   label: 'Attendance',       desc: 'Check-in, check-out and records' },
  { id: 'leave',        icon: 'event_busy',        color: '#835c00', bg: '#fff4ce', path: '/app/leave',        label: 'Leave Management', desc: 'Requests and approval workflow' },
  { id: 'subscription', icon: 'workspace_premium', color: '#d13438', bg: '#fde7e9', path: '/app/subscription', label: 'Subscription',     desc: 'Plan details and billing' },
  { id: 'profile',      icon: 'account_circle',    color: '#004e8c', bg: '#deeeff', path: '/app/profile',      label: 'My Profile',       desc: 'Personal info and documents' },
]
const MGMT = ['admin', 'ceo', 'hr', 'manager']

function greet() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
const ROLE_BADGE = {
  ceo:     { label: 'CEO',         color: '#6b21a8', bg: '#f0e6ff' },
  admin:   { label: 'Admin',       color: '#107c41', bg: '#e8f5e9' },
  manager: { label: 'Manager',     color: '#835c00', bg: '#fff4ce' },
  hr:      { label: 'HR',          color: '#9d174d', bg: '#fce7f3' },
  member:  { label: 'Team Member', color: '#0078d4', bg: '#deeeff' },
}

export default function Dashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [stats,     setStats]     = useState(null)
  const [activity,  setActivity]  = useState([])
  const [chartData, setChartData] = useState([])
  const [loading,   setLoading]   = useState(true)
  const [error,     setError]     = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [sRes, aRes, tRes] = await Promise.allSettled([
      getDashboardStats(),
      getDashboardActivity(),
      getTimeTracking(),
    ])
    if (sRes.status === 'fulfilled')  setStats(sRes.value.data)
    else {
      const code = sRes.reason?.response?.status
      if (code === 401) { logout(); navigate('/'); return }
      setError(sRes.reason?.response?.data?.detail || 'Failed to load dashboard data.')
    }
    if (aRes.status === 'fulfilled')  setActivity(aRes.value.data || [])
    if (tRes.status === 'fulfilled')  setChartData(tRes.value.data?.chart_data || [])
    setLoading(false)
  }, [logout, navigate])

  useEffect(() => { load() }, [load])

  if (error) return (
    <div className="page-content" style={{ display:'flex', justifyContent:'center', paddingTop:60 }}>
      <div className="card" style={{ maxWidth:400, padding:32, textAlign:'center' }}>
        <span className="material-icons" style={{ fontSize:48, color:'var(--danger)', marginBottom:12 }}>error_outline</span>
        <div style={{ fontWeight:700, fontSize:16, marginBottom:8 }}>Could not load data</div>
        <div style={{ color:'var(--text-secondary)', fontSize:13, marginBottom:20 }}>{error}</div>
        <button className="btn btn-primary" onClick={load}>
          <span className="material-icons">refresh</span> Retry
        </button>
      </div>
    </div>
  )

  const role       = user?.role || 'member'
  const isMgmt     = MGMT.includes(role)
  const firstName  = user?.name?.split(' ')[0] || 'there'
  const badge      = ROLE_BADGE[role] || ROLE_BADGE.member

  const kpis = isMgmt ? [
    { label:'Total Members',     icon:'group',           color:'accent',  value: stats?.total_members },
    { label:'Present Today',     icon:'how_to_reg',      color:'success', value: stats?.present_today,
      sub: stats?.total_members ? `${Math.round((stats.present_today/stats.total_members)*100)}% rate` : '' },
    { label:'On Leave',          icon:'event_busy',      color:'warning', value: stats?.on_leave },
    { label:'Pending Approvals', icon:'pending_actions', color:'danger',  value: stats?.pending_approvals,
      sub: stats?.pending_approvals > 0 ? 'Needs review' : 'All caught up' },
  ] : [
    { label:'Status Today',      icon:'verified_user',
      color: stats?.my_status === 'present' || stats?.my_status === 'late' ? 'success' : 'warning',
      value: stats ? (stats.my_status === 'not_checked_in' ? 'Not in'
                    : stats.my_status.charAt(0).toUpperCase() + stats.my_status.slice(1)) : null,
      sub: stats?.my_check_in ? `Checked in ${stats.my_check_in}` : 'Go to Attendance' },
    { label:'Hours This Week',   icon:'schedule',        color:'accent',
      value: stats?.my_week_hours != null ? `${stats.my_week_hours}h` : null, sub:'Mon – today' },
    { label:'Leave Balance',     icon:'event_available', color:'success',
      value: stats?.my_leave_balance, sub:'Days left FY 25-26' },
    { label:'My Pending',        icon:'pending_actions',
      color:(stats?.my_pending_leaves ?? 0) > 0 ? 'warning' : 'accent',
      value: stats?.my_pending_leaves ?? null,
      sub:(stats?.my_pending_leaves ?? 0) > 0 ? 'Awaiting approval' : 'No requests' },
  ]

  const subtitle = isMgmt
    ? stats?.pending_approvals > 0
      ? `${stats.pending_approvals} leave request${stats.pending_approvals !== 1 ? 's' : ''} need your review today.`
      : "Here's your workspace overview. All caught up!"
    : stats?.my_leave_balance != null
      ? `You have ${stats.my_leave_balance} leave days remaining and ${stats.my_month_present ?? 0} days present this month.`
      : 'Welcome back.'

  return (
    <div className="page-content dashboard-wrapper">
      {/* Greeting Banner */}
      <div className="welcome-banner">
        <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:6 }}>
          <h1 className="greeting" style={{ margin:0, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 26, color: 'var(--text-primary)' }}>{greet()}, {firstName} 👋</h1>
          <span style={{ background:badge.bg, color:badge.color, padding:'3px 10px', borderRadius:20, fontSize:11, fontWeight:700, boxShadow: '0 2px 6px rgba(0,0,0,0.02)' }}>
            {badge.label}
          </span>
        </div>
        <p className="greeting-sub" style={{ margin:0, color: 'var(--text-secondary)', fontSize: 13.5, fontWeight: 500 }}>{subtitle}</p>
      </div>

      {/* KPI grid */}
      <div className="kpi-grid">
        {kpis.map((k, i) => (
          <div key={i} className={`kpi-card ${k.color}`} style={{ animationDelay: `${i * 0.05}s` }}>
            <div className={`kpi-icon ${k.color}`}><span className="material-icons">{k.icon}</span></div>
            <div className="kpi-value">
              {loading
                ? <div className="spinner" style={{ width:22, height:22, borderWidth:2 }} />
                : k.value != null ? k.value : '—'}
            </div>
            <div className="kpi-label">{k.label}</div>
            {k.sub && <div className="kpi-sub">{loading ? '' : k.sub}</div>}
          </div>
        ))}
      </div>

      {/* Module grid */}
      <div className="module-grid">
        {MODULES.map((m, i) => (
          <div key={m.id} className="module-card" onClick={() => navigate(m.path)} style={{ animationDelay: `${(i + 4) * 0.04}s` }}>
            <div className="module-card-icon" style={{ background:m.bg, color:m.color }}>
              <span className="material-icons">{m.icon}</span>
            </div>
            <div className="module-card-title">{m.label}</div>
            <div className="module-card-sub">{m.desc}</div>
            {!loading && stats?.module_stats?.[m.id] && (
              <div style={{ fontSize:11, color:m.color, fontWeight:600, marginTop:6 }}>
                {stats.module_stats[m.id]} →
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Chart + Activity */}
      <div className="dashboard-grid">
        <div className="card" style={{ animationDelay: '0.45s' }}>
          <div className="card-header">
            <span className="material-icons" style={{ color:'var(--accent)' }}>bar_chart</span>
            <span className="card-title">Team Work Hours — Last 14 Days</span>
            <button className="icon-btn" style={{ marginLeft:'auto' }} onClick={load} title="Refresh">
              <span className="material-icons" style={{ fontSize:16 }}>refresh</span>
            </button>
          </div>
          <div className="chart-container" style={{ height:240 }}>
            {loading ? (
              <div className="loading-spinner"><div className="spinner" /></div>
            ) : chartData.length === 0 ? (
              <div className="empty-state"><span className="material-icons">bar_chart</span><p>No data yet</p></div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top:4, right:8, left:-20, bottom:0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize:10, fill:'var(--text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize:10, fill:'var(--text-muted)' }} domain={[0,10]} axisLine={false} tickLine={false} tickFormatter={v=>`${v}h`} />
                  <Tooltip contentStyle={{ fontSize:12, borderRadius:6, border:'1px solid var(--border)', background:'white' }}
                           formatter={(v,n) => [`${v}h`, n==='hours'?'Avg hours':'Target']} />
                  <Bar dataKey="hours"  name="hours"  radius={[3,3,0,0]} maxBarSize={28}>
                    {chartData.map((_, i) => <Cell key={i} fill={i===chartData.length-1?'#0078d4':'#c7e0f4'} />)}
                  </Bar>
                  <Bar dataKey="target" name="target" fill="#edebe9" radius={[3,3,0,0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card" style={{ animationDelay: '0.5s' }}>
          <div className="card-header">
            <span className="material-icons" style={{ color:'var(--accent)' }}>dynamic_feed</span>
            <span className="card-title">Recent Activity</span>
          </div>
          <div className="activity-feed">
            {loading && <div className="loading-spinner" style={{ padding:'24px 0' }}><div className="spinner" /></div>}
            {!loading && activity.length === 0 && (
              <div className="empty-state" style={{ padding:'28px 0' }}>
                <span className="material-icons">dynamic_feed</span><p>No recent activity</p>
              </div>
            )}
            {activity.map(item => (
              <div key={item.id} className="activity-item">
                <div className={`activity-icon ${item.color||'accent'}`}>
                  <span className="material-icons" style={{ fontSize:16 }}>{item.icon}</span>
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div className="activity-text">{item.text}</div>
                  <div className="activity-time">{item.time}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
