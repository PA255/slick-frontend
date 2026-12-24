import React, { useState, useEffect, useCallback, useRef } from 'react'
import { getActivePolicy, listPolicies, createPolicy, activatePolicy, uploadPolicyDoc, downloadPolicyDoc } from './api'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { todayISO } from '../../lib/dates'


const NUMBER_FIELDS = ['casual_days', 'sick_days', 'earned_days', 'maternity_days', 'paternity_days', 'carry_forward_max', 'approval_levels']

const makeDefaults = () => ({
  name: 'Default Leave Policy',
  effective_from: todayISO(),
  casual_days: 12,
  sick_days: 12,
  earned_days: 15,
  maternity_days: 180,
  paternity_days: 15,
  unpaid_allowed: true,
  carry_forward: false,
  carry_forward_max: 0,
  lop_deduction: true,
  approval_levels: 2,
})

function validatePolicy(form) {
  const errs = {}
  if (!form.name?.trim()) errs.name = 'Policy name is required'
  if (!form.effective_from) errs.effective_from = 'Effective date is required'
  NUMBER_FIELDS.forEach(k => {
    if (k === 'carry_forward_max' && !form.carry_forward) return
    const v = form[k]
    if (v === '' || v === null || v === undefined || Number.isNaN(Number(v))) errs[k] = 'Enter a number'
    else if (!Number.isInteger(Number(v))) errs[k] = 'Whole days only'
    else if (Number(v) < 0) errs[k] = 'Cannot be negative'
  })
  if (!errs.carry_forward_max && form.carry_forward && Number(form.carry_forward_max) > 30) errs.carry_forward_max = 'Maximum is 30 days'
  return errs
}

function PolicyStat({ icon, label, value, color }) {
  return (
    <div style={{ background: 'var(--surface-alt)', borderRadius: 8, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 20, color }}>{icon}</span>
      </div>
      <div>
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>{value}</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{label}</div>
      </div>
    </div>
  )
}

function Toggle({ checked, onChange, label }) {
  // Real checkbox with role="switch": native keyboard (Space), label click and screen-reader state
  const [focused, setFocused] = useState(false)
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', position: 'relative' }}>
      <input
        type="checkbox"
        role="switch"
        className="sr-only"
        checked={checked}
        aria-checked={checked}
        onChange={e => onChange(e.target.checked)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      <span
        aria-hidden="true"
        style={{ width: 40, height: 22, borderRadius: 11, background: checked ? 'var(--accent)' : 'var(--border-strong)', position: 'relative', transition: 'background .2s', flexShrink: 0, display: 'inline-block', boxShadow: focused ? '0 0 0 3px var(--accent-light)' : 'none' }}
      >
        <span style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
      </span>
      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{label}</span>
    </label>
  )
}

