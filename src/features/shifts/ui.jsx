import React, { useCallback, useEffect, useId, useState } from 'react'
import { toLocalISO } from '../../lib/dates'

// ── constants ────────────────────────────────────────────────────────────────
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']   // index = backend weekday (Mon=0)

export const SWATCHES = ['#5b58e8', '#2563eb', '#0891b2', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#9333ea', '#475569']

export const ATT_STATUS = {
  present:    { label: 'Present',    color: '#16a34a', bg: '#dcfce7' },
  late:       { label: 'Late',       color: '#b45309', bg: '#fef3c7' },
  half_day:   { label: 'Half day',   color: '#c2410c', bg: '#ffedd5' },
  absent:     { label: 'Absent',     color: '#dc2626', bg: '#fee2e2' },
  leave:      { label: 'On leave',   color: '#2563eb', bg: '#dbeafe' },
  weekly_off: { label: 'Weekly off', color: '#64748b', bg: '#f1f5f9' },
  holiday:    { label: 'Holiday',    color: '#0f766e', bg: '#ccfbf1' },
}

export const EXCEPTION_LABELS = {
  late: 'Late arrival', early_exit: 'Early exit', missing_out: 'Missing check-out', missing_in: 'Missing check-in',
  overtime: 'Overtime', absent: 'Absent', half_day: 'Half day', off_day_work: 'Worked on off day',
}

export const SOURCE_LABELS = {
  web: 'Web', mobile: 'Mobile', biometric: 'Biometric', import: 'Import', manual: 'Manual',
  regularization: 'Regularization', manual_edit: 'HR edit', legacy: 'Earlier record',
}

// ── helpers ──────────────────────────────────────────────────────────────────
export const asList = r => (Array.isArray(r?.data) ? r.data : [])

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  return toLocalISO(new Date(y, m - 1, d + n))
}

export function mondayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const back = (dt.getDay() + 6) % 7
  return toLocalISO(new Date(y, m - 1, d - back))
}

export function monthStart(iso) { return iso.slice(0, 8) + '01' }
export function monthEnd(iso) {
  const [y, m] = iso.split('-').map(Number)
  return toLocalISO(new Date(y, m, 0))
}

export function fmtDay(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', opts)
}

