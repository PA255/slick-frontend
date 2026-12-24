import React, { useEffect, useState, useCallback } from 'react'
import { pmListRoles, pmCreateRole, pmUpdateRole, pmDeleteRole, pmPermissionModules } from './api'
import { Navigate } from 'react-router-dom'
import { usePMPerm } from './PMPermContext'
import { friendlyError } from '../../lib/axios'
import { useConfirm } from '../../context/ConfirmContext'

// ── Permissions are stored as "*" or "module:action,module:action,..."
function parsePermissions(raw) {
  if (!raw || raw === '') return { fullAccess: false, checked: {} }
  if (raw === '*') return { fullAccess: true, checked: {} }
  if (Array.isArray(raw)) {
    // Legacy format ["projects", "tasks"] — handled in RoleEditor separately
    return { fullAccess: false, checked: {} }
  }
  const checked = {}
  String(raw).split(',').forEach(p => {
    const t = p.trim()
    if (t) checked[t] = true
  })
  return { fullAccess: false, checked }
}

function serializePermissions(fullAccess, checked) {
  if (fullAccess) return '*'
  return Object.keys(checked).filter(k => checked[k]).join(',')
}

// ── Module helpers (support both "name"/"permissions" and legacy "key"/"actions" fields)
function modName(mod) { return mod?.name || mod?.key || '' }
function modPerms(mod) {
  return Array.isArray(mod?.permissions) ? mod.permissions
    : Array.isArray(mod?.actions) ? mod.actions : []
}

function permLabel(modLabel, mName, action) {
  const label = modLabel || mName || 'Module'
  const singular = label.endsWith('s') && label.length > 1 ? label.slice(0, -1) : label
  const map = {
    read: `View ${label}`,
    create: `Create ${singular}`,
    update: `Edit ${singular}`,
    delete: `Delete ${singular}`,
    assign: 'Assign',
    resolve: 'Resolve',
  }
  return map[action] || `${action.charAt(0).toUpperCase() + action.slice(1)} ${singular}`
}

const ACCENT_PALETTE = ['#3431CC', '#ea580c', '#16a34a', '#9333ea', '#0891b2', '#2563eb', '#c026d3', '#dc2626']

function moduleAccent(mod, index) {
  const slug = `${mod?.name || ''} ${mod?.label || ''}`.toLowerCase().replace(/[_\s-]+/g, '')
  if (slug.includes('project')) return '#3431CC'
  if (slug.includes('task'))    return '#16a34a'
  if (slug.includes('ticket'))  return '#ea580c'
  if (slug.includes('asset'))   return '#9333ea'
  if (slug.includes('member'))  return '#0891b2'
  return ACCENT_PALETTE[index % ACCENT_PALETTE.length]
}

function summarizeModules(role, modules) {
  const raw = role?.permissions
  if (!raw || raw === '' || raw === '*') return raw === '*' ? 'All permissions' : 'No permissions'
  if (Array.isArray(raw) && raw.length === 0) return 'No permissions'
  const { checked } = parsePermissions(typeof raw === 'string' ? raw : '')
  const names = new Set()
  modules.forEach(m => {
    const mn = modName(m)
    if (modPerms(m).some(p => checked[`${mn}:${p}`])) names.add(m.label || mn)
  })
  if (names.size === 0) {
    // Legacy array format — show module labels
    if (Array.isArray(raw)) {
      const labels = raw.map(key => {
        const found = modules.find(m => modName(m) === key)
        return found ? (found.label || key) : key
      })
      return labels.join(', ') || 'No permissions'
    }
    return 'No permissions'
  }
  return [...names].join(', ')
}

