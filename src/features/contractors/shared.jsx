import React from 'react'

export { asList, card, th, td, Empty, ErrorBar, Field, FieldLabel, Kpi, Loading, Modal, ModalError, Spinner, DateRange, addDays, fmtDay } from '../shifts/ui'

export const inr = n => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const num = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Form values → request body: blank strings become null. */
export const clean = form => Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v]))

/** A small coloured tag. */
export function Chip({ label, color = '#64748b', bg, title }) {
  return (
    <span title={title || label} style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', color, background: bg || `${color}1a` }}>
      {label}
    </span>
  )
}

export const CONTRACT_STATE = {
  active:     { label: 'Active',     color: '#16a34a' },
  expiring:   { label: 'Expiring',   color: '#d97706' },
  expired:    { label: 'Expired',    color: '#dc2626' },
  upcoming:   { label: 'Upcoming',   color: '#2563eb' },
  terminated: { label: 'Terminated', color: '#64748b' },
}

export function ContractChip({ state, daysLeft }) {
  const c = CONTRACT_STATE[state]
  if (!c) return <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>
  const extra = state === 'expiring' && daysLeft != null ? ` · ${daysLeft}d` : ''
  return <Chip label={c.label + extra} color={c.color} />
}

export const COMPLIANCE = {
  ok:       { label: 'Compliant', color: '#16a34a' },
  expiring: { label: 'Expiring',  color: '#d97706' },
  expired:  { label: 'Expired',   color: '#dc2626' },
  missing:  { label: 'Missing',   color: '#dc2626' },
}

export function ComplianceChip({ compliance, labels = {} }) {
  if (!compliance) return null
  const c = COMPLIANCE[compliance.status] || COMPLIANCE.ok
  const names = list => (list || []).map(k => labels[k] || k.replace(/_/g, ' ')).join(', ')
  const parts = []
  if (compliance.missing?.length) parts.push(`Missing: ${names(compliance.missing)}`)
  if (compliance.expired?.length) parts.push(`Expired: ${names(compliance.expired)}`)
  if (compliance.expiring?.length) parts.push(`Expiring: ${names(compliance.expiring)}`)
  return <Chip label={c.label} color={c.color} title={parts.join(' · ') || 'All required documents are valid'} />
}

export const FLAG_LABELS = {
  no_contract:      { label: 'No contract',      color: '#dc2626', tip: 'The worker is not linked to a contract, so nothing is billed.' },
  outside_contract: { label: 'Outside contract', color: '#d97706', tip: 'Some worked days fall outside the contract dates and were not billed.' },
  open_review:      { label: 'Under review',     color: '#7c3aed', tip: 'Some billed days still have open attendance review items.' },
  no_rate:          { label: 'No rate',          color: '#dc2626', tip: 'Neither the worker nor the contract has a rate per day.' },
}

export function SectionHead({ title, sub, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</h2>
        {sub && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{sub}</p>}
      </div>
      {children}
    </div>
  )
}

export function Select({ label, value, onChange, options, style }) {
  return (
    <select className="form-input" aria-label={label} value={value ?? ''} onChange={e => onChange(e.target.value)} style={{ width: 'auto', minWidth: 150, ...style }}>
      {options.map(o => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
    </select>
  )
}

export function Grid({ children, cols = 2 }) {
  return <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gap: 12 }}>{children}</div>
}

export const labelMap = list => Object.fromEntries((list || []).map(t => [t.key, t.label]))