export default function LeavePolicy({ canManage }) {
  const toast   = useToast()
  const confirm = useConfirm()
  const [active,     setActive]     = useState(null)
  const [policies,   setPolicies]   = useState([])
  const [loading,    setLoading]    = useState(true)
  const [loadErr,    setLoadErr]    = useState(false)
  const [showForm,   setShowForm]   = useState(false)
  const [form,       setForm]       = useState(makeDefaults)
  const [fieldErrs,  setFieldErrs]  = useState({})
  const [saving,     setSaving]     = useState(false)
  const [saveErr,    setSaveErr]    = useState('')
  const [uploading,  setUploading]  = useState(false)
  const [activatingId, setActivatingId] = useState(null)
  const fileRef = useRef()

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(false)
    try {
      const [act, all] = await Promise.all([getActivePolicy(), listPolicies()])
      setActive(act.data)
      setPolicies(all.data || [])
    } catch { setLoadErr(true) } // interceptor already toasts
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!showForm) return
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.confirm-overlay')) setShowForm(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showForm])

  const openForm = () => { setForm(makeDefaults()); setFieldErrs({}); setSaveErr(''); setShowForm(true) }

  const handleSave = async () => {
    if (saving) return
    const errs = validatePolicy(form)
    setFieldErrs(errs)
    if (Object.keys(errs).length) { setSaveErr('Please fix the highlighted fields'); return }
    setSaving(true); setSaveErr('')
    try {
      const payload = { ...form, name: form.name.trim() }
      NUMBER_FIELDS.forEach(k => { payload[k] = Number(payload[k]) || 0 })
      await createPolicy(payload)
      setShowForm(false); setForm(makeDefaults()); load()
      toast.success('Leave policy created and activated')
    } catch (e) { setSaveErr(friendlyError(e, 'Save failed')) }
    finally { setSaving(false) }
  }

  const handleUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !active?.id) return
    setUploading(true)
    try { await uploadPolicyDoc(active.id, file); toast.success('Policy document uploaded'); load() }
    catch { /* interceptor shows the error toast */ }
    finally { setUploading(false); e.target.value = '' }
  }

  const handleActivate = async (p) => {
    if (activatingId) return
    const ok = await confirm({
      title: `Activate "${p.name}"?`,
      message: 'This replaces the current active policy for the whole organisation. New leave requests will be validated against this policy\'s entitlements.',
      confirmLabel: 'Activate',
    })
    if (!ok) return
    setActivatingId(p.id)
    try { await activatePolicy(p.id); toast.success(`"${p.name}" is now the active policy`); load() }
    catch { /* interceptor shows the error toast */ }
    finally { setActivatingId(null) }
  }

  const f = (k) => e => {
    const val = typeof e === 'boolean' ? e
      : NUMBER_FIELDS.includes(k) ? (e.target.value === '' ? '' : Number(e.target.value))
      : e.target.value
    setForm(p => ({ ...p, [k]: val }))
    if (fieldErrs[k]) setFieldErrs(p => { const n = { ...p }; delete n[k]; return n })
  }

  const fieldError = (k) => fieldErrs[k] && (
    <div id={`policy-${k}-err`} role="alert" style={{ color: 'var(--danger)', fontSize: 12, marginTop: 4 }}>{fieldErrs[k]}</div>
  )
  const errProps = (k) => fieldErrs[k] ? { 'aria-invalid': true, 'aria-describedby': `policy-${k}-err`, style: { borderColor: 'var(--danger)' } } : {}

  const hasInactive = policies.some(p => !p.is_active)

  if (loading) return <div className="loading-spinner"><div className="spinner" /></div>

  if (loadErr) return (
    <div className="empty-state" role="alert">
      <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>cloud_off</span>
      <p>Couldn't load the leave policy.</p>
      <button type="button" className="btn btn-secondary" style={{ marginTop: 12 }} onClick={load}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>Retry
      </button>
    </div>
  )

  return (
    <div style={{ padding: '0 0 24px' }}>
      {canManage && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <button type="button" className="cmd-btn primary" onClick={openForm}>
            <span className="material-icons" aria-hidden="true">add</span>New Policy
          </button>
          {active?.id && (
            <>
              <button type="button" className="cmd-btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
                <span className="material-icons" aria-hidden="true">upload_file</span>{uploading ? 'Uploading…' : 'Upload Document'}
              </button>
              <input ref={fileRef} type="file" aria-label="Upload policy document" accept=".pdf,.doc,.docx" style={{ display: 'none' }} onChange={handleUpload} />
            </>
          )}
        </div>
      )}

      {/* No custom policy yet: the backend falls back to system defaults */}
      {active && !active.id && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--info-bg)', color: 'var(--text-secondary)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          <span className="material-icons" aria-hidden="true" style={{ color: 'var(--info)', fontSize: 18 }}>info</span>
          <span>No leave policy has been created yet, so system defaults apply.{canManage ? ' Create a policy to set your organisation\'s entitlements.' : ''}</span>
        </div>
      )}

      {!active && (
        <div className="empty-state">
          <span className="material-icons" aria-hidden="true">policy</span>
          <p>No leave policy found</p>
          {canManage && <button type="button" className="btn btn-primary" style={{ marginTop: 12 }} onClick={openForm}>Create Policy</button>}
        </div>
      )}

      {/* Active policy summary cards */}
      {active && (
        <>
          <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
            Active Policy — {active.name}
            {active.id && <span className="tag tag-success" style={{ marginLeft: 8, textTransform: 'none', letterSpacing: 0 }}>Live</span>}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
            <PolicyStat icon="beach_access"   label="Casual Leave"    value={`${active.casual_days}d`}    color="#2563eb" />
            <PolicyStat icon="local_hospital" label="Sick Leave"      value={`${active.sick_days}d`}      color="#16a34a" />
            <PolicyStat icon="star"           label="Earned Leave"    value={`${active.earned_days}d`}    color="#b45309" />
            <PolicyStat icon="child_care"     label="Maternity"       value={`${active.maternity_days}d`} color="#8764b8" />
            <PolicyStat icon="man"            label="Paternity"       value={`${active.paternity_days}d`} color="#e3008c" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 16 }}>
            {[
              { label: 'Unpaid Leave',      val: active.unpaid_allowed ? 'Allowed' : 'Not Allowed',     ok: active.unpaid_allowed },
              { label: 'Salary LOP Deduct', val: active.lop_deduction  ? 'Enabled' : 'Disabled',        ok: active.lop_deduction  },
              { label: 'Carry Forward',     val: active.carry_forward   ? `Up to ${active.carry_forward_max}d` : 'Disabled', ok: active.carry_forward },
            ].map(item => (
              <div key={item.label} style={{ background: 'var(--surface-alt)', borderRadius: 8, padding: '10px 14px' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{item.label}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: item.ok ? 'var(--success)' : 'var(--text-secondary)' }}>{item.val}</div>
              </div>
            ))}
          </div>

          {active.document_filename && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--success-bg)', borderRadius: 8, marginBottom: 16 }}>
              <span className="material-icons" aria-hidden="true" style={{ color: 'var(--success)' }}>picture_as_pdf</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--success)' }}>{active.document_filename}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Policy document attached</div>
              </div>
              {active.document_url && (
                <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={async () => {
                  // Signed-in download: the file is no longer on a public URL
                  try {
                    const res = await downloadPolicyDoc(active.id)
                    const url = URL.createObjectURL(res.data)
                    const a = document.createElement('a')
                    a.href = url; a.download = active.document_filename || 'leave-policy'
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(url), 1000)
                  } catch { /* interceptor shows the error toast */ }
                }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>download</span>Download
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Policy history */}
      {(policies.length > 1 || hasInactive) && (
        <>
          <h3 style={{ margin: '16px 0 10px', fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Policy History</h3>
          <div className="table-container">
            <table>
              <thead><tr><th>Name</th><th>Effective From</th><th>Casual</th><th>Sick</th><th>Earned</th><th>LOP Deduction</th><th>Status</th>{canManage && <th>Actions</th>}</tr></thead>
              <tbody>
                {policies.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{new Date(p.effective_from + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                    <td style={{ textAlign: 'center' }}>{p.casual_days}d</td>
                    <td style={{ textAlign: 'center' }}>{p.sick_days}d</td>
                    <td style={{ textAlign: 'center' }}>{p.earned_days}d</td>
                    <td style={{ textAlign: 'center' }}>{p.lop_deduction ? <span className="tag tag-success">On</span> : <span className="tag tag-neutral">Off</span>}</td>
                    <td>{p.is_active ? <span className="tag tag-success">Active</span> : <span className="tag tag-neutral">Inactive</span>}</td>
                    {canManage && <td>{!p.is_active && <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleActivate(p)} disabled={!!activatingId}>{activatingId === p.id ? 'Activating…' : 'Activate'}</button>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* New policy form modal */}
      {showForm && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowForm(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-policy-title" style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <h3 id="create-policy-title">Create Leave Policy</h3>
              <button type="button" className="modal-close" aria-label="Close" onClick={() => setShowForm(false)}><span className="material-icons" aria-hidden="true">close</span></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="policy-name">Policy Name *</label>
                <input id="policy-name" className="form-input" value={form.name} onChange={f('name')} placeholder="e.g. FY 2026-27 Leave Policy" {...errProps('name')} />
                {fieldError('name')}
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="policy-effective_from">Effective From *</label>
                <input id="policy-effective_from" className="form-input" type="date" value={form.effective_from} onChange={f('effective_from')} {...errProps('effective_from')} />
                {fieldError('effective_from')}
              </div>

              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-secondary)', margin: '16px 0 10px' }}>Leave Entitlements (days per year)</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {[
                  { key: 'casual_days',    label: 'Casual Leave' },
                  { key: 'sick_days',      label: 'Sick Leave' },
                  { key: 'earned_days',    label: 'Earned Leave' },
                  { key: 'maternity_days', label: 'Maternity Leave' },
                  { key: 'paternity_days', label: 'Paternity Leave' },
                ].map(({ key, label }) => (
                  <div key={key} className="form-group">
                    <label className="form-label" htmlFor={`policy-${key}`}>{label} (days)</label>
                    <input id={`policy-${key}`} className="form-input" type="number" min={0} step={1} value={form[key]} onChange={f(key)} {...errProps(key)} />
                    {fieldError(key)}
                  </div>
                ))}
              </div>

              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-secondary)', margin: '16px 0 10px' }}>Rules</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Toggle checked={form.unpaid_allowed} onChange={f('unpaid_allowed')} label="Allow unpaid / LOP leave" />
                <Toggle checked={form.lop_deduction}  onChange={f('lop_deduction')}  label="Deduct salary for unpaid leave (per-day rate)" />
                <Toggle checked={form.carry_forward}   onChange={f('carry_forward')}  label="Allow carry-forward of unused leaves" />
                {form.carry_forward && (
                  <div className="form-group" style={{ paddingLeft: 52 }}>
                    <label className="form-label" htmlFor="policy-carry_forward_max">Max carry-forward days</label>
                    <input id="policy-carry_forward_max" className="form-input" type="number" min={0} max={30} step={1} value={form.carry_forward_max} onChange={f('carry_forward_max')} {...errProps('carry_forward_max')} style={{ width: 100, ...(fieldErrs.carry_forward_max ? { borderColor: 'var(--danger)' } : {}) }} />
                    {fieldError('carry_forward_max')}
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label" htmlFor="policy-approval_levels">Approval Levels</label>
                <select id="policy-approval_levels" className="form-select" value={form.approval_levels} onChange={f('approval_levels')}>
                  <option value={1}>1 — Manager only</option>
                  <option value={2}>2 — Manager → HR</option>
                  <option value={3}>3 — Manager → HR → Admin/CEO</option>
                </select>
                <p className="form-hint" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  Each step needs a different person. HR covers the manager step for people without a manager, and an admin or CEO can give final approval at any step. Requests already in progress keep the levels they started with.
                </p>
              </div>

              {saveErr && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{saveErr}</p>}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Create & Activate Policy'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
