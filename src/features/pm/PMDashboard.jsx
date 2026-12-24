import React, { useEffect, useState } from 'react'
import { pmDashboardStats, pmListProjects } from './api'

const STAGE_CONFIG = {
  design:       { label: 'Design',       color: '#3431CC', icon: 'architecture',  bg: 'rgba(52,49,204,0.10)' },
  wiring:       { label: 'Wiring',       color: '#f59e0b', icon: 'cable',         bg: 'rgba(245,158,11,0.10)' },
  installation: { label: 'Installation', color: '#3b82f6', icon: 'construction',  bg: 'rgba(59,130,246,0.10)' },
  handover:     { label: 'Handover',     color: '#10b981', icon: 'handshake',     bg: 'rgba(16,185,129,0.10)' },
  celebrated:   { label: 'Celebrated',   color: '#ec4899', icon: 'celebration',   bg: 'rgba(236,72,153,0.10)' },
}

const PRIORITY_COLOR = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }

function StatCard({ icon, label, value, color, sub }) {
  return (
    <div style={{
      background: 'var(--surface)', borderRadius: 14,
      border: '1px solid var(--border)',
      padding: '20px 22px',
      display: 'flex', alignItems: 'flex-start', gap: 16,
      boxShadow: 'var(--shadow)',
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 12, flexShrink: 0,
        background: color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <span className="material-icons" aria-hidden="true" style={{ color, fontSize: 20 }}>{icon}</span>
      </div>
      <div>
        <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1, letterSpacing: '-0.03em' }}>{value}</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, fontWeight: 500 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color, marginTop: 2, fontWeight: 600 }}>{sub}</div>}
      </div>
    </div>
  )
}

export default function PMDashboard({ onSelectProject }) {
  const [stats, setStats]     = useState(null)
  const [projects, setProjects] = useState([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(false)

  const load = () => {
    setLoading(true)
    setError(false)
    Promise.all([pmDashboardStats({ silent: true }), pmListProjects(undefined, { silent: true })])
      .then(([s, p]) => { setStats(s.data); setProjects(p.data || []) })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 300 }}>
      <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3 }} />
    </div>
  )

  if (error) return (
    <div style={{ padding: '28px 28px 40px', maxWidth: 1100 }}>
      <div role="alert" style={{
        textAlign: 'center', padding: '48px 24px',
        background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)',
      }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, color: 'var(--danger)', marginBottom: 10 }}>error_outline</span>
        <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', marginBottom: 6 }}>Couldn't load the overview</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>Check your connection and try again.</div>
        <button className="btn btn-primary btn-sm" onClick={load}>Retry</button>
      </div>
    </div>
  )

  const byStatus = stats?.projects_by_status || {}
  const pct = stats?.total_tasks > 0 ? Math.round((stats.tasks_completed / stats.total_tasks) * 100) : 0

  return (
    <div style={{ padding: '28px 28px 40px', maxWidth: 1100 }}>
      {/* ── Header ── */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>
          Overview
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
          Project pipeline and team activity
        </p>
      </div>

      {/* ── KPI cards ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 28 }}>
        <StatCard icon="folder_open"          label="Total Projects"  value={stats?.total_projects || 0}  color="#3431CC" />
        <StatCard icon="task_alt"             label="Tasks Done"      value={stats?.tasks_completed || 0} color="#10b981"
          sub={stats?.total_tasks > 0 ? `${pct}% complete` : undefined} />
        <StatCard icon="assignment"           label="Total Tasks"     value={stats?.total_tasks || 0}     color="#3b82f6" />
        <StatCard icon="confirmation_number"  label="Open Tickets"    value={stats?.open_tickets || 0}    color="#f59e0b" />
      </div>

      {/* ── Stage pipeline ── */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 12, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
          Project Pipeline
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {Object.entries(STAGE_CONFIG).map(([key, cfg]) => (
            <div key={key} style={{
              flex: '1 1 140px', background: 'var(--surface)',
              borderRadius: 12, border: `1px solid var(--border)`,
              padding: '16px 18px',
              borderTop: `3px solid ${cfg.color}`,
              boxShadow: 'var(--shadow)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 30, height: 30, borderRadius: 8, background: cfg.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span className="material-icons" aria-hidden="true" style={{ color: cfg.color, fontSize: 15 }}>{cfg.icon}</span>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>{cfg.label}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 800, color: cfg.color, letterSpacing: '-0.04em' }}>
                {byStatus[key] || 0}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Recent projects ── */}
      {projects.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Recent Projects
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {projects.slice(0, 6).map(p => {
              const cfg = STAGE_CONFIG[p.status] || STAGE_CONFIG.design
              const pct = p.task_total > 0 ? Math.round((p.task_done / p.task_total) * 100) : 0
              return (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open project ${p.name}`}
                  onClick={() => onSelectProject && onSelectProject(p)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectProject && onSelectProject(p) } }}
                  style={{
                    background: 'var(--surface)', borderRadius: 12,
                    border: '1px solid var(--border)',
                    padding: '16px 18px', cursor: 'pointer',
                    transition: 'transform .15s, box-shadow .15s, border-color .15s',
                    boxShadow: 'var(--shadow)',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; e.currentTarget.style.borderColor = cfg.color + '60' }}
                  onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = 'var(--shadow)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{p.name}</span>
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 20, textTransform: 'uppercase', whiteSpace: 'nowrap', marginLeft: 8,
                      background: cfg.bg, color: cfg.color,
                    }}>{cfg.label}</span>
                  </div>
                  {p.location && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>{p.location}</div>}
                  {p.task_total > 0 && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ height: 3, background: 'var(--border-strong)', borderRadius: 3 }}>
                        <div style={{ height: 3, borderRadius: 3, background: cfg.color, width: `${pct}%`, transition: 'width .4s' }} />
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{p.task_done}/{p.task_total} tasks · {pct}%</div>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
                    {p.manager && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>person</span>{p.manager.name}</span>}
                    {p.priority && <span style={{ fontWeight: 700, color: PRIORITY_COLOR[p.priority] || '#888' }}>{p.priority}</span>}
                    {p.ticket_open > 0 && <span style={{ color: '#f59e0b' }}>{p.ticket_open} tickets</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {!loading && projects.length === 0 && (
        <div style={{
          textAlign: 'center', padding: '48px 24px',
          background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)',
        }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, color: 'var(--accent)' }}>folder_open</span>
          </div>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', marginBottom: 6 }}>No projects yet</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Create your first project to get started</div>
        </div>
      )}
    </div>
  )
}
