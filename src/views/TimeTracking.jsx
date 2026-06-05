import React, { useState, useEffect } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Legend
} from 'recharts'
import { getTimeTracking } from '../api/client'

function initials(name) {
  return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U'
}

export default function TimeTracking() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getTimeTracking()
      .then(r => setData(r.data))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="loading-spinner"><div className="spinner" /><p>Loading time data...</p></div>
  if (!data) return null

  const { weekly_data = [], chart_data = [], kpis = {} } = data

  // Top performers: sort by total hours
  const performers = [...weekly_data].sort((a, b) => b.total - a.total).slice(0, 5)
  const maxHours = performers[0]?.total || 1

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

  return (
    <div>
      <div className="cmd-bar">
        <button className="cmd-btn">
          <span className="material-icons">download</span>
          Export Report
        </button>
        <div className="cmd-separator" />
        <button className="cmd-btn">
          <span className="material-icons">filter_list</span>
          Filter
        </button>
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: 12 }}>
          Week of {new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
        </span>
      </div>

      <div className="page-content">
        {/* KPI Cards */}
        <div className="kpi-grid">
          <div className="kpi-card accent">
            <div className="kpi-icon accent"><span className="material-icons">schedule</span></div>
            <div className="kpi-value">{kpis.hours_this_week}h</div>
            <div className="kpi-label">Avg Hours This Week</div>
            <div className="kpi-sub">Per team member</div>
          </div>
          <div className="kpi-card success">
            <div className="kpi-icon success"><span className="material-icons">groups</span></div>
            <div className="kpi-value">{kpis.team_avg}h</div>
            <div className="kpi-label">Team Daily Avg</div>
            <div className="kpi-sub">↑ 0.3h vs last week</div>
          </div>
          <div className="kpi-card warning">
            <div className="kpi-icon warning"><span className="material-icons">more_time</span></div>
            <div className="kpi-value">{kpis.overtime}h</div>
            <div className="kpi-label">Overtime This Month</div>
            <div className="kpi-sub">Across all members</div>
          </div>
          <div className="kpi-card success">
            <div className="kpi-icon success"><span className="material-icons">trending_up</span></div>
            <div className="kpi-value">{kpis.productivity}%</div>
            <div className="kpi-label">Productivity Score</div>
            <div className="kpi-sub">↑ 2% vs last month</div>
          </div>
        </div>

        {/* Chart + Top performers */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 20, marginBottom: 20 }}>
          {/* Line Chart */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>show_chart</span>
              <span className="card-title">Daily Hours — Last 14 Days</span>
            </div>
            <div className="chart-container" style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart_data} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 10]} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid var(--border)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={8} stroke="#107c41" strokeDasharray="5 5" label={{ value: 'Target 8h', position: 'right', fontSize: 10, fill: '#107c41' }} />
                  <Line type="monotone" dataKey="hours" name="Avg Hours" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top performers */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: '#f7c948' }}>emoji_events</span>
              <span className="card-title">Top Performers</span>
            </div>
            <div style={{ padding: '12px 20px' }}>
              {performers.map((p, i) => (
                <div key={p.user_id} className="performer-item">
                  <div className="performer-rank">#{i + 1}</div>
                  <div className="member-avatar" style={{ width: 28, height: 28, fontSize: 11, background: 'var(--accent)' }}>
                    {initials(p.user_name)}
                  </div>
                  <div className="performer-info">
                    <div className="performer-name">{p.user_name}</div>
                    <div className="performer-hours">{p.total}h this week</div>
                  </div>
                  <div className="performer-bar">
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${(p.total / maxHours) * 100}%`, background: i === 0 ? '#f7c948' : 'var(--accent)' }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Hours per member table */}
        <div className="table-container">
          <div className="table-header">
            <h3>Hours per Member — This Week</h3>
          </div>
          <table>
            <thead>
              <tr>
                <th>Member</th>
                {days.map(d => <th key={d}>{d}</th>)}
                <th>Total</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {weekly_data.map(row => {
                const pct = Math.min((row.total / 40) * 100, 100)
                return (
                  <tr key={row.user_id}>
                    <td>
                      <div className="member-cell">
                        <div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>
                          {initials(row.user_name)}
                        </div>
                        <div>
                          <div className="member-name">{row.user_name}</div>
                          <div className="member-email">{row.department}</div>
                        </div>
                      </div>
                    </td>
                    {days.map(d => (
                      <td key={d} style={{ textAlign: 'center', color: (row[d] || 0) >= 8 ? 'var(--success)' : (row[d] || 0) === 0 ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                        {row[d] ? `${row[d]}h` : '—'}
                      </td>
                    ))}
                    <td style={{ fontWeight: 600 }}>{row.total}h</td>
                    <td style={{ minWidth: 100 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="progress-bar" style={{ flex: 1 }}>
                          <div className={`progress-fill ${pct >= 100 ? 'success' : pct >= 70 ? '' : 'warning'}`}
                            style={{ width: `${pct}%` }} />
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{Math.round(pct)}%</span>
                      </div>
                    </td>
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