export function fmtMins(mins) {
  if (!mins) return '0m'
  const h = Math.floor(mins / 60), m = mins % 60
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`
}

export function weekdayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return (new Date(y, m - 1, d).getDay() + 6) % 7
}

// ── components ───────────────────────────────────────────────────────────────
export function Spinner({ size = 16 }) {
  return <div className="spinner" style={{ width: size, height: size, borderWidth: 2, borderTopColor: '#5b58e8', borderColor: 'rgba(91,88,232,.2)' }} />
}

export function Loading() {
  return <div style={{ display: 'flex', justifyContent: 'center', padding: 50 }} role="status" aria-label="Loading"><Spinner size={30} /></div>
}

export function ErrorBar({ message, onRetry }) {
  if (!message) return null
  return (
    <div role="alert" style={{ padding: '12px 16px', background: 'var(--danger-bg)', border: '1px solid var(--danger)', borderRadius: 10, color: 'var(--danger)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, flexShrink: 0 }}>error</span>
      <span style={{ flex: 1 }}>{message}</span>
      {onRetry && <button type="button" onClick={onRetry} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontWeight: 600, fontSize: 12 }}>Retry</button>}
    </div>
  )
}

export function Empty({ icon, title, sub, action }) {
  return (
    <div style={{ padding: 48, textAlign: 'center', border: '2px dashed var(--border)', borderRadius: 16 }}>
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 44, color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>{icon}</span>
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>{title}</div>
      {sub && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: action ? 16 : 0 }}>{sub}</div>}
      {action}
    </div>
  )
}

const labelStyle = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 5 }

export function Field({ label, value, onChange, type = 'text', placeholder = '', options, required, disabled, hint, min, max, step, list }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} style={labelStyle}>{label}{required && <span style={{ color: '#ef4444' }}> *</span>}</label>
      {options ? (
        <select id={id} className="form-input" value={value ?? ''} onChange={e => onChange(e.target.value)} disabled={disabled} required={required}>
          {options.map(o => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input id={id} className="form-input" type={type} value={value ?? ''} onChange={e => onChange(e.target.value)}
          placeholder={placeholder} disabled={disabled} required={required} min={min} max={max} step={step} list={list} />
      )}
      {hint && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{hint}</div>}
    </div>
  )
}

export function FieldLabel({ children, htmlFor }) {
  return <label htmlFor={htmlFor} style={labelStyle}>{children}</label>
}

export function Modal({ title, icon, onClose, children, width = 460, busy = false, footer }) {
  const titleId = useId()
  const close = useCallback(() => { if (!busy) onClose() }, [busy, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={e => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ background: 'var(--surface)', borderRadius: 18, width: '100%', maxWidth: width, boxShadow: '0 24px 80px rgba(0,0,0,.25)', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(91,88,232,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: '#5b58e8' }}>{icon}</span>
          </div>
          <h2 id={titleId} style={{ margin: 0, fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', flex: 1 }}>{title}</h2>
          <button type="button" onClick={close} disabled={busy} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 20, color: 'var(--text-muted)' }}>close</span>
          </button>
        </div>
        <div style={{ overflowY: 'auto', padding: '18px 22px 22px' }}>{children}</div>
        {footer && <div style={{ padding: '12px 22px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8, flexShrink: 0 }}>{footer}</div>}
      </div>
    </div>
  )
}

export function ModalError({ message }) {
  if (!message) return null
  return <div role="alert" style={{ padding: '9px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>{message}</div>
}

export function Kpi({ icon, label, value, tone = '#5b58e8', active, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? !!active : undefined}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14, background: 'var(--surface)', border: `1px solid ${active ? tone : 'var(--border)'}`, cursor: onClick ? 'pointer' : 'default', textAlign: 'left', boxShadow: active ? `0 0 0 2px ${tone}22` : 'none' }}>
      <span style={{ width: 38, height: 38, borderRadius: 10, background: `${tone}1a`, color: tone, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} aria-hidden="true">
        <span className="material-icons" style={{ fontSize: 20 }}>{icon}</span>
      </span>
      <span>
        <span style={{ display: 'block', fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{value}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{label}</span>
      </span>
    </Tag>
  )
}

export function StatusPill({ status }) {
  const c = ATT_STATUS[status]
  if (!c) return <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{status || '—'}</span>
  return <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: c.bg, color: c.color }}>{c.label}</span>
}

export function ShiftChip({ name, code, color, small }) {
  const c = color || '#5b58e8'
  return (
    <span title={name} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: small ? 26 : 32, padding: small ? '2px 5px' : '3px 8px', borderRadius: 6, fontSize: small ? 10 : 11, fontWeight: 800, background: `${c}22`, color: c, border: `1px solid ${c}55`, letterSpacing: '.02em' }}>
      {code || name}
    </span>
  )
}

export function DateRange({ start, end, onChange, max }) {
  const sid = useId(), eid = useId()
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <label htmlFor={sid} className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Start date</label>
      <input id={sid} type="date" className="form-input" style={{ width: 'auto' }} value={start} max={end || max} onChange={e => onChange(e.target.value, end)} />
      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>to</span>
      <label htmlFor={eid} className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>End date</label>
      <input id={eid} type="date" className="form-input" style={{ width: 'auto' }} value={end} min={start} max={max} onChange={e => onChange(start, e.target.value)} />
    </div>
  )
}

/** Searchable checkbox list of employees. */
export function PeoplePicker({ users, selected, onChange, height = 220 }) {
  const [q, setQ] = useState('')
  const id = useId()
  const shown = users.filter(u => !q || u.name?.toLowerCase().includes(q.toLowerCase()) || (u.department || '').toLowerCase().includes(q.toLowerCase()) || (u.employee_id || '').toLowerCase().includes(q.toLowerCase()))
  const set = new Set(selected)
  const toggle = uid => { const n = new Set(set); n.has(uid) ? n.delete(uid) : n.add(uid); onChange([...n]) }
  const allShown = shown.length > 0 && shown.every(u => set.has(u.id))
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input id={id} type="search" className="form-input" placeholder="Search employees…" aria-label="Search employees" value={q} onChange={e => setQ(e.target.value)} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
          const n = new Set(set); shown.forEach(u => allShown ? n.delete(u.id) : n.add(u.id)); onChange([...n])
        }}>{allShown ? 'Clear' : 'All'}</button>
      </div>
      <div style={{ maxHeight: height, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10 }} role="group" aria-label="Employees">
        {shown.length === 0 && <div style={{ padding: 14, fontSize: 12, color: 'var(--text-muted)' }}>No employees match.</div>}
        {shown.map(u => (
          <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--border)', cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={set.has(u.id)} onChange={() => toggle(u.id)} />
            <span style={{ flex: 1, color: 'var(--text-primary)' }}>{u.name}</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{u.department || ''}</span>
          </label>
        ))}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{selected.length} selected</div>
    </div>
  )
}

export const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14 }
export const th = { textAlign: 'left', padding: '10px 12px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', background: 'var(--surface)' }
export const td = { padding: '10px 12px', fontSize: 13, color: 'var(--text-primary)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
