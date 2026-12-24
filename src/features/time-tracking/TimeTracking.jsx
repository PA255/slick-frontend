import React, { useState, useEffect, useCallback } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from 'recharts'
import { getTimeTracking } from './api'
import { friendlyError } from '../../lib/axios'

function initials(name) { return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U' }
const fmt = (v, suffix = '') => (v === null || v === undefined || v === '' || Number.isNaN(v)) ? '—' : `${v}${suffix}`

// Monday of the current local week
function weekStart() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

export default function TimeTracking() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    getTimeTracking()
      .then(r => setData(r.data || {}))
      .catch(err => setError(friendlyError(err, "Couldn't load time tracking data.")))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  if (loading) return <div className="loading-spinner"><div className="spinner" /><p>Loading time data...</p></div>
  if (error || !data) return (
    <div className="page-content">
      <div className="empty-state" role="alert">
        <span className="material-icons" aria-hidden="true">error_outline</span>
        <p>{error || "Couldn't load time tracking data."}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={load}>Retry</button>
      </div>
    </div>
  )

  const { weekly_data = [], chart_data = [], kpis = {} } = data
  const performers = [...weekly_data].sort((a, b) => b.total - a.total).slice(0, 5)
  const maxHours = performers[0]?.total || 1
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

  return (
    <div>
      <div className="cmd-bar">
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: 12 }}>Week of {weekStart().toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</span>
      </div>
      <div className="page-content">
        <div className="kpi-grid">
          <div className="kpi-card accent"><div className="kpi-icon accent"><span className="material-icons" aria-hidden="true">schedule</span></div><div className="kpi-value">{fmt(kpis.hours_this_week, 'h')}</div><div className="kpi-label">Avg Hours This Week</div><div className="kpi-sub">Per team member</div></div>
          <div className="kpi-card success"><div className="kpi-icon success"><span className="material-icons" aria-hidden="true">groups</span></div><div className="kpi-value">{fmt(kpis.team_avg, 'h')}</div><div className="kpi-label">Team Daily Avg</div><div className="kpi-sub">Per member per day, this week</div></div>
          <div className="kpi-card warning"><div className="kpi-icon warning"><span className="material-icons" aria-hidden="true">more_time</span></div><div className="kpi-value">{fmt(kpis.overtime, 'h')}</div><div className="kpi-label">Overtime This Month</div><div className="kpi-sub">Across all members</div></div>
          <div className="kpi-card success"><div className="kpi-icon success"><span className="material-icons" aria-hidden="true">task_alt</span></div><div className="kpi-value">{fmt(kpis.on_target_pct, '%')}</div><div className="kpi-label">Days on Target</div><div className="kpi-sub">8h+ logged this week</div></div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 20, marginBottom: 20 }}>
          <div className="card">
            <div className="card-header"><span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)' }}>show_chart</span><span className="card-title">Daily Hours — Last 14 Days</span></div>
            <div className="chart-container" style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart_data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 10]} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid var(--border)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={8} stroke="var(--success)" strokeDasharray="5 5" label={{ value: 'Target 8h', position: 'right', fontSize: 10, fill: 'var(--success)' }} />
                  <Line type="monotone" dataKey="hours" name="Avg Hours" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card">
            <div className="card-header"><span className="material-icons" aria-hidden="true" style={{ color: 'var(--warning)' }}>emoji_events</span><span className="card-title">Top Performers</span></div>
            <div style={{ padding: '12px 20px' }}>
              {performers.length === 0 && <div className="empty-state" style={{ padding: '24px 0' }}><p>No hours logged this week yet.</p></div>}
              {performers.map((p, i) => (
                <div key={p.user_id} className="performer-item">
                  <div className="performer-rank">#{i + 1}</div>
                  <div className="member-avatar" style={{ width: 28, height: 28, fontSize: 11, background: 'var(--accent)' }}>{initials(p.user_name)}</div>
                  <div className="performer-info"><div className="performer-name">{p.user_name}</div><div className="performer-hours">{p.total}h this week</div></div>
                  <div className="performer-bar"><div className="progress-bar"><div className="progress-fill" style={{ width: `${(p.total / maxHours) * 100}%`, background: i === 0 ? 'var(--warning)' : 'var(--accent)' }} /></div></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="table-container">
          <div className="table-header"><h3>Hours per Member — This Week</h3></div>
          <table>
            <thead><tr><th>Member</th>{days.map(d => <th key={d}>{d}</th>)}<th>Total</th><th>Progress</th></tr></thead>
            <tbody>
              {weekly_data.length === 0 && (
                <tr><td colSpan={days.length + 3} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No time entries for this week.</td></tr>
              )}
              {weekly_data.map(row => {
                const pct = Math.min(((row.total || 0) / 40) * 100, 100)
                return (
                  <tr key={row.user_id}>
                    <td><div className="member-cell"><div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>{initials(row.user_name)}</div><div><div className="member-name">{row.user_name}</div><div className="member-email">{row.department}</div></div></div></td>
                    {days.map(d => (<td key={d} style={{ textAlign: 'center', color: (row[d]||0) >= 8 ? 'var(--success)' : (row[d]||0) === 0 ? 'var(--text-muted)' : 'var(--text-primary)' }}>{row[d] ? `${row[d]}h` : '—'}</td>))}
                    <td style={{ fontWeight: 600 }}>{fmt(row.total, 'h')}</td>
                    <td style={{ minWidth: 100 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="progress-bar" style={{ flex: 1 }}><div className={`progress-fill ${pct >= 100 ? 'success' : pct >= 70 ? '' : 'warning'}`} style={{ width: `${pct}%` }} /></div><span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{Math.round(pct)}%</span></div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
