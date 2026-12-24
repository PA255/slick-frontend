import React, { useEffect, useState, useCallback, useRef } from 'react'
import { pmListMembers, pmListRoles, pmAssignMemberRole, pmRemoveMemberRole } from './api'
import { usePMPerm } from './PMPermContext'
import { friendlyError } from '../../lib/axios'
import { useConfirm } from '../../context/ConfirmContext'

const ROLE_COLORS = ['#3431CC','#3b82f6','#10b981','#f59e0b','#ec4899','#5b58e8','#ef4444']

function Avatar({ name, size = 36 }) {
  const colors = ROLE_COLORS
  const bg = colors[(name?.charCodeAt(0) || 0) % colors.length]
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.38, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
      {name?.[0]?.toUpperCase() || '?'}
    </div>
  )
}

function RoleBadge({ name }) {
  if (!name) return <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>No PM role</span>
  const color = ROLE_COLORS[(name.charCodeAt(0) || 0) % ROLE_COLORS.length]
  return (
    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20, background: color + '18', color, border: `1px solid ${color}30` }}>
      {name}
    </span>
  )
}

function RoleAssignDropdown({ member, roles, onAssign, onRemove, disabled }) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const confirm = useConfirm()
  const triggerRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // Errors are surfaced by the parent (banner); swallow here to avoid unhandled rejections
  const assign = async (roleId) => {
    if (saving) return
    setSaving(true); setOpen(false)
    try { await onAssign(member.id, roleId) } catch { /* handled by parent */ } finally { setSaving(false) }
  }
  const remove = async () => {
    if (saving) return
    setOpen(false)
    if (!(await confirm({ title: 'Remove PM role?', message: `${member.name} will lose their "${member.pm_role_name}" permissions and fall back to view-only access.`, confirmLabel: 'Remove role', danger: true }))) return
    setSaving(true)
    try { await onRemove(member.id) } catch { /* handled by parent */ } finally { setSaving(false) }
  }

  if (disabled) return <RoleBadge name={member.pm_role_name} />

  return (
    <div style={{ position: 'relative' }}>
      <button ref={triggerRef} onClick={() => setOpen(o => !o)} disabled={saving}
        aria-haspopup="menu" aria-expanded={open} aria-label={`PM role for ${member.name}: ${member.pm_role_name || 'none'}. Change role`}
        style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px',
        borderRadius: 8, border: '1px solid var(--border-strong)',
        background: 'var(--surface)', cursor: saving ? 'default' : 'pointer',
        fontSize: 12, color: 'var(--text-secondary)', transition: 'all .12s',
      }}>
        <RoleBadge name={member.pm_role_name} />
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {saving ? 'hourglass_empty' : 'expand_more'}
        </span>
      </button>

      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 200 }} />
          <div role="menu" aria-label="Assign PM role" style={{
            position: 'absolute', right: 0, top: 'calc(100% + 4px)',
            background: 'var(--surface)', border: '1px solid var(--border-strong)',
            borderRadius: 12, zIndex: 201, minWidth: 200,
            boxShadow: 'var(--shadow-lg)', overflow: 'hidden',
          }}>
            <div style={{ padding: '8px 12px 4px', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Assign PM Role</div>
            {roles.map(r => {
              const color = ROLE_COLORS[(r.name?.charCodeAt(0) || 0) % ROLE_COLORS.length]
              const active = r.id === member.pm_role_id
              return (
                <button key={r.id} role="menuitemradio" aria-checked={active} autoFocus={active || undefined} onClick={() => assign(r.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                  padding: '8px 14px', background: active ? color + '10' : 'none',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                  fontSize: 13, color: active ? color : 'var(--text-primary)',
                  fontWeight: active ? 700 : 400,
                }}>
                  {active && <span className="material-icons" aria-hidden="true" style={{ fontSize: 13, color }}>check</span>}
                  {!active && <span style={{ width: 13 }} />}
                  {r.name}
                  {r.description && <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>{r.description}</span>}
                </button>
              )
            })}
            {member.pm_role_id && (
              <>
                <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />
                <button role="menuitem" onClick={remove} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 14px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: '#ef4444' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>person_remove</span> Remove role
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default function PMMembers() {
  const { isAdmin, can, loading: permLoading } = usePMPerm()
  const [members, setMembers] = useState([])
  const [roles, setRoles]     = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [search, setSearch]   = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [banner, setBanner]   = useState(null) // { type: 'success'|'error', text }
  const bannerTimer = useRef(null)
  const reqId = useRef(0)

  const canManage = isAdmin || can('members', 'update')

  useEffect(() => () => clearTimeout(bannerTimer.current), [])

  const showBanner = (type, text) => {
    clearTimeout(bannerTimer.current)
    setBanner({ type, text })
    bannerTimer.current = setTimeout(() => setBanner(null), type === 'error' ? 5000 : 3000)
  }

  // Roles don't depend on the search — load once
  useEffect(() => {
    pmListRoles().then(r => setRoles(r.data || [])).catch(() => {})
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    const id = ++reqId.current
    setLoading(true)
    setLoadError(false)
    try {
      const m = await pmListMembers({ q: debouncedSearch || undefined }, { silent: true })
      if (id !== reqId.current) return
      setMembers(m.data || [])
    } catch {
      if (id === reqId.current) setLoadError(true)
    } finally { if (id === reqId.current) setLoading(false) }
  }, [debouncedSearch])

  useEffect(() => { load() }, [load])

  const handleAssign = async (userId, roleId) => {
    try {
      await pmAssignMemberRole(userId, { role_id: roleId }, { silent: true })
      showBanner('success', 'Role assigned successfully')
      load()
    } catch (e) { showBanner('error', friendlyError(e, 'Could not assign the role.')) }
  }
  const handleRemove = async (userId) => {
    try {
      await pmRemoveMemberRole(userId, { silent: true })
      showBanner('success', 'Role removed')
      load()
    } catch (e) { showBanner('error', friendlyError(e, 'Could not remove the role.')) }
  }

  const SYSTEM_ROLE_COLOR = { admin: '#3431CC', ceo: '#ec4899', manager: '#3b82f6', member: '#10b981' }

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Members</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            {members.length} active member{members.length !== 1 ? 's' : ''} · Assign PM roles to control access
          </p>
        </div>
      </div>

      {banner && (
        <div role={banner.type === 'error' ? 'alert' : 'status'} style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 10, marginBottom: 16, fontSize: 13, fontWeight: 600,
          background: banner.type === 'error' ? 'var(--danger-bg)' : 'var(--success-bg)',
          border: `1px solid ${banner.type === 'error' ? 'var(--danger)' : 'var(--success)'}`,
          color: banner.type === 'error' ? 'var(--danger)' : 'var(--success)',
        }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{banner.type === 'error' ? 'error_outline' : 'check_circle'}</span>{banner.text}
        </div>
      )}

      {/* Info panel about permissions */}
      <div style={{ padding: '14px 18px', background: 'var(--accent-light)', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 20, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: 'var(--accent)', flexShrink: 0, marginTop: 1 }}>info</span>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--text-primary)' }}>PM Roles control access.</strong> Assign a PM role to each member to define what they can see and do in Project Management. Members without a PM role can only view content. Admins always have full access.
        </div>
      </div>

      {/* Search */}
      <div style={{ position: 'relative', maxWidth: 320, marginBottom: 18 }}>
        <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
        <input className="form-input" type="search" aria-label="Search members" style={{ paddingLeft: 34 }} placeholder="Search members…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} /></div>
      ) : loadError ? (
        <div role="alert" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, display: 'block', color: 'var(--danger)', marginBottom: 8 }}>error_outline</span>
          Couldn't load members.
          <div style={{ marginTop: 12 }}><button className="btn btn-primary btn-sm" onClick={load}>Retry</button></div>
        </div>
      ) : members.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)', fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, display: 'block', opacity: .3, marginBottom: 8 }}>group</span>
          {debouncedSearch ? 'No members match your search' : 'No members found'}
        </div>
      ) : (
        <div style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)', overflow: 'hidden', boxShadow: 'var(--shadow)' }}>
          {/* Table header */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 1fr 1.5fr', gap: 0, padding: '10px 20px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            <span>Member</span>
            <span>Email</span>
            <span>System Role</span>
            <span>Department</span>
            <span>PM Role</span>
          </div>

          {members.map((m, i) => {
            const sysColor = SYSTEM_ROLE_COLOR[m.role] || '#888'
            return (
              <div key={m.id} style={{
                display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 1fr 1.5fr',
                gap: 0, padding: '14px 20px',
                borderBottom: i < members.length - 1 ? '1px solid var(--border)' : 'none',
                transition: 'background .1s',
              }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-2)'}
                onMouseLeave={e => e.currentTarget.style.background = ''}
              >
                {/* Member */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar name={m.name} size={34} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{m.name}</div>
                    {m.phone && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{m.phone}</div>}
                  </div>
                </div>

                {/* Email */}
                <div style={{ display: 'flex', alignItems: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>{m.email}</div>

                {/* System role */}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: sysColor + '18', color: sysColor, textTransform: 'capitalize' }}>{m.role}</span>
                </div>

                {/* Department */}
                <div style={{ display: 'flex', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>{m.department || '—'}</div>

                {/* PM Role */}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <RoleAssignDropdown
                    member={m}
                    roles={roles}
                    onAssign={handleAssign}
                    onRemove={handleRemove}
                    disabled={!canManage}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Legend */}
      {roles.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Available PM Roles</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {roles.map(r => {
              const color = ROLE_COLORS[(r.name?.charCodeAt(0) || 0) % ROLE_COLORS.length]
              const perms = r.permissions === '*' ? 'Full access' : (r.permissions || 'No permissions').split(',').slice(0, 3).join(', ') + (r.permissions?.split(',').length > 3 ? '…' : '')
              return (
                <div key={r.id} style={{ padding: '10px 14px', borderRadius: 10, border: `1px solid ${color}30`, background: color + '08', minWidth: 160 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color, marginBottom: 3 }}>{r.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{perms}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
