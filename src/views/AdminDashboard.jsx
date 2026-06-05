import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell
} from 'recharts'
import {
  getOrganizations, addOrganization, activateOrg, deactivateOrg, deleteOrg,
  getAdminStats, getAdminRevenue, getAdminActiveUsers
} from '../api/client'

const palette = [['#0078d4','#106ebe'],['#107c41','#0b5c2f'],['#8764b8','#6b4c9a'],['#c43e1c','#a33318'],['#0099bc','#0086a3'],['#986f0b','#7a5809'],['#7c3aed','#6d28d9'],['#d13438','#b52d30']]
const gradFor = s => { let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0; return palette[h%palette.length][0] }
const initials = n => n.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()

const PLAN_PRICES = { 'Business Pro': 14999, 'Starter': 4999, 'Enterprise': 49999 }

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [admin, setAdmin] = useState(null)
  const [stats, setStats] = useState(null)
  const [orgs, setOrgs] = useState([])
  const [revenueData, setRevenueData] = useState([])
  const [usersData, setUsersData] = useState([])
  const [filter, setFilter] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [newOrg, setNewOrg] = useState({ name: '', domain: '', owner_email: '', plan_name: 'Business Pro', subscription_status: 'active', members_count: 0 })
  const [orgErr, setOrgErr] = useState('')

  useEffect(() => {
    const stored = localStorage.getItem('vyom_admin')
    if (!stored) { navigate('/admin', { replace: true }); return }
    setAdmin(JSON.parse(stored))
    loadAll()
  }, [])

  const loadAll = async () => {
    try {
      const [sRes, oRes, rRes, uRes] = await Promise.all([
        getAdminStats(), getOrganizations(), getAdminRevenue(), getAdminActiveUsers()
      ])
      setStats(sRes.data)
      setOrgs(oRes.data)
      setRevenueData(rRes.data)
      setUsersData(uRes.data)
    } catch (e) {
      console.error('Admin load error:', e)
    }
  }

  const handleToggle = async (id, status) => {
    try {
      if (status === 'active') await deactivateOrg(id)
      else await activateOrg(id)
      loadAll()
    } catch (e) { console.error(e) }
  }

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    try { await deleteOrg(id); loadAll() } catch (e) { console.error(e) }
  }

  const handleAdd = async () => {
    if (!newOrg.name.trim()) { setOrgErr('Organization name is required.'); return }
    setSaving(true); setOrgErr('')
    try {
      await addOrganization({ ...newOrg, plan_price: PLAN_PRICES[newOrg.plan_name] || 14999 })
      setShowModal(false)
      setNewOrg({ name: '', domain: '', owner_email: '', plan_name: 'Business Pro', subscription_status: 'active', members_count: 0 })
      loadAll()
    } catch (e) {
      setOrgErr(e.response?.data?.detail || 'Failed to add organization.')
    } finally { setSaving(false) }
  }

  const handleLogout = () => { localStorage.removeItem('vyom_admin'); navigate('/admin', { replace: true }) }

  const filtered = orgs.filter(o => filter === 'all' || o.subscription_status === filter)

  const CustomTooltipRevenue = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    return (
      <div style={{ background: '#1a2030', padding: '10px 14px', borderRadius: 4, color: 'white', fontSize: 12 }}>
        <div style={{ marginBottom: 4, opacity: 0.7 }}>{label}</div>
        <div style={{ fontWeight: 700 }}>&#8377;{payload[0].value.toLocaleString('en-IN')}</div>
        <div style={{ opacity: 0.7 }}>{payload[0].payload.orgs} active orgs</div>
      </div>
    )
  }

  return (
    <div className="admin-shell">
      {/* Header */}
      <header className="admin-header">
        <div className="admin-logo">
          <div className="admin-logo-mark">V</div>
          <div>
            <div style={{ color: 'white', fontWeight: 700, fontSize: 14 }}>Slick</div>
            <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>Platform Admin Console</div>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <span className="admin-badge" style={{ marginRight: 6 }}>Super Admin</span>
        <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13, marginRight: 12 }}>
          {admin?.email || 'admin@example.com'}
        </div>
        <button
          className="btn"
          style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '5px 12px', fontSize: 12 }}
          onClick={handleLogout}
        >
          Sign out
        </button>
      </header>

      {/* Body */}
      <div className="admin-body">
        <div className="admin-body-inner">
          {/* Page heading */}
          <div style={{ marginBottom: 22 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px 0', color: '#201f1e' }}>Organization Management</h1>
            <p style={{ color: '#605e5c', margin: 0, fontSize: 13 }}>Manage all organizations, subscriptions and platform usage.</p>
          </div>

          {/* KPI Cards */}
          <div className="kpi-grid" style={{ marginBottom: 20 }}>
            <div className="kpi-card" style={{ '--accent': '#7c3aed' }}>
              <div className="kpi-label">Total Organizations</div>
              <div className="kpi-value">{stats?.total_orgs ?? '—'}</div>
              <span className="kpi-delta delta-up">&#9650; {stats?.active_subs ?? 0} active</span>
            </div>
            <div className="kpi-card" style={{ '--accent': '#107c41' }}>
              <div className="kpi-label">Active Subscriptions</div>
              <div className="kpi-value">{stats?.active_subs ?? '—'}</div>
              <span className="kpi-delta delta-up">&#9650; Running</span>
            </div>
            <div className="kpi-card" style={{ '--accent': '#0078d4' }}>
              <div className="kpi-label">Monthly Revenue</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>&#8377;{(stats?.monthly_revenue ?? 0).toLocaleString('en-IN')}</div>
              <span className="kpi-delta delta-up">&#9650; MRR</span>
            </div>
            <div className="kpi-card" style={{ '--accent': '#986f0b' }}>
              <div className="kpi-label">Total Active Users</div>
              <div className="kpi-value">{stats?.total_active_users ?? '—'}</div>
              <span className="kpi-delta delta-up">&#9650; across orgs</span>
            </div>
          </div>

          {/* Charts */}
          <div className="dash-grid" style={{ marginBottom: 20 }}>
            {/* Revenue chart */}
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Monthly Revenue</div>
                  <div className="card-subtitle">Last 6 months · &#8377; INR</div>
                </div>
              </div>
              <div style={{ height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edebe9" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} tickFormatter={v => '₹' + (v / 1000) + 'k'} width={50} />
                    <Tooltip content={<CustomTooltipRevenue />} cursor={{ fill: '#f3f2f1' }} />
                    <Bar dataKey="revenue" radius={[4, 4, 0, 0]} maxBarSize={40}>
                      {revenueData.map((_, i) => (
                        <Cell key={i} fill={i === revenueData.length - 1 ? '#0078d4' : '#deecf9'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Active users chart */}
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Active Users by Organization</div>
                  <div className="card-subtitle">Current member count · all orgs</div>
                </div>
              </div>
              <div style={{ height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={usersData} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edebe9" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#605e5c' }} width={100} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v, n, p) => [v + ' members', p.payload.status === 'active' ? 'Active' : 'Inactive']}
                      contentStyle={{ borderRadius: 4, border: '1px solid #edebe9', fontSize: 12 }}
                      cursor={{ fill: '#f3f2f1' }}
                    />
                    <Bar dataKey="members" radius={[0, 4, 4, 0]} maxBarSize={24}>
                      {usersData.map((d, i) => (
                        <Cell key={i} fill={d.status === 'active' ? '#107c41' : '#d13438'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 11, color: '#a19f9d', paddingLeft: 4 }}>
                <span><span style={{ color: '#107c41' }}>●</span> Active</span>
                <span><span style={{ color: '#d13438' }}>●</span> Inactive</span>
              </div>
            </div>
          </div>

          {/* Organizations table */}
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Organizations</div>
                <div className="card-subtitle">{orgs.length} registered organizations</div>
              </div>
              <button className="btn btn-primary" onClick={() => setShowModal(true)}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Organization
              </button>
            </div>

            <div className="toolbar" style={{ marginBottom: 12 }}>
              {['all', 'active', 'inactive'].map(f => (
                <button key={f} className={`filter-pill ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                  {f === 'all' ? `All (${orgs.length})` : f === 'active' ? `Active (${orgs.filter(o=>o.subscription_status==='active').length})` : `Inactive (${orgs.filter(o=>o.subscription_status==='inactive').length})`}
                </button>
              ))}
            </div>

            <table className="table">
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Domain</th>
                  <th>Plan</th>
                  <th>Members</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(org => (
                  <tr key={org.id}>
                    <td>
                      <div className="person-cell">
                        <div className="activity-avatar" style={{ background: gradFor(org.name), width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>
                          {initials(org.name)}
                        </div>
                        <div>
                          <div className="person-name">{org.name}</div>
                          <div className="person-sub">{org.owner_email || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: '#605e5c', fontSize: 12 }}>{org.domain || '—'}</td>
                    <td><span className="tag role-manager">{org.plan_name}</span></td>
                    <td style={{ fontWeight: 700 }}>{org.members_count}</td>
                    <td>
                      <span className={`tag ${org.subscription_status === 'active' ? 'status-active' : 'status-expired'}`}>
                        {org.subscription_status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ color: '#a19f9d', fontSize: 12 }}>
                      {org.created_at ? new Date(org.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        className={`btn ${org.subscription_status === 'active' ? 'btn-danger' : 'btn-success'}`}
                        style={{ padding: '4px 10px', fontSize: 11, marginRight: 6 }}
                        onClick={() => handleToggle(org.id, org.subscription_status)}
                      >
                        {org.subscription_status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => handleDelete(org.id, org.name)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: '#a19f9d', padding: 24 }}>No organizations found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add Organization Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-title">Add Organization</div>
            <div className="modal-subtitle">Create a new organization workspace on the platform</div>

            <div className="field">
              <label>Organization Name *</label>
              <input type="text" value={newOrg.name} onChange={e => setNewOrg({ ...newOrg, name: e.target.value })} placeholder="Acme Corp" />
            </div>
            <div className="field">
              <label>Domain</label>
              <input type="text" value={newOrg.domain} onChange={e => setNewOrg({ ...newOrg, domain: e.target.value })} placeholder="acme.com" />
            </div>
            <div className="field">
              <label>Owner Email</label>
              <input type="email" value={newOrg.owner_email} onChange={e => setNewOrg({ ...newOrg, owner_email: e.target.value })} placeholder="admin@acme.com" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label>Plan</label>
                <select className="form-select" value={newOrg.plan_name} onChange={e => setNewOrg({ ...newOrg, plan_name: e.target.value })}>
                  <option>Business Pro</option>
                  <option>Starter</option>
                  <option>Enterprise</option>
                </select>
              </div>
              <div className="field">
                <label>Members Count</label>
                <input type="number" min="0" value={newOrg.members_count} onChange={e => setNewOrg({ ...newOrg, members_count: parseInt(e.target.value) || 0 })} placeholder="0" />
              </div>
            </div>
            <div className="field">
              <label>Initial Status</label>
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button className={`filter-pill ${newOrg.subscription_status === 'active' ? 'active' : ''}`} onClick={() => setNewOrg({ ...newOrg, subscription_status: 'active' })}>Active</button>
                <button className={`filter-pill ${newOrg.subscription_status === 'inactive' ? 'active' : ''}`} onClick={() => setNewOrg({ ...newOrg, subscription_status: 'inactive' })}>Inactive</button>
              </div>
            </div>

            {orgErr && <div className="err" style={{ marginBottom: 12 }}>{orgErr}</div>}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20, paddingTop: 16, borderTop: '1px solid #edebe9' }}>
              <button className="btn btn-ghost" onClick={() => { setShowModal(false); setOrgErr('') }}>Cancel</button>
              <button className="btn btn-primary" onClick={handleAdd} disabled={saving || !newOrg.name.trim()}>
                {saving ? 'Adding…' : 'Add Organization'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
