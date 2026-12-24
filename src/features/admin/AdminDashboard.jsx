import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { client, getHeaders, friendlyError } from '../../lib/axios'
import { LogoMark } from '../../components/Logo'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { getOrganizations, activateOrg, deactivateOrg, deleteOrg, getAdminStats, getAdminRevenue, getAdminActiveUsers } from './api'

const palette = [['#2563eb','#106ebe'],['#16a34a','#0b5c2f'],['#8764b8','#6b4c9a'],['#c43e1c','#a33318'],['#0099bc','#0086a3'],['#986f0b','#7a5809'],['#7c3aed','#6d28d9'],['#dc2626','#b52d30']]
const gradFor = s => { let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0; return palette[h%palette.length][0] }
const initials = n => (n || '').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()
const PLAN_PRICES = { 'Business Pro': 14999, 'Starter': 4999, 'Enterprise': 49999 }
// Same as ./api addOrganization, but silent: the modal shows its own inline error
const addOrgSilent = (data) => client.post('/admin/organizations', data, { headers: getHeaders(true), silent: true })
const EMPTY_ORG = { name: '', domain: '', owner_email: '', plan_name: 'Business Pro', subscription_status: 'active' }

function readAdmin() {
  try {
    const a = JSON.parse(localStorage.getItem('vyom_admin') || 'null')
    return a && typeof a === 'object' && a.token ? a : null
  } catch {
    return null
  }
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const confirm  = useConfirm()
  const toast    = useToast()
  const [admin,       setAdmin]       = useState(null)
  const [stats,       setStats]       = useState(null)
  const [orgs,        setOrgs]        = useState([])
  const [revenueData, setRevenueData] = useState([])
  const [usersData,   setUsersData]   = useState([])
  const [filter,      setFilter]      = useState('all')
  const [showModal,   setShowModal]   = useState(false)
  const [saving,      setSaving]      = useState(false)
  const [newOrg,      setNewOrg]      = useState(EMPTY_ORG)
  const [orgErr,      setOrgErr]      = useState('')
  const [loading,     setLoading]     = useState(true)
  const [loadErr,     setLoadErr]     = useState('')
  const [busyId,      setBusyId]      = useState(null)

  // background=true refreshes after a mutation without blanking the page
  const loadAll = useCallback(async (background = false) => {
    if (!background) { setLoading(true); setLoadErr('') }
    try {
      const [sRes, oRes, rRes, uRes] = await Promise.all([getAdminStats(), getOrganizations(), getAdminRevenue(), getAdminActiveUsers()])
      setStats(sRes.data); setOrgs(oRes.data || []); setRevenueData(rRes.data || []); setUsersData(uRes.data || [])
      setLoadErr('')
    } catch (e) {
      if (!background) setLoadErr(friendlyError(e, "Couldn't load platform data."))
    } finally {
      if (!background) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const stored = readAdmin()
    if (!stored) { localStorage.removeItem('vyom_admin'); navigate('/admin', { replace: true }); return }
    setAdmin(stored)
    loadAll()
  }, [])

  const closeModal = useCallback(() => { if (!saving) { setShowModal(false); setOrgErr('') } }, [saving])

  useEffect(() => {
    if (!showModal) return
    const onKey = e => { if (e.key === 'Escape') closeModal() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showModal, closeModal])

  const handleToggle = async (org) => {
    if (busyId) return
    const deactivating = org.subscription_status === 'active'
    const ok = await confirm(deactivating
      ? { title: 'Deactivate organization?', message: `"${org.name}" and all its members will lose access until it is activated again.`, confirmLabel: 'Deactivate', danger: true }
      : { title: 'Activate organization?', message: `"${org.name}" and its members will regain access to Slick.`, confirmLabel: 'Activate' })
    if (!ok) return
    setBusyId(org.id)
    try {
      if (deactivating) await deactivateOrg(org.id); else await activateOrg(org.id)
      toast.success(`${org.name} ${deactivating ? 'deactivated' : 'activated'}.`)
      await loadAll(true)
    } catch { /* interceptor shows the error */ }
    finally { setBusyId(null) }
  }
  const handleDelete = async (org) => {
    if (busyId) return
    const ok = await confirm({ title: 'Delete organization?', message: `Delete "${org.name}"? All of its data will be permanently removed. This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    setBusyId(org.id)
    try {
      await deleteOrg(org.id)
      toast.success(`${org.name} deleted.`)
      await loadAll(true)
    } catch { /* interceptor shows the error */ }
    finally { setBusyId(null) }
  }
  const handleAdd = async (e) => {
    e?.preventDefault()
    if (saving) return
    if (!newOrg.name.trim()) { setOrgErr('Organization name is required.'); return }
    setSaving(true); setOrgErr('')
    try { await addOrgSilent({ ...newOrg, plan_price: PLAN_PRICES[newOrg.plan_name] || 14999 }); setShowModal(false); setNewOrg(EMPTY_ORG); loadAll(true) }
    catch (e) { setOrgErr(friendlyError(e, 'Failed to add organization.')) }
    finally { setSaving(false) }
  }
  const handleLogout = () => { localStorage.removeItem('vyom_admin'); navigate('/admin', { replace: true }) }
  const filtered = orgs.filter(o => filter === 'all' || o.subscription_status === filter)

  const CustomTooltipRevenue = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    return <div style={{ background: '#1a2030', padding: '10px 14px', borderRadius: 4, color: 'white', fontSize: 12 }}><div style={{ marginBottom: 4, opacity: 0.7 }}>{label}</div><div style={{ fontWeight: 700 }}>&#8377;{payload[0].value.toLocaleString('en-IN')}</div><div style={{ opacity: 0.7 }}>{payload[0].payload.orgs} active orgs</div></div>
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-logo"><LogoMark size={32} /><div><div style={{ color: 'white', fontWeight: 700, fontSize: 14 }}>Slick</div><div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>Platform Admin Console</div></div></div>
        <div style={{ flex: 1 }} />
        <span className="admin-badge" style={{ marginRight: 6 }}>Super Admin</span>
        {admin?.email && <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13, marginRight: 12 }}>{admin.email}</div>}
        <button className="btn" style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)', padding: '5px 12px', fontSize: 12 }} onClick={handleLogout}>Sign out</button>
      </header>

      <div className="admin-body">
        <div className="admin-body-inner">
          <div style={{ marginBottom: 22 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px 0', color: '#201f1e' }}>Organization Management</h1>
            <p style={{ color: '#605e5c', margin: 0, fontSize: 13 }}>Manage all organizations, subscriptions and platform usage.</p>
          </div>

          {loading && (
            <div className="loading-spinner" role="status" style={{ padding: '48px 0' }}><div className="spinner" /><p>Loading platform data…</p></div>
          )}
          {!loading && loadErr && (
            <div className="card empty-state" role="alert" style={{ textAlign: 'center', padding: '40px 24px' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 40, color: 'var(--danger)' }}>cloud_off</span>
              <div style={{ fontWeight: 700, margin: '8px 0 4px' }}>Couldn't load platform data</div>
              <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>{loadErr}</div>
              <button className="btn btn-primary" onClick={() => loadAll()}><span className="material-icons" aria-hidden="true">refresh</span>Retry</button>
            </div>
          )}
          {!loading && !loadErr && (<>
          <div className="kpi-grid" style={{ marginBottom: 20 }}>
            <div className="kpi-card" style={{ '--accent': '#7c3aed' }}><div className="kpi-label">Total Organizations</div><div className="kpi-value">{stats?.total_orgs ?? '—'}</div><span className="kpi-delta delta-up">&#9650; {stats?.active_subs ?? 0} active</span></div>
            <div className="kpi-card" style={{ '--accent': '#16a34a' }}><div className="kpi-label">Active Subscriptions</div><div className="kpi-value">{stats?.active_subs ?? '—'}</div><span className="kpi-delta delta-up">&#9650; Running</span></div>
            <div className="kpi-card" style={{ '--accent': '#2563eb' }}><div className="kpi-label">Monthly Revenue</div><div className="kpi-value" style={{ fontSize: 22 }}>&#8377;{(stats?.monthly_revenue ?? 0).toLocaleString('en-IN')}</div><span className="kpi-delta delta-up">&#9650; MRR</span></div>
            <div className="kpi-card" style={{ '--accent': '#986f0b' }}><div className="kpi-label">Total Active Users</div><div className="kpi-value">{stats?.total_active_users ?? '—'}</div><span className="kpi-delta delta-up">&#9650; across orgs</span></div>
          </div>

          <div className="dash-grid" style={{ marginBottom: 20 }}>
            <div className="card">
              <div className="card-header"><div><div className="card-title">Monthly Revenue</div><div className="card-subtitle">Last 6 months · &#8377; INR</div></div></div>
              <div style={{ height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edebe9" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} tickFormatter={v => '₹' + (v/1000) + 'k'} width={50} />
                    <Tooltip content={<CustomTooltipRevenue />} cursor={{ fill: '#f3f2f1' }} />
                    <Bar dataKey="revenue" radius={[4,4,0,0]} maxBarSize={40}>{revenueData.map((_,i) => <Cell key={i} fill={i===revenueData.length-1?'#2563eb':'#dbeafe'} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="card">
              <div className="card-header"><div><div className="card-title">Active Users by Organization</div><div className="card-subtitle">Current member count · all orgs</div></div></div>
              <div style={{ height: 230 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={usersData} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#edebe9" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#a19f9d' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#605e5c' }} width={100} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v,n,p) => [v+' members', p.payload.status === 'active' ? 'Active' : 'Inactive']} contentStyle={{ borderRadius: 4, border: '1px solid #edebe9', fontSize: 12 }} cursor={{ fill: '#f3f2f1' }} />
                    <Bar dataKey="members" radius={[0,4,4,0]} maxBarSize={24}>{usersData.map((d,i) => <Cell key={i} fill={d.status==='active'?'#16a34a':'#dc2626'} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><div><div className="card-title">Organizations</div><div className="card-subtitle">{orgs.length} registered organizations</div></div><button className="btn btn-primary" onClick={() => setShowModal(true)}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>Add Organization</button></div>
            <div className="toolbar" style={{ marginBottom: 12 }}>
              {['all','active','inactive'].map(f => (<button key={f} className={`filter-pill ${filter===f?'active':''}`} onClick={() => setFilter(f)}>{f==='all'?`All (${orgs.length})`:f==='active'?`Active (${orgs.filter(o=>o.subscription_status==='active').length})`:`Inactive (${orgs.filter(o=>o.subscription_status==='inactive').length})`}</button>))}
            </div>
            <table className="table">
              <thead><tr><th>Organization</th><th>Domain</th><th>Plan</th><th>Members</th><th>Status</th><th>Created</th><th style={{ textAlign:'right' }}>Actions</th></tr></thead>
              <tbody>
                {filtered.map(org => (
                  <tr key={org.id}>
                    <td><div className="person-cell"><div className="activity-avatar" style={{ background: gradFor(org.name), width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>{initials(org.name)}</div><div><div className="person-name">{org.name}</div><div className="person-sub">{org.owner_email || '—'}</div></div></div></td>
                    <td style={{ color: '#605e5c', fontSize: 12 }}>{org.domain || '—'}</td>
                    <td><span className="tag role-manager">{org.plan_name}</span></td>
                    <td style={{ fontWeight: 700 }} title="Active employees (counted live) / seats in the plan">{org.active_members ?? org.members_count}{org.max_members ? <span style={{ fontWeight: 400, color: '#a19f9d' }}> / {org.max_members}</span> : null}</td>
                    <td><span className={`tag ${(org.status || org.subscription_status) === 'active' ? 'status-active' : 'status-expired'}`}>{({ active: 'Active', past_due: 'Payment overdue', expired: 'Expired', inactive: 'Inactive' })[org.status || org.subscription_status] || 'Inactive'}</span></td>
                    <td style={{ color: '#a19f9d', fontSize: 12 }}>{org.created_at ? new Date(org.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className={`btn ${org.subscription_status==='active'?'btn-danger':'btn-success'}`} style={{ padding:'4px 10px', fontSize:11, marginRight:6 }} disabled={!!busyId} aria-busy={busyId === org.id} onClick={() => handleToggle(org)}>{busyId === org.id ? 'Working…' : org.subscription_status==='active'?'Deactivate':'Activate'}</button>
                      <button className="btn btn-ghost" style={{ padding:'4px 8px', fontSize:11 }} disabled={!!busyId} aria-label={`Delete ${org.name}`} onClick={() => handleDelete(org)}>Delete</button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: '#a19f9d', padding: 24 }}>No organizations found.</td></tr>}
              </tbody>
            </table>
          </div>
          </>)}
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={closeModal}>
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-org-title" onClick={e => e.stopPropagation()} onSubmit={handleAdd} noValidate>
            <div className="modal-title" id="add-org-title">Add Organization</div>
            <div className="modal-subtitle">Create a new organization workspace on the platform</div>
            <div className="field"><label htmlFor="org-name">Organization Name *</label><input id="org-name" type="text" autoFocus value={newOrg.name} onChange={e => setNewOrg({ ...newOrg, name: e.target.value })} placeholder="Acme Corp" /></div>
            <div className="field"><label htmlFor="org-domain">Domain</label><input id="org-domain" type="text" value={newOrg.domain} onChange={e => setNewOrg({ ...newOrg, domain: e.target.value })} placeholder="acme.com" /></div>
            <div className="field"><label htmlFor="org-owner">Owner Email</label><input id="org-owner" type="email" value={newOrg.owner_email} onChange={e => setNewOrg({ ...newOrg, owner_email: e.target.value })} placeholder="admin@acme.com" /></div>
            <div className="field"><label htmlFor="org-plan">Plan</label><select id="org-plan" className="form-select" value={newOrg.plan_name} onChange={e => setNewOrg({ ...newOrg, plan_name: e.target.value })}><option>Business Pro</option><option>Starter</option><option>Growth</option><option>Enterprise</option></select></div>
            <div className="field"><span id="org-status-label" style={{ display: 'block', fontSize: 12, fontWeight: 600 }}>Initial Status</span><div role="radiogroup" aria-labelledby="org-status-label" style={{ display:'flex', gap:8, marginTop:4 }}><button type="button" role="radio" aria-checked={newOrg.subscription_status==='active'} className={`filter-pill ${newOrg.subscription_status==='active'?'active':''}`} onClick={() => setNewOrg({...newOrg,subscription_status:'active'})}>Active</button><button type="button" role="radio" aria-checked={newOrg.subscription_status==='inactive'} className={`filter-pill ${newOrg.subscription_status==='inactive'?'active':''}`} onClick={() => setNewOrg({...newOrg,subscription_status:'inactive'})}>Inactive</button></div></div>
            {orgErr && <div className="err" role="alert" style={{ marginBottom: 12 }}>{orgErr}</div>}
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end', marginTop:20, paddingTop:16, borderTop:'1px solid var(--border)' }}>
              <button type="button" className="btn btn-ghost" onClick={closeModal} disabled={saving}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving||!newOrg.name.trim()}>{saving?'Adding…':'Add Organization'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