// ─────────────────────────────────────────────────────
// Module Permission Matrix (the main grid component)
// ─────────────────────────────────────────────────────
function ModulePermMatrix({ modules, fullAccess, checked, onChange }) {
  const total = modules.reduce((sum, m) => sum + modPerms(m).length, 0)
  const count = fullAccess ? total : modules.reduce(
    (sum, m) => sum + modPerms(m).filter(p => checked[`${modName(m)}:${p}`]).length, 0
  )

  const toggleFullAccess = () => {
    if (fullAccess) {
      onChange({ fullAccess: false, checked: {} })
    } else {
      const all = {}
      modules.forEach(m => modPerms(m).forEach(p => { all[`${modName(m)}:${p}`] = true }))
      onChange({ fullAccess: true, checked: all })
    }
  }

  const toggleCell = (mod, perm) => {
    const key = `${modName(mod)}:${perm}`
    const next = { ...checked }
    if (next[key]) delete next[key]
    else next[key] = true
    const nextCount = Object.keys(next).filter(k => next[k]).length
    onChange({ fullAccess: nextCount === total && total > 0, checked: next })
  }

  const toggleModule = (mod) => {
    const perms = modPerms(mod)
    const mn = modName(mod)
    const allOn = perms.every(p => fullAccess || checked[`${mn}:${p}`])
    const next = { ...checked }
    perms.forEach(p => {
      const key = `${mn}:${p}`
      if (allOn) delete next[key]
      else next[key] = true
    })
    const nextCount = Object.keys(next).filter(k => next[k]).length
    onChange({ fullAccess: nextCount === total && total > 0, checked: next })
  }

  return (
    <div>
      {/* Full-access toggle bar */}
      <label
        style={{
          display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
          padding: '14px 18px', background: 'var(--surface)',
          border: `1px solid ${fullAccess ? 'var(--accent)' : 'var(--border-strong)'}`,
          borderRadius: 10, marginBottom: 20,
          transition: 'border-color .15s',
        }}
      >
        <input
          type="checkbox"
          checked={fullAccess}
          onChange={toggleFullAccess}
          style={{ width: 20, height: 20, margin: 0, flexShrink: 0, cursor: 'pointer', accentColor: 'var(--accent)' }}
        />
        <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
          Full access (all modules)
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
          {count}/{total} permissions
        </span>
      </label>

      {/* Module cards grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '20px 24px' }}>
        {modules.map((mod, i) => {
          const accent = moduleAccent(mod, i)
          const mn = modName(mod)
          const perms = modPerms(mod)
          const allSelected = perms.length > 0 && perms.every(p => fullAccess || checked[`${mn}:${p}`])

          return (
            <div key={mn} style={{
              border: '1px solid var(--border)', borderRadius: 10,
              padding: '20px 20px 18px', background: 'var(--surface)',
              boxShadow: 'var(--shadow)',
            }}>
              {/* Card header */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 12, marginBottom: 16, paddingBottom: 14,
                borderBottom: '1px solid var(--border)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', minWidth: 0 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: accent, flexShrink: 0 }} />
                  {mod.label || mn}
                </div>
                <button
                  type="button"
                  onClick={() => toggleModule(mod)}
                  aria-label={`${allSelected ? 'Clear all' : 'Select all'} ${mod.label || mn} permissions`}
                  style={{ background: 'none', border: 'none', padding: '4px 0', fontSize: 13, fontWeight: 600, color: accent, cursor: 'pointer', flexShrink: 0 }}
                >
                  {allSelected ? 'Clear all' : 'Select All'}
                </button>
              </div>

              {/* Permission rows */}
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {perms.map(perm => {
                  const key = `${mn}:${perm}`
                  const isChecked = fullAccess || !!checked[key]
                  return (
                    <li key={key} style={{ marginBottom: 2 }}>
                      <label
                        style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', padding: '8px 4px', borderRadius: 6, transition: 'background .12s' }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
                      >
                        {/* Native checkbox: keyboard-reachable with the browser's focus ring */}
                        <input type="checkbox" checked={isChecked} onChange={() => toggleCell(mod, perm)} style={{ width: 18, height: 18, margin: 0, flexShrink: 0, cursor: 'pointer', accentColor: accent }} />
                        <span style={{ fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                          {permLabel(mod.label, mn, perm)}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────
// Role editor (inline, no sub-routing)
// ─────────────────────────────────────────────────────
function RoleEditor({ role, modules, onBack, onSave }) {
  const isNew = !role
  const [formName, setFormName] = useState(role?.name || '')
  const [formDesc, setFormDesc]   = useState(role?.description || '')
  const [fullAccess, setFullAccess]   = useState(false)
  const [checkedPerms, setCheckedPerms] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState(null)

  // Initialise permission state from the role's stored value
  useEffect(() => {
    const raw = role?.permissions
    const allChecked = () => {
      const all = {}
      modules.forEach(m => modPerms(m).forEach(p => { all[`${modName(m)}:${p}`] = true }))
      return all
    }

    if (!raw || raw === '') {
      if (isNew) { setFullAccess(true); setCheckedPerms(allChecked()) }
      else        { setFullAccess(false); setCheckedPerms({}) }
      return
    }
    if (raw === '*') { setFullAccess(true); setCheckedPerms(allChecked()); return }

    // New format: "projects:create,tasks:read,..."
    if (typeof raw === 'string' && raw.includes(':')) {
      const { checked } = parsePermissions(raw)
      const total = modules.reduce((s, m) => s + modPerms(m).length, 0)
      const allOn = total > 0 && Object.keys(checked).length >= total
      setFullAccess(allOn)
      setCheckedPerms(allOn ? allChecked() : checked)
      return
    }

    // Legacy format: ["projects", "tasks"] — enable all actions for those modules
    if (Array.isArray(raw)) {
      const checked = {}
      modules.forEach(m => {
        if (raw.includes(modName(m))) {
          modPerms(m).forEach(p => { checked[`${modName(m)}:${p}`] = true })
        }
      })
      setFullAccess(false)
      setCheckedPerms(checked)
    }
  }, [role, modules]) // eslint-disable-line

  const handlePermChange = ({ fullAccess: fa, checked }) => {
    setFullAccess(fa)
    setCheckedPerms(checked)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!formName.trim()) { setError('Role name is required'); return }
    if (!fullAccess) {
      const total = modules.reduce((s, m) => s + modPerms(m).length, 0)
      if (total > 0 && Object.keys(checkedPerms).filter(k => checkedPerms[k]).length === 0) {
        setError('Select at least one permission, or enable full access for all modules.')
        return
      }
    }
    const payload = {
      name: formName.trim(),
      permissions: serializePermissions(fullAccess, checkedPerms),
    }
    if (formDesc.trim()) payload.description = formDesc.trim()
    setSaving(true)
    setError(null)
    try { await onSave(payload); onBack() }
    catch (err) { setError(friendlyError(err, 'Failed to save role')) }
    finally { setSaving(false) }
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, marginBottom: 24, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <button type="button" onClick={onBack} aria-label="Back to roles" style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 42, height: 42, border: '1px solid var(--border-strong)',
            borderRadius: 10, background: 'var(--surface)', color: 'var(--text-secondary)',
            cursor: 'pointer', flexShrink: 0, marginTop: 2, transition: 'background .15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--surface)' }}
          >
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 20 }}>arrow_back</span>
          </button>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              {isNew ? 'Create Role' : `Edit Role — ${formName || 'Role'}`}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {isNew ? 'Define a custom role and choose module permissions.' : 'Adjust name, description, and permissions.'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button type="button" onClick={onBack} className="btn btn-ghost">Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : isNew ? 'Create Role' : 'Save Changes'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" style={{ padding: '12px 14px', background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 10, fontSize: 13, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {/* Unified panel */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '28px 32px 32px', boxShadow: 'var(--shadow)' }}>
        {/* Name + Description */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px 28px' }}>
          <div>
            <label htmlFor="pm-role-name" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Role Name *</label>
            <input
              id="pm-role-name"
              className="form-input"
              value={formName}
              onChange={e => setFormName(e.target.value)}
              placeholder="e.g. Site Engineer"
              required
              autoFocus
              style={{ height: 48 }}
            />
          </div>
          <div>
            <label htmlFor="pm-role-desc" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>Description</label>
            <input
              id="pm-role-desc"
              className="form-input"
              value={formDesc}
              onChange={e => setFormDesc(e.target.value)}
              placeholder="Short summary of what this role can do…"
              style={{ height: 48 }}
            />
          </div>
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--border)', margin: '28px 0 26px' }} />

        {/* Module Permissions */}
        <div>
          <h2 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
            Module Permissions
          </h2>
          <p style={{ margin: '0 0 22px', fontSize: 13, color: 'var(--text-muted)' }}>
            Select the permissions to grant for each module.
          </p>
          {modules.length > 0 ? (
            <ModulePermMatrix
              modules={modules}
              fullAccess={fullAccess}
              checked={checkedPerms}
              onChange={handlePermChange}
            />
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Permission modules could not be loaded.</p>
          )}
        </div>
      </div>
    </form>
  )
}

// ─────────────────────────────────────────────────────
// Main PMRoles page
// ─────────────────────────────────────────────────────
export default function PMRoles() {
  const { isAdmin, loading: permLoading } = usePMPerm()
  if (permLoading) return null
  if (!isAdmin) return <Navigate to="../dashboard" replace />
  return <PMRolesInner />
}

function PMRolesInner() {
  const confirm = useConfirm()
  const [view, setView]       = useState('list')   // 'list' | 'editor'
  const [editingRole, setEditing] = useState(null) // null = new role
  const [roles, setRoles]     = useState([])
  const [modules, setModules] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [deletingId, setDeletingId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const [r, m] = await Promise.all([pmListRoles({ silent: true }), pmPermissionModules({ silent: true })])
      setRoles(r.data || [])
      // Support both {modules:[...]} envelope and direct array
      const mData = m.data
      setModules(Array.isArray(mData) ? mData : Array.isArray(mData?.modules) ? mData.modules : [])
    } catch { setLoadError(true) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const openCreate = () => { setEditing(null); setView('editor') }
  const openEdit   = (r) => { setEditing(r);    setView('editor') }
  const backToList = () => { setEditing(null);  setView('list')   }

  const handleSave = async (payload) => {
    // RoleEditor shows the error inline, so skip the global toast
    if (editingRole) await pmUpdateRole(editingRole.id, payload, { silent: true })
    else             await pmCreateRole(payload, { silent: true })
    load()
  }

  const handleDelete = async (role) => {
    if (deletingId) return
    if (!(await confirm({ title: 'Deactivate role?', message: `Deactivate "${role.name}"? Members with this role will keep it until reassigned.`, confirmLabel: 'Deactivate', danger: true }))) return
    setDeletingId(role.id)
    try { await pmDeleteRole(role.id); load() }
    catch { /* interceptor toasts */ }
    finally { setDeletingId(null) }
  }

  if (view === 'editor') {
    return (
      <div style={{ padding: '28px 28px 40px' }}>
        <RoleEditor role={editingRole} modules={modules} onBack={backToList} onSave={handleSave} />
      </div>
    )
  }

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>
            Roles &amp; Permissions
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            {roles.length} active {roles.length === 1 ? 'role' : 'roles'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span>
          Add New Role
        </button>
      </div>

      {/* Body */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} />
        </div>
      ) : loadError ? (
        <div role="alert" style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '48px 24px', background: 'var(--surface)',
          border: '1px solid var(--border)', borderRadius: 16, textAlign: 'center',
        }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, color: 'var(--danger)', marginBottom: 10 }}>error_outline</span>
          <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--text-muted)' }}>Couldn't load roles.</p>
          <button className="btn btn-primary btn-sm" onClick={load}>Retry</button>
        </div>
      ) : roles.length === 0 ? (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '60px 24px', background: 'var(--surface)',
          border: '1px dashed var(--border-strong)', borderRadius: 16, textAlign: 'center',
        }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 48, color: 'var(--border-strong)', marginBottom: 14 }}>manage_accounts</span>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--text-muted)', maxWidth: 300, lineHeight: 1.5 }}>
            No roles yet. Create one to assign permissions to PMs.
          </p>
          <button className="btn btn-primary" onClick={openCreate}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span>
            Add New Role
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: '22px 24px' }}>
          {roles.map((r, i) => {
            const accent = ACCENT_PALETTE[i % ACCENT_PALETTE.length]
            return (
              <article
                key={r.id}
                style={{
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderRadius: 14, padding: '20px 20px 16px',
                  boxShadow: 'var(--shadow)',
                  borderTop: `3px solid ${accent}`,
                  transition: 'box-shadow .2s, border-color .2s',
                }}
                onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; e.currentTarget.style.borderColor = accent + '55' }}
                onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--shadow)'; e.currentTarget.style.borderColor = 'var(--border)' }}
              >
                {/* Card top: name + badge */}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: r.description ? 10 : 14 }}>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.3 }}>{r.name}</h2>
                  <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 99, background: accent + '18', color: accent }}>
                    Custom
                  </span>
                </div>

                {/* Description */}
                {r.description && (
                  <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    {r.description}
                  </p>
                )}

                {/* Modules summary */}
                <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                  <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>Modules: </span>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{summarizeModules(r, modules)}</span>
                </div>

                <div style={{ height: 1, background: 'var(--border)', margin: '16px 0 12px' }} />

                {/* Card footer */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-muted)' }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 0 2px rgba(34,197,94,0.22)', flexShrink: 0 }} />
                    Active
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button
                      onClick={() => openEdit(r)}
                      aria-label={`Edit role ${r.name}`}
                      style={{ background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600, color: accent, cursor: 'pointer' }}
                    >
                      Edit Role
                    </button>
                    <button
                      onClick={() => handleDelete(r)}
                      disabled={deletingId === r.id}
                      aria-label={`Deactivate role ${r.name}`}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        width: 32, height: 32, border: '1px solid var(--border-strong)',
                        borderRadius: 8, background: 'var(--surface)',
                        color: 'var(--text-muted)', cursor: 'pointer',
                        transition: 'color .15s, border-color .15s, background .15s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.borderColor = 'var(--danger)'; e.currentTarget.style.background = 'var(--danger-bg)' }}
                      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border-strong)'; e.currentTarget.style.background = 'var(--surface)' }}
                      title="Deactivate role"
                    >
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete_outline</span>
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
