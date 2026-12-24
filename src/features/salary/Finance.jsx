import React, { useState, useEffect, useCallback } from 'react'
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import {
  getTeamSalaries, getUserSalary, setSalary,
  getPayslips, getPayslipMonthlySummary, generatePayslip,
  getPayrollRuns, previewPayroll, runPayroll,
  downloadPayslipPdf, getTeamSalaryRevisions,
} from './api'
import { useConfirm } from '../../context/ConfirmContext'
import { friendlyError } from '../../lib/axios'
import { todayISO, lastDayOfMonthISO } from '../../lib/dates'

// ─── helpers ─────────────────────────────────────────────────────────────────
const fmt  = (n) => n != null ? `₹${Number(n).toLocaleString('en-IN')}` : '—'
const pct  = (n) => n != null ? `${n}%` : '—'
const fmtM = (m) => { if (!m) return '—'; const [y, mo] = m.split('-'); return new Date(y, mo - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) }
const initials = (name) => (name || '?').split(' ').filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?'
const matches  = (q, ...vals) => vals.some(v => String(v ?? '').toLowerCase().includes(q))
// Number from a form field; blank/invalid → fallback, but an explicit 0 is kept.
const numOr = (v, fallback) => {
  if (v == null || String(v).trim() === '') return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const RUN_STATUS_CLS = { completed: 'tag-success', success: 'tag-success', failed: 'tag-danger', error: 'tag-danger', processing: 'tag-warning', running: 'tag-warning', pending: 'tag-warning', draft: 'tag-warning' }
const RUN_STATUS_ICON = { 'tag-success': 'check_circle', 'tag-danger': 'error', 'tag-warning': 'schedule', 'tag-neutral': 'info' }

// Shared inline error block with retry, used when a load fails (so it isn't mistaken for "no data").
function LoadError({ message, onRetry, title = "Couldn't load this data" }) {
  return (
    <div className="empty-state" role="alert" style={{ padding: 36 }}>
      <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>error_outline</span>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      <p style={{ marginBottom: 12 }}>{message}</p>
      <button className="btn btn-secondary btn-sm" onClick={onRetry}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>refresh</span>Retry
      </button>
    </div>
  )
}

function ROLE_TAG({ role }) {
  const map = { admin:'#16a34a', hr:'#ec4899', manager:'#f59e0b', member:'#5b58e8', ceo:'#8b5cf6' }
  return <span style={{ fontSize:10, padding:'2px 8px', borderRadius:10, background:`${map[role]||'#5b58e8'}20`, color:map[role]||'#5b58e8', fontWeight:700, textTransform:'uppercase' }}>{role}</span>
}


// ─── Salary breakdown card ────────────────────────────────────────────────────
function SalaryBreakdown({ salary }) {
  if (!salary?.current) return (
    <div className="card" style={{ padding: 32, textAlign: 'center' }}>
      <span className="material-icons" style={{ fontSize: 44, color: 'var(--text-muted)', marginBottom: 10 }}>payments</span>
      <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>No salary on record</div>
      <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Contact HR to set up your salary structure.</div>
    </div>
  )
  const s = salary.current
  const gross = Number(s.gross) || 0
  const share = (v) => gross > 0 ? `${Math.max(0, Math.min(100, Math.round((Number(v) || 0) / gross * 100)))}%` : '0%'
  const earningRows = [
    { label: 'Basic Salary', value: s.basic, pct: share(s.basic), color: '#3431cc' },
    { label: 'House Rent Allowance', value: s.hra, pct: share(s.hra), color: '#2563eb' },
    { label: 'Special Allowance', value: s.special_allowance, pct: share(s.special_allowance), color: '#038387' },
    { label: 'Other Allowances', value: s.other_allowances, pct: share(s.other_allowances), color: '#8764b8' },
  ].filter(r => r.value > 0)

  const deductionRows = [
    { label: `PF (${s.pf_employee_pct}% of Basic)`, value: s.pf_employee, color: '#dc2626' },
    { label: 'Professional Tax', value: s.professional_tax, color: '#c43e1c' },
    { label: 'Other Deductions', value: s.other_deductions, color: '#986f0b' },
  ].filter(r => r.value > 0)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      {/* Earnings */}
      <div className="card">
        <div className="card-header">
          <span className="material-icons" style={{ color: '#3431cc' }}>trending_up</span>
          <span className="card-title">Earnings</span>
          <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15, color: '#16a34a' }}>{fmt(s.gross)}</span>
        </div>
        <div className="card-body" style={{ padding: '8px 16px 16px' }}>
          {earningRows.map(r => (
            <div key={r.label} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{r.label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{r.pct}</span>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{fmt(r.value)}</span>
                </div>
              </div>
              <div style={{ height: 4, background: 'var(--border)', borderRadius: 4 }}>
                <div style={{ height: '100%', width: r.pct, background: r.color, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Deductions */}
      <div className="card">
        <div className="card-header">
          <span className="material-icons" style={{ color: '#dc2626' }}>remove_circle_outline</span>
          <span className="card-title">Deductions</span>
          <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15, color: '#dc2626' }}>–{fmt(s.total_deductions)}</span>
        </div>
        <div className="card-body" style={{ padding: '8px 16px 16px' }}>
          {deductionRows.map(r => (
            <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{r.label}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: r.color }}>–{fmt(r.value)}</span>
            </div>
          ))}
          {/* Net pay */}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0 0', marginTop: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Net Take-Home</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: '#16a34a' }}>{fmt(s.net)}</span>
          </div>
        </div>
      </div>

      {/* CTC summary */}
      <div className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0 }}>
          {[
            { label: 'Annual CTC',   value: fmt(s.gross * 12),  icon: 'account_balance',   color: '#3431cc' },
            { label: 'Monthly Gross', value: fmt(s.gross),       icon: 'payments',           color: '#2563eb' },
            { label: 'Monthly Net',  value: fmt(s.net),          icon: 'savings',            color: '#16a34a' },
            { label: 'Since',        value: s.effective_from ? new Date(s.effective_from).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—', icon: 'event', color: '#b45309' },
          ].map((item, i) => (
            <div key={item.label} style={{ padding: '16px 20px', borderRight: i < 3 ? '1px solid var(--border)' : 'none', textAlign: 'center' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: `${item.color}15`, color: item.color, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px' }}>
                <span className="material-icons" style={{ fontSize: 18 }}>{item.icon}</span>
              </div>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>{item.value}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{item.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Hike chart ───────────────────────────────────────────────────────────────
function HikeChart({ history }) {
  if (!history || history.length < 2) return (
    <div className="card">
      <div className="card-header">
        <span className="material-icons" style={{ color: '#16a34a' }}>trending_up</span>
        <span className="card-title">Salary Hike History</span>
      </div>
      <div className="empty-state" style={{ padding: 28 }}>
        <span className="material-icons">show_chart</span>
        <p>At least 2 salary revisions needed to show the hike chart.</p>
      </div>
    </div>
  )

  const data = history.map(h => ({
    date: new Date(h.effective_from).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
    net: h.net,
    hike: h.hike_pct,
  }))

  return (
    <div className="card">
      <div className="card-header">
        <span className="material-icons" style={{ color: '#16a34a' }}>trending_up</span>
        <span className="card-title">Salary Hike History</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>{history.length} revisions</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: '12px 16px 0' }}>
        {/* Net salary trend */}
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>NET SALARY TREND</div>
          <div style={{ height: 160 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={v => [fmt(v), 'Net Pay']} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                <Line type="monotone" dataKey="net" stroke="#3431cc" strokeWidth={2.5} dot={{ r: 4, fill: '#3431cc' }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        {/* Hike % bar */}
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 600 }}>HIKE % PER REVISION</div>
          <div style={{ height: 160 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.slice(1)} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
                <Tooltip formatter={v => [`${v}%`, 'Hike']} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                <ReferenceLine y={0} stroke="var(--border)" />
                <Bar dataKey="hike" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {data.slice(1).map((d, i) => <Cell key={i} fill={d.hike >= 0 ? '#16a34a' : '#dc2626'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Revision timeline */}
      <div style={{ padding: '12px 16px 16px' }}>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>REVISION HISTORY</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {[...history].reverse().map((h, i) => (
            <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: i === 0 ? 'var(--success-bg)' : 'var(--surface-alt)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: i === 0 ? 'var(--success)' : 'var(--border-strong)', flexShrink: 0 }} />
              <div style={{ flex: 1, fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>{fmt(h.net)}</span>
                <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: 12 }}>
                  {new Date(h.effective_from).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </div>
              {i === 0 && <span className="tag tag-success" style={{ fontSize: 10, fontWeight: 700 }}>CURRENT</span>}
              {!!h.hike_pct && (
                <span style={{ fontSize: 12, fontWeight: 700, color: h.hike_pct > 0 ? 'var(--success)' : 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{h.hike_pct > 0 ? 'arrow_upward' : 'arrow_downward'}</span>
                  <span className="sr-only">{h.hike_pct > 0 ? 'Increase of' : 'Decrease of'}</span>
                  {Math.abs(h.hike_pct)}%
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Payslip list ─────────────────────────────────────────────────────────────
function PayslipList({ payslips, employee, loading, orgName }) {
  const [downloading, setDownloading] = useState(null)

  const handleDownload = async (ps) => {
    setDownloading(ps.id)
    try {
      const res = await downloadPayslipPdf(ps.id)
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `Payslip_${(employee?.name || 'employee').replace(/\s+/g, '_')}_${ps.month}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      // axios interceptor shows error toast
    } finally {
      setDownloading(null)
    }
  }

  if (loading) return <div className="loading-spinner"><div className="spinner" /></div>
  if (!payslips.length) return (
    <div className="empty-state" style={{ padding: 36 }}>
      <span className="material-icons">receipt_long</span>
      <p>No payslips generated yet.</p>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {payslips.map(ps => (
        <div key={ps.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, boxShadow: 'var(--shadow-sm)' }}>
          {/* Month icon */}
          <div aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 10, background: 'var(--accent-light)', color: 'var(--accent)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase' }}>
              {new Date(ps.month + '-01').toLocaleDateString('en-IN', { month: 'short' })}
            </span>
            <span style={{ fontSize: 13, fontWeight: 800, lineHeight: 1 }}>
              {new Date(ps.month + '-01').getFullYear().toString().slice(2)}
            </span>
          </div>

          {/* Info */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{fmtM(ps.month)}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {ps.paid_days}/{ps.working_days} days paid
              {ps.lop_days > 0 && <span style={{ color: '#dc2626', marginLeft: 8 }}>· {ps.lop_days} LOP</span>}
            </div>
          </div>

          {/* Salary columns */}
          <div style={{ textAlign: 'right', minWidth: 80 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Gross</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{fmt(ps.gross_salary)}</div>
          </div>
          <div style={{ textAlign: 'right', minWidth: 80 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Deductions</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#dc2626' }}>–{fmt(ps.total_deductions)}</div>
          </div>
          <div style={{ textAlign: 'right', minWidth: 90 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Net Pay</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#16a34a' }}>{fmt(ps.net_salary)}</div>
          </div>

          {/* Download */}
          <button
            className="btn btn-primary btn-sm"
            style={{ flexShrink: 0, gap: 6 }}
            onClick={() => handleDownload(ps)}
            disabled={downloading === ps.id}
            aria-label={`Download payslip PDF for ${fmtM(ps.month)}`}
          >
            {downloading === ps.id
              ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
              : <span className="material-icons" style={{ fontSize: 15 }}>download</span>}
            PDF
          </button>
        </div>
      ))}
    </div>
  )
}

// ─── Set Salary Modal ─────────────────────────────────────────────────────────
function SetSalaryModal({ targetUser, existingNet, onClose, onSaved }) {
  const today = todayISO()
  const [form, setForm] = useState({
    basic: '', hra: '', special_allowance: '0', other_allowances: '0',
    pf_employee_pct: '12', professional_tax: '200', other_deductions: '0',
    effective_from: today, notes: '',
  })
  const [hikePct,      setHikePct]      = useState('')
  const [currentSal,  setCurrentSal]   = useState(null)  // existing salary snapshot for hike calc
  const [fetchingCur, setFetchingCur]  = useState(false)
  const [saving,      setSaving]       = useState(false)
  const [err,         setErr]          = useState('')
  const [curErr,      setCurErr]       = useState('')    // prefill failed → saving blocked
  const [prefillTry,  setPrefillTry]   = useState(0)

  // Pre-fill form with current salary when editing
  useEffect(() => {
    if (!existingNet) return
    const uid = targetUser.user_id || targetUser.id
    setFetchingCur(true); setCurErr('')
    getUserSalary(uid)
      .then(r => {
        const s = r.data?.current
        if (!s) return
        setCurrentSal(s)
        setForm(f => ({
          ...f,
          basic:              String(s.basic              ?? ''),
          hra:                String(s.hra                ?? ''),
          special_allowance:  String(s.special_allowance ?? 0),
          other_allowances:   String(s.other_allowances  ?? 0),
          pf_employee_pct:    String(s.pf_employee_pct   ?? 12),
          professional_tax:   String(s.professional_tax  ?? 200),
          other_deductions:   String(s.other_deductions  ?? 0),
        }))
      })
      // Don't show a blank form that could overwrite the existing structure.
      .catch(e => setCurErr(friendlyError(e, "Couldn't load the current salary.")))
      .finally(() => setFetchingCur(false))
  }, [targetUser, existingNet, prefillTry])

  const close = useCallback(() => { if (!saving) onClose() }, [saving, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  // Apply hike % — scales basic, hra, special, other allowances proportionally
  const applyHike = (pct) => {
    setHikePct(pct)
    if (!currentSal || !pct || isNaN(parseFloat(pct))) return
    const factor = 1 + parseFloat(pct) / 100
    setForm(f => ({
      ...f,
      basic:             Math.round((currentSal.basic             || 0) * factor).toString(),
      hra:               Math.round((currentSal.hra               || 0) * factor).toString(),
      special_allowance: Math.round((currentSal.special_allowance || 0) * factor).toString(),
      other_allowances:  Math.round((currentSal.other_allowances  || 0) * factor).toString(),
    }))
  }

  // Reset hike when a field is manually edited
  const setField = (key, val) => { setHikePct(''); setForm(f => ({ ...f, [key]: val })) }

  const autoHRA  = form.basic ? (parseFloat(form.basic) * 0.4).toFixed(0) : ''
  const gross    = [form.basic, form.hra || autoHRA, form.special_allowance, form.other_allowances]
                     .reduce((s, v) => s + (parseFloat(v) || 0), 0)
  // Same fallbacks as handleSave so the preview matches what is saved (blank → default, 0 → 0).
  const pfPct    = numOr(form.pf_employee_pct, 12)
  const ptAmt    = numOr(form.professional_tax, 200)
  const pf       = Math.min(parseFloat(form.basic) || 0, 15000) * (pfPct / 100)
  const totalDed = pf + ptAmt + (parseFloat(form.other_deductions) || 0)
  const net      = gross - totalDed
  const hikeDiff = existingNet && net > 0 ? ((net - existingNet) / existingNet * 100) : null

  const handleSave = async () => {
    if (saving) return
    if (curErr) { setErr('Load the current salary before saving.'); return }
    if (!form.basic || parseFloat(form.basic) <= 0) { setErr('Basic salary is required'); return }
    if (pfPct < 0 || pfPct > 100) { setErr('PF % must be between 0 and 100'); return }
    if ([form.hra, form.special_allowance, form.other_allowances, form.professional_tax, form.other_deductions].some(v => numOr(v, 0) < 0)) {
      setErr('Amounts cannot be negative'); return
    }
    if (!form.effective_from) { setErr('Effective from date is required'); return }
    setSaving(true); setErr('')
    try {
      await setSalary(targetUser.user_id || targetUser.id, {
        basic:             parseFloat(form.basic),
        hra:               form.hra ? parseFloat(form.hra) : undefined,
        special_allowance: parseFloat(form.special_allowance) || 0,
        other_allowances:  parseFloat(form.other_allowances)  || 0,
        pf_employee_pct:   pfPct,   // explicit 0 is preserved; blank → 12
        professional_tax:  ptAmt,   // explicit 0 is preserved; blank → 200
        other_deductions:  parseFloat(form.other_deductions)  || 0,
        effective_from:    form.effective_from,
        notes:             form.notes || undefined,
      })
      onSaved()
      onClose()
    } catch (e) {
      setErr(friendlyError(e, 'Failed to save salary'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="drawer-overlay" onClick={e => e.target === e.currentTarget && close()}>
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="set-salary-title" style={{ width: 560 }}>
        <div className="drawer-header">
          <div className="drawer-title-section">
            <div className="drawer-section-label">Compensation</div>
            <div className="drawer-title" id="set-salary-title">{existingNet ? 'Update Salary' : 'Set Salary'} — {targetUser.name}</div>
            {existingNet && <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>Current net: {fmt(existingNet)}</div>}
          </div>
          <button onClick={close} disabled={saving} aria-label="Close" style={{ width:34, height:34, borderRadius:8, border:'none', background:'var(--surface-alt)', color:'var(--text-primary)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
          </button>
        </div>

        <div className="drawer-body">
          {fetchingCur ? (
            <div style={{ display:'flex', justifyContent:'center', padding:'20px 0' }}>
              <span className="spinner" style={{ width:24, height:24, borderWidth:3 }} />
            </div>
          ) : curErr ? (
            <LoadError
              title="Couldn't load the current salary"
              message={`${curErr} Saving is disabled so the existing structure isn't overwritten with blank values.`}
              onRetry={() => setPrefillTry(n => n + 1)}
            />
          ) : (
            <>
              {/* Live preview */}
              <div style={{ background: 'var(--accent)', borderRadius: 10, padding: '14px 18px', marginBottom: 16, color: '#fff' }}>
                <div style={{ fontSize: 11, opacity: 0.8 }}>MONTHLY NET PAY (PREVIEW)</div>
                <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>{fmt(Math.max(0, net))}</div>
                <div style={{ display: 'flex', gap: 20, marginTop: 8, fontSize: 12, opacity: 0.85 }}>
                  <span>Gross {fmt(gross)}</span>
                  <span>Deductions {fmt(totalDed)}</span>
                  {hikeDiff !== null && (
                    <span style={{ color: hikeDiff >= 0 ? '#86efac' : '#fca5a5' }}>
                      {hikeDiff >= 0 ? '↑' : '↓'} {Math.abs(hikeDiff).toFixed(1)}% hike
                    </span>
                  )}
                </div>
                {/* Existing vs new comparison bar */}
                {existingNet && net > 0 && (
                  <div style={{ marginTop: 10, display:'flex', alignItems:'center', gap:10, fontSize:11, opacity:0.8 }}>
                    <span>Was {fmt(existingNet)}</span>
                    <div style={{ flex:1, height:3, background:'rgba(255,255,255,0.2)', borderRadius:4 }}>
                      <div style={{ height:'100%', width:`${Math.min(100,(net/Math.max(net,existingNet))*100)}%`, background:'#86efac', borderRadius:4, transition:'width 0.3s' }} />
                    </div>
                    <span>Now {fmt(Math.max(0,net))}</span>
                  </div>
                )}
              </div>

              {/* Quick hike — only shown when editing existing salary */}
              {existingNet && currentSal && (
                <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', background:'var(--surface-alt)', border:'1px solid var(--border)', borderRadius:8, marginBottom:14 }}>
                  <span className="material-icons" style={{ fontSize:18, color:'#16a34a' }}>trending_up</span>
                  <span style={{ fontSize:13, fontWeight:600, flex:1 }}>Quick Hike</span>
                  <div style={{ display:'flex', gap:6 }}>
                    {[5, 10, 15, 20].map(p => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={hikePct===String(p)}
                        aria-label={`Apply ${p}% hike`}
                        onClick={() => applyHike(String(p))}
                        style={{ padding:'4px 10px', borderRadius:6, border:`1px solid ${hikePct===String(p)?'#16a34a':'var(--border)'}`, background: hikePct===String(p)?'#16a34a':'transparent', color: hikePct===String(p)?'#fff':'var(--text-secondary)', fontSize:12, fontWeight:600, cursor:'pointer' }}
                      >{p}%</button>
                    ))}
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:4 }}>
                    <input
                      type="number" min="0" max="200" step="0.5"
                      value={hikePct}
                      onChange={e => applyHike(e.target.value)}
                      placeholder="custom"
                      aria-label="Custom hike percentage"
                      style={{ width:72, padding:'5px 8px', border:'1px solid var(--border)', borderRadius:6, fontSize:12, background:'var(--surface)', color:'var(--text-primary)' }}
                    />
                    <span style={{ fontSize:12, color:'var(--text-muted)' }}>%</span>
                  </div>
                </div>
              )}

              {/* Basic + HRA */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-basic">Basic Salary (₹) *</label>
                  <input id="sal-basic" className="form-input" type="number" min="0" value={form.basic} onChange={e => setField('basic', e.target.value)} placeholder="e.g. 35000" />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-hra">HRA (₹) <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>auto = 40% of basic</span></label>
                  <input id="sal-hra" className="form-input" type="number" min="0" value={form.hra} onChange={e => setField('hra', e.target.value)} placeholder={autoHRA || '0'} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-special">Special Allowance (₹)</label>
                  <input id="sal-special" className="form-input" type="number" min="0" value={form.special_allowance} onChange={e => setField('special_allowance', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-other-allow">Other Allowances (₹)</label>
                  <input id="sal-other-allow" className="form-input" type="number" min="0" value={form.other_allowances} onChange={e => setField('other_allowances', e.target.value)} />
                </div>
              </div>

              <div style={{ margin: '4px 0 8px', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Deductions
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-pf">PF % (of basic)</label>
                  <input id="sal-pf" className="form-input" type="number" min="0" max="100" placeholder="12" value={form.pf_employee_pct} onChange={e => setField('pf_employee_pct', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-pt">Prof. Tax (₹/mo)</label>
                  <input id="sal-pt" className="form-input" type="number" min="0" placeholder="200" value={form.professional_tax} onChange={e => setField('professional_tax', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-other-ded">Other Ded. (₹)</label>
                  <input id="sal-other-ded" className="form-input" type="number" min="0" value={form.other_deductions} onChange={e => setField('other_deductions', e.target.value)} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, marginTop: 4 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-effective">Effective From *</label>
                  <input id="sal-effective" className="form-input" type="date" value={form.effective_from} onChange={e => setForm({ ...form, effective_from: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="sal-notes">Notes</label>
                  <input id="sal-notes" className="form-input" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Annual appraisal, joining package…" />
                </div>
              </div>

              {err && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{err}</p>}
            </>
          )}
        </div>

        <div className="drawer-footer">
          <button className="btn btn-secondary" onClick={close} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving || fetchingCur || !!curErr}>
            {saving ? 'Saving…' : existingNet ? 'Update Salary' : 'Set Salary'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Generate Payslip Modal ────────────────────────────────────────────────────
function GenerateModal({ targetUser, onClose, onGenerated }) {
  const thisMonth = todayISO().slice(0, 7)
  const [month,      setMonth]      = useState(thisMonth)
  const [step,       setStep]       = useState(1)          // 1=pick month, 2=review+confirm
  const [report,     setReport]     = useState(null)
  const [loading,    setLoading]    = useState(false)
  const [lopDays,    setLopDays]    = useState('0')
  const [extraDed,   setExtraDed]   = useState('0')
  const [generating, setGenerating] = useState(false)
  const [err,        setErr]        = useState('')

  const uid = targetUser.user_id || targetUser.id

  const close = useCallback(() => { if (!generating) onClose() }, [generating, onClose])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  const loadReport = async () => {
    if (loading) return
    setLoading(true); setErr('')
    try {
      const r = await getPayslipMonthlySummary(uid, month)
      const d = r.data
      setReport(d)
      setLopDays(String(d.auto_lop_days || 0))
      setExtraDed('0')
      setStep(2)
    } catch (e) {
      setErr(friendlyError(e, 'Failed to load monthly report'))
    } finally {
      setLoading(false)
    }
  }

  const handleGenerate = async () => {
    if (generating) return
    setGenerating(true); setErr('')
    try {
      const ps = await generatePayslip(uid, {
        month,
        lop_days_total:   Math.max(0, parseInt(lopDays) || 0),   // final LOP shown in the form (auto already included)
        extra_deductions: Math.max(0, parseFloat(extraDed) || 0),
      })
      onGenerated(ps.data)
      onClose()
    } catch (e) {
      setErr(friendlyError(e, 'Generation failed'))
    } finally {
      setGenerating(false)
    }
  }

  // Live-compute preview from report + current editable values
  const preview = (() => {
    if (!report?.salary_preview) return null
    const sp  = report.salary_preview
    const wd  = report.working_days
    const lop = Math.min(parseInt(lopDays) || 0, wd)
    const lopDed = wd > 0 && lop > 0 ? Math.round(sp.gross / wd * lop * 100) / 100 : 0
    const extra  = parseFloat(extraDed) || 0
    const totalD = Math.round((sp.pf_employee + sp.professional_tax + sp.other_deductions + lopDed + extra) * 100) / 100
    return { ...sp, lop, lopDed, extra, totalD, net: Math.round((sp.gross - totalD) * 100) / 100, paidDays: wd - lop }
  })()

  const LEAVE_COLORS = { casual:'#2563eb', sick:'#16a34a', earned:'#8764b8', unpaid:'#dc2626' }
  const lbl = (t) => ({ casual:'Casual', sick:'Sick', earned:'Earned', unpaid:'Unpaid' })[t] || t

  return (
    <div className="drawer-overlay" onClick={e => e.target === e.currentTarget && close()}>
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="gen-payslip-title" style={{ width: step === 2 ? 560 : 420 }}>
        {/* Header */}
        <div className="drawer-header">
          <div className="drawer-title-section">
            <div className="drawer-section-label">Payroll</div>
            <div className="drawer-title" id="gen-payslip-title">Generate Payslip</div>
            <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>{targetUser.name}</div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {step === 2 && (
              <button onClick={() => { setStep(1); setReport(null); setErr('') }} disabled={generating}
                style={{ padding:'5px 12px', borderRadius:7, border:'1px solid var(--border)', background:'transparent', cursor:'pointer', fontSize:12, color:'var(--text-secondary)', display:'flex', alignItems:'center', gap:4 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>arrow_back</span> Back
              </button>
            )}
            <button onClick={close} disabled={generating} aria-label="Close" style={{ width:34, height:34, borderRadius:8, border:'none', background:'var(--surface-alt)', color:'var(--text-primary)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* ── Step 1: pick month ── */}
          {step === 1 && (
            <div>
              <div className="form-group">
                <label className="form-label" htmlFor="gen-month">Pay Month *</label>
                <input id="gen-month" className="form-input" type="month" value={month} onChange={e => setMonth(e.target.value)} />
              </div>
            </div>
          )}

          {/* ── Step 2: report + editable fields ── */}
          {step === 2 && report && (
            <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

              {/* Attendance summary cards */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                {[
                  { label:'Working Days', value: report.working_days, icon:'calendar_month', color:'#5b58e8' },
                  { label:'Days Present', value: report.present_days, icon:'check_circle',   color:'#16a34a' },
                  { label:'On Leave',     value: report.leave_days,   icon:'event_busy',     color:'#f59e0b' },
                  { label:'Absent',       value: report.absent_days,  icon:'cancel',         color:'#dc2626' },
                ].map(c => (
                  <div key={c.label} style={{ background:'var(--surface-alt)', border:'1px solid var(--border)', borderRadius:10, padding:'10px 12px', textAlign:'center' }}>
                    <span className="material-icons" style={{ fontSize:20, color:c.color }}>{c.icon}</span>
                    <div style={{ fontSize:20, fontWeight:800, color:c.color, lineHeight:1.1 }}>{c.value}</div>
                    <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, marginTop:2 }}>{c.label}</div>
                  </div>
                ))}
              </div>

              {/* Hours worked */}
              <div style={{ background:'var(--surface-alt)', border:'1px solid var(--border)', borderRadius:10, padding:'10px 14px', display:'flex', alignItems:'center', gap:12 }}>
                <span className="material-icons" style={{ fontSize:20, color:'#2563eb' }}>schedule</span>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:11, color:'var(--text-muted)', fontWeight:600 }}>TOTAL HOURS WORKED</div>
                  <div style={{ fontSize:16, fontWeight:800, color:'#2563eb' }}>{report.total_hours_worked}h</div>
                </div>
                <div style={{ textAlign:'right' }}>
                  <div style={{ fontSize:11, color:'var(--text-muted)', fontWeight:600 }}>AVG / DAY</div>
                  <div style={{ fontSize:14, fontWeight:700 }}>{report.avg_hours_per_day}h</div>
                </div>
              </div>

              {/* Leave breakdown */}
              {report.leave_breakdown?.length > 0 && (
                <div>
                  <div style={{ fontSize:11, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', marginBottom:6 }}>Leave Breakdown</div>
                  <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    {report.leave_breakdown.map((lv, i) => (
                      <div key={i} style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 10px', background:'var(--surface-alt)', borderRadius:7, border:'1px solid var(--border)' }}>
                        <span style={{ width:8, height:8, borderRadius:'50%', background: LEAVE_COLORS[lv.type] || '#5b58e8', flexShrink:0 }} />
                        <span style={{ flex:1, fontSize:13, fontWeight:600 }}>{lbl(lv.type)} Leave</span>
                        <span style={{ fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:6, background: lv.paid ? 'var(--success-bg)' : 'var(--danger-bg)', color: lv.paid ? 'var(--success)' : 'var(--danger)' }}>
                          {lv.paid ? 'Paid' : 'Unpaid'}
                        </span>
                        <span style={{ fontSize:13, fontWeight:700, minWidth:30, textAlign:'right' }}>{lv.days}d</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Divider */}
              <div style={{ borderTop:'2px dashed var(--border)', margin:'4px 0' }} />

              {/* Editable deduction controls */}
              {report.salary_preview ? (
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                  <div className="form-group" style={{ marginBottom:0 }}>
                    <label className="form-label" htmlFor="gen-lop">
                      LOP Days
                      {report.auto_lop_days > 0 && (
                        <span style={{ marginLeft:6, fontSize:10, color:'#f59e0b', fontWeight:700 }}>auto: {report.auto_lop_days}</span>
                      )}
                    </label>
                    <input id="gen-lop" className="form-input" type="number" min="0" max={report.working_days} value={lopDays} onChange={e => setLopDays(e.target.value)} />
                    <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:2 }}>Loss-of-pay days to deduct</div>
                  </div>
                  <div className="form-group" style={{ marginBottom:0 }}>
                    <label className="form-label" htmlFor="gen-extra">Extra Deduction (₹)</label>
                    <input id="gen-extra" className="form-input" type="number" min="0" value={extraDed} onChange={e => setExtraDed(e.target.value)} />
                    <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:2 }}>One-time ad-hoc deduction</div>
                  </div>
                </div>
              ) : (
                <div style={{ padding:14, background:'var(--danger-bg)', borderRadius:8, border:'1px solid var(--border)', fontSize:13, color:'var(--danger)' }}>
                  No salary structure found for this month. Set a salary first.
                </div>
              )}

              {/* Live pay preview */}
              {preview && (
                <div style={{ background:'var(--success-bg)', border:'1px solid var(--border)', borderRadius:10, padding:14 }}>
                  <div style={{ fontSize:11, fontWeight:700, color:'var(--success)', textTransform:'uppercase', marginBottom:8 }}>Pay Preview</div>
                  <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    {[
                      { label:'Gross Earnings',   value: preview.gross,             bold:false },
                      { label:`PF (${preview.pf_employee_pct}% of Basic)`, value: -preview.pf_employee, bold:false },
                      { label:'Professional Tax',  value: -preview.professional_tax, bold:false },
                      { label:'Other Deductions',  value: -preview.other_deductions, bold:false },
                      ...(preview.lopDed > 0  ? [{ label:`LOP (${preview.lop}d)`,    value: -preview.lopDed,  bold:false }] : []),
                      ...(preview.extra > 0   ? [{ label:'Extra Deduction',          value: -preview.extra,   bold:false }] : []),
                    ].map((row, i) => (
                      <div key={i} style={{ display:'flex', justifyContent:'space-between', fontSize:12 }}>
                        <span style={{ color:'var(--text-secondary)' }}>{row.label}</span>
                        <span style={{ fontWeight:600, color: row.value < 0 ? '#dc2626' : 'var(--text-primary)' }}>
                          {row.value < 0 ? '- ' : ''}₹{Math.abs(row.value).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                    <div style={{ borderTop:'1px solid var(--border)', marginTop:6, paddingTop:6, display:'flex', justifyContent:'space-between' }}>
                      <span style={{ fontSize:14, fontWeight:800, color:'var(--success)' }}>Net Pay</span>
                      <span style={{ fontSize:16, fontWeight:900, color:'var(--success)' }}>₹{preview.net.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {err && <p role="alert" style={{ color:'var(--danger)', fontSize:13, marginTop:8 }}>{err}</p>}
        </div>

        {/* Footer */}
        <div className="drawer-footer">
          <button className="btn btn-secondary" onClick={close} disabled={generating}>Cancel</button>
          {step === 1 ? (
            <button className="btn btn-primary" onClick={loadReport} disabled={loading}>
              {loading ? <><span className="spinner" style={{ width:14, height:14, borderWidth:2 }} /> Loading…</> : <>Load Report <span className="material-icons" style={{ fontSize:14, marginLeft:4 }}>arrow_forward</span></>}
            </button>
          ) : (
            <button className="btn btn-primary" onClick={handleGenerate} disabled={generating || !report?.salary_preview}>
              {generating ? <><span className="spinner" style={{ width:14, height:14, borderWidth:2 }} /> Generating…</> : 'Generate Payslip'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── HR: Team Salary Management ───────────────────────────────────────────────
function TeamSalaries({ onReload }) {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [setSalaryFor, setSetSalaryFor] = useState(null)
  const [generateFor, setGenerateFor] = useState(null)
  const [loadErr, setLoadErr] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setLoadErr('')
    try { const r = await getTeamSalaries(); setEmployees(Array.isArray(r.data) ? r.data : []) }
    catch (e) { setEmployees([]); setLoadErr(friendlyError(e, "Couldn't load team salaries.")) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const q = search.trim().toLowerCase()
  const filtered = employees.filter(e => !q || matches(q, e.name, e.department, e.employee_id))

  return (
    <div>
      <div className="cmd-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 10px', flex: '0 0 220px' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: 'var(--text-muted)' }}>search</span>
          <input type="search" aria-label="Search employee" style={{ border: 'none', outline: 'none', fontSize: 13, width: '100%', background: 'transparent', color: 'var(--text-primary)' }} placeholder="Search employee…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="cmd-btn" onClick={load} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>{employees.length} employees</span>
      </div>

      {loading ? <div className="loading-spinner"><div className="spinner" /></div>
      : loadErr ? <LoadError title="Couldn't load team salaries" message={loadErr} onRetry={load} />
      : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Employee</th><th>Dept / Role</th><th>Basic</th><th>Gross / mo</th><th>Net / mo</th><th>Since</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                  {q ? 'No employees match your search.' : 'No employees found.'}
                </td></tr>
              )}
              {filtered.map(e => (
                <tr key={e.user_id}>
                  <td>
                    <div className="member-cell">
                      <div className="member-avatar" aria-hidden="true" style={{ background: '#3431cc', width: 30, height: 30, fontSize: 11 }}>
                        {initials(e.name)}
                      </div>
                      <div>
                        <div className="member-name">{e.name}</div>
                        <div className="member-email">{e.employee_id}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{e.department || '—'}</div>
                    <ROLE_TAG role={e.role} />
                  </td>
                  <td style={{ fontWeight: 600 }}>{e.basic ? fmt(e.basic) : <span style={{ color: 'var(--text-muted)' }}>Not set</span>}</td>
                  <td>{e.gross ? fmt(e.gross) : '—'}</td>
                  <td style={{ fontWeight: 700, color: e.net ? '#16a34a' : 'var(--text-muted)' }}>{e.net ? fmt(e.net) : '—'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {e.effective_from ? new Date(e.effective_from).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—'}
                  </td>
                  <td>
                    <div className="action-btns">
                      <button className="btn btn-secondary btn-sm" style={{ gap: 4 }} onClick={() => setSetSalaryFor(e)}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>edit</span>
                        {e.net ? 'Update' : 'Set'} Salary
                      </button>
                      {e.net && (
                        <button className="btn btn-primary btn-sm" style={{ gap: 4 }} onClick={() => setGenerateFor(e)}>
                          <span className="material-icons" style={{ fontSize: 14 }}>receipt</span>Payslip
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {setSalaryFor && (
        <SetSalaryModal
          targetUser={setSalaryFor}
          existingNet={setSalaryFor.net}
          onClose={() => setSetSalaryFor(null)}
          onSaved={() => { load(); onReload() }}
        />
      )}
      {generateFor && (
        <GenerateModal
          targetUser={generateFor}
          onClose={() => setGenerateFor(null)}
          onGenerated={() => load()}
        />
      )}
    </div>
  )
}

// ─── Salary Revision History ──────────────────────────────────────────────────
function SalaryRevisions() {
  const [rows, setRows]         = useState([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState('')
  const [expanded, setExpanded] = useState({})   // { userId: bool }
  const [loadErr, setLoadErr]   = useState('')

  const load = useCallback(async () => {
    setLoading(true); setLoadErr('')
    try { const r = await getTeamSalaryRevisions(); setRows(Array.isArray(r.data) ? r.data : []) }
    catch (e) { setRows([]); setLoadErr(friendlyError(e, "Couldn't load salary history.")) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const q = search.trim().toLowerCase()
  const filtered = rows.filter(e => !q || matches(q, e.name, e.department, e.employee_id))

  const toggle = (uid) => setExpanded(prev => ({ ...prev, [uid]: !prev[uid] }))

  const hikeColor = (pct) => {
    if (pct > 15) return { color: '#15803d', bg: '#dcfce7' }
    if (pct > 0)  return { color: '#166534', bg: '#bbf7d0' }
    if (pct < 0)  return { color: '#dc2626', bg: '#fee2e2' }
    return { color: 'var(--text-muted)', bg: 'var(--surface-alt)' }
  }

  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

  return (
    <div>
      <div className="cmd-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 10px', flex: '0 0 240px' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: 'var(--text-muted)' }}>search</span>
          <input type="search" aria-label="Search employee" style={{ border: 'none', outline: 'none', fontSize: 13, width: '100%', background: 'transparent', color: 'var(--text-primary)' }} placeholder="Search employee…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <button className="cmd-btn" onClick={load} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>{rows.length} employees</span>
      </div>

      {loading ? <div className="loading-spinner"><div className="spinner" /></div>
      : loadErr ? <LoadError title="Couldn't load salary history" message={loadErr} onRetry={load} />
      : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {/* Header row */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr 80px 40px',
            gap: 12, padding: '10px 18px',
            background: 'var(--surface-alt)', borderRadius: '10px 10px 0 0',
            border: '1px solid var(--border)', borderBottom: 'none',
            fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            <span>Employee</span>
            <span>Dept / Role</span>
            <span>Starting Net</span>
            <span>Current Net</span>
            <span>Total Hike</span>
            <span>Revisions</span>
            <span />
          </div>

          {filtered.length === 0 && (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '0 0 10px 10px' }}>
              {q ? 'No employees match your search.' : 'No salary records found'}
            </div>
          )}

          {filtered.map((e, idx) => {
            const isLast   = idx === filtered.length - 1
            const isOpen   = !!expanded[e.user_id]
            const hike     = hikeColor(e.total_hike_pct)
            const hasHist  = e.history?.length > 0

            return (
              <div key={e.user_id} style={{ border: '1px solid var(--border)', borderTop: 'none', borderRadius: isLast && !isOpen ? '0 0 10px 10px' : 0 }}>
                {/* Summary row */}
                <div
                  onClick={() => hasHist && toggle(e.user_id)}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr 80px 40px',
                    gap: 12, padding: '14px 18px', alignItems: 'center',
                    cursor: hasHist ? 'pointer' : 'default',
                    background: isOpen ? 'rgba(91,88,232,0.03)' : 'var(--surface)',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e2 => { if (!isOpen) e2.currentTarget.style.background = 'var(--surface-alt)' }}
                  onMouseLeave={e2 => { if (!isOpen) e2.currentTarget.style.background = 'var(--surface)' }}
                >
                  {/* Employee */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div aria-hidden="true" style={{
                      width: 34, height: 34, borderRadius: '50%', background: '#3431cc',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 12, fontWeight: 700, color: '#fff', flexShrink: 0,
                    }}>
                      {initials(e.name)}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{e.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{e.employee_id || e.email}</div>
                    </div>
                  </div>

                  {/* Dept/Role */}
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 2 }}>{e.department || '—'}</div>
                    <ROLE_TAG role={e.role} />
                  </div>

                  {/* Starting Net */}
                  <div style={{ fontSize: 13 }}>
                    {e.starting_net ? (
                      <>
                        <div style={{ fontWeight: 600 }}>{fmt(e.starting_net)}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtDate(e.joining_date)}</div>
                      </>
                    ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </div>

                  {/* Current Net */}
                  <div style={{ fontSize: 13 }}>
                    {e.current_net ? (
                      <>
                        <div style={{ fontWeight: 700, color: '#16a34a' }}>{fmt(e.current_net)}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtDate(e.last_revision_date)}</div>
                      </>
                    ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </div>

                  {/* Total Hike */}
                  <div>
                    {e.revision_count > 1 ? (
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        padding: '3px 10px', borderRadius: 20,
                        background: hike.bg, color: hike.color,
                        fontSize: 13, fontWeight: 700,
                      }}>
                        <span className="material-icons" style={{ fontSize: 13 }}>
                          {e.total_hike_pct > 0 ? 'trending_up' : e.total_hike_pct < 0 ? 'trending_down' : 'trending_flat'}
                        </span>
                        {e.total_hike_pct > 0 ? '+' : ''}{e.total_hike_pct}%
                      </span>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No revisions</span>
                    )}
                  </div>

                  {/* Revision count */}
                  <div style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-block', minWidth: 28, padding: '2px 8px',
                      background: e.revision_count > 0 ? 'var(--accent-light)' : 'var(--surface-alt)',
                      color: e.revision_count > 0 ? 'var(--accent)' : 'var(--text-muted)',
                      borderRadius: 20, fontSize: 12, fontWeight: 700,
                    }}>{e.revision_count}</span>
                  </div>

                  {/* Expand arrow */}
                  <div style={{ textAlign: 'center' }}>
                    {hasHist && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-expanded={isOpen}
                        aria-controls={`rev-timeline-${e.user_id}`}
                        aria-label={`${isOpen ? 'Hide' : 'Show'} salary revisions for ${e.name || 'employee'}`}
                        onClick={ev => { ev.stopPropagation(); toggle(e.user_id) }}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: 'var(--text-muted)', transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                          expand_more
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* ── Timeline expansion ── */}
                {isOpen && (
                  <div id={`rev-timeline-${e.user_id}`} style={{
                    padding: '0 18px 20px 18px',
                    background: 'rgba(91,88,232,0.02)',
                    borderTop: '1px solid var(--border)',
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '14px 0 10px' }}>
                      Salary Revision Timeline
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, position: 'relative', paddingLeft: 28 }}>
                      {/* Vertical line */}
                      <div style={{
                        position: 'absolute', left: 9, top: 8, bottom: 8,
                        width: 2, background: 'var(--border)',
                      }} />

                      {[...e.history].reverse().map((h, hi) => {
                        const isFirst = hi === e.history.length - 1   // oldest
                        const isLatest = hi === 0
                        const hc = hikeColor(h.hike_pct)
                        return (
                          <div key={hi} style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '10px 0', position: 'relative' }}>
                            {/* Dot */}
                            <div style={{
                              position: 'absolute', left: -24,
                              width: 10, height: 10, borderRadius: '50%', marginTop: 4,
                              background: isLatest ? '#3431cc' : 'var(--surface)',
                              border: `2px solid ${isLatest ? '#3431cc' : 'var(--border)'}`,
                              flexShrink: 0,
                            }} />

                            {/* Content */}
                            <div style={{
                              flex: 1, display: 'grid',
                              gridTemplateColumns: '140px 1fr 1fr 1fr auto',
                              gap: 16, alignItems: 'center',
                              background: isLatest ? 'rgba(91,88,232,0.04)' : 'transparent',
                              padding: '8px 12px', borderRadius: 8,
                              border: isLatest ? '1px solid rgba(91,88,232,0.15)' : '1px solid transparent',
                            }}>
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 700, color: isLatest ? '#3431cc' : 'var(--text-primary)' }}>
                                  {fmtDate(h.effective_from)}
                                </div>
                                {isLatest && <div style={{ fontSize: 10, color: '#3431cc', fontWeight: 600 }}>Current</div>}
                                {isFirst && !isLatest && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Initial</div>}
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Basic</div>
                                <div style={{ fontSize: 13, fontWeight: 600 }}>{fmt(h.basic)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Gross</div>
                                <div style={{ fontSize: 13, fontWeight: 600 }}>{fmt(h.gross)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Net</div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#16a34a' }}>{fmt(h.net)}</div>
                              </div>
                              <div>
                                {h.hike_pct !== 0 ? (
                                  <span style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 3,
                                    padding: '2px 9px', borderRadius: 20,
                                    background: hc.bg, color: hc.color,
                                    fontSize: 12, fontWeight: 700,
                                  }}>
                                    <span className="material-icons" style={{ fontSize: 12 }}>
                                      {h.hike_pct > 0 ? 'arrow_upward' : 'arrow_downward'}
                                    </span>
                                    {h.hike_pct > 0 ? '+' : ''}{h.hike_pct}%
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Initial</span>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}


// ─── Run Payroll Wizard ───────────────────────────────────────────────────────
function RunPayrollWizard({ onClose, onComplete }) {
  const today = new Date()
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const lastDayOfMonth = lastDayOfMonthISO(today.getFullYear(), today.getMonth() + 1)
  const confirm = useConfirm()

  const [step,      setStep]      = useState(1)
  const [month,     setMonth]     = useState(thisMonth)
  const [payDay,    setPayDay]    = useState(lastDayOfMonth)
  const [preview,   setPreview]   = useState(null)
  const [loading,   setLoading]   = useState(false)
  const [running,   setRunning]   = useState(false)
  const [err,       setErr]       = useState('')
  const [search,    setSearch]    = useState('')
  const [subTab,    setSubTab]    = useState('all')
  const [done,      setDone]      = useState(null)
  const [payDayTouched, setPayDayTouched] = useState(false)

  // Default pay day follows the selected month (last day) until HR edits it.
  const changeMonth = (m) => {
    setMonth(m)
    if (!payDayTouched && /^\d{4}-\d{2}$/.test(m)) {
      const [y, mo] = m.split('-').map(Number)
      setPayDay(lastDayOfMonthISO(y, mo))
    }
  }

  // Never allow closing while a run is in flight: the result would be lost.
  const closeWizard = useCallback(() => { if (!running) onClose() }, [running, onClose])
  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape') return
      if (document.querySelector('.confirm-overlay')) return   // confirm dialog handles its own Escape
      closeWizard()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [closeWizard])

  const loadPreview = async () => {
    if (loading) return
    setLoading(true); setErr('')
    try {
      const r = await previewPayroll(month)
      setPreview(r.data)
      setStep(2)
    } catch(e) { setErr(friendlyError(e, 'Failed to load preview')) }
    finally { setLoading(false) }
  }

  const handleRun = async () => {
    if (running) return
    if (!payDay) { setErr('Please choose a pay day'); return }
    const sum = preview?.summary || {}
    const ok = await confirm({
      title: `Run payroll for ${fmtM(month)}?`,
      message: `This generates payslips for ${sum.total_employees ?? 0} employee${sum.total_employees === 1 ? '' : 's'} `
        + `(total net ${fmt(sum.total_net ?? 0)}) with pay day ${payDay}.`
        + (sum.no_salary_count > 0 ? ` ${sum.no_salary_count} employee${sum.no_salary_count === 1 ? '' : 's'} without a salary structure will be skipped.` : ''),
      confirmLabel: 'Run payroll',
    })
    if (!ok) return
    setRunning(true); setErr('')
    try {
      const r = await runPayroll({ month, pay_day: payDay, lop_days_map: {} })
      setDone(r.data)
      setStep(3)
      onComplete?.()   // refresh payroll history behind the wizard
    } catch(e) { setErr(friendlyError(e, 'Payroll run failed')) }
    finally { setRunning(false) }
  }

  const records = preview?.records || []
  const q = search.trim().toLowerCase()
  const filtered = records.filter(r => {
    const matchSearch = !q || matches(q, r.name, r.employee_id)
    if (subTab === 'missing') return matchSearch && !r.has_salary
    return matchSearch
  })
  const summary = preview?.summary || {}

  const STEPS = ['Salaried', 'Review & Confirm', 'Done']

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closeWizard()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="run-payroll-title" aria-busy={running} style={{ maxWidth: 900, width: '95vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        {/* Wizard header */}
        <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
          <div>
            <div id="run-payroll-title" style={{ fontWeight: 800, fontSize: 18 }}>Run Payroll</div>
          </div>
          {/* Stepper */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginLeft: 'auto', marginRight: 16 }}>
            {STEPS.map((s, i) => (
              <React.Fragment key={s}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div aria-hidden="true" style={{ width: 24, height: 24, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, background: step > i + 1 ? '#16a34a' : step === i + 1 ? '#3431cc' : 'var(--border)', color: step >= i + 1 ? '#fff' : 'var(--text-muted)' }}>
                    {step > i + 1 ? <span className="material-icons" style={{ fontSize: 13 }}>check</span> : i + 1}
                  </div>
                  <span aria-current={step === i + 1 ? 'step' : undefined} style={{ fontSize: 13, fontWeight: step === i + 1 ? 700 : 400, color: step === i + 1 ? 'var(--accent)' : 'var(--text-muted)' }}>{s}</span>
                </div>
                {i < STEPS.length - 1 && <div style={{ width: 32, height: 2, background: step > i + 1 ? '#16a34a' : 'var(--border)', margin: '0 8px' }} />}
              </React.Fragment>
            ))}
          </div>
          <button className="modal-close" onClick={closeWizard} disabled={running} aria-label={running ? 'Payroll is running — please wait' : 'Close'} title={running ? 'Payroll is running — please wait' : undefined}>
            <span className="material-icons" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>

          {/* ── Step 1: Pick month ── */}
          {step === 1 && (
            <div style={{ maxWidth: 480, margin: '0 auto', paddingTop: 20 }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Select Pay Period</div>
              <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 24 }}>
                Payslips will be generated for all active employees with a salary structure.
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="payroll-month">Pay Month</label>
                <input id="payroll-month" type="month" className="form-input" value={month} onChange={e => changeMonth(e.target.value)} style={{ fontSize: 14, maxWidth: 220 }} />
              </div>
              <div style={{ marginTop: 16, padding: '14px 16px', background: 'var(--info-bg)', borderRadius: 10, border: '1px solid var(--border)', fontSize: 13, color: 'var(--text-primary)' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: 'var(--info)', marginTop: 1 }}>info</span>
                  <div>This will calculate earnings, PF, professional tax, and deductions from each employee's current salary structure. You can review before confirming.</div>
                </div>
              </div>
              {err && <div role="alert" style={{ color: 'var(--danger)', fontSize: 13, marginTop: 12 }}>{err}</div>}
            </div>
          )}

          {/* ── Step 2: Preview table ── */}
          {step === 2 && preview && (
            <div>
              {/* Summary strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10, marginBottom: 20 }}>
                {[
                  { label: 'Employees', value: summary.total_employees, icon: 'group',          color: 'var(--accent)',  bg: 'var(--accent-light)' },
                  { label: 'Total Gross', value: fmt(summary.total_gross), icon: 'payments',    color: 'var(--info)',    bg: 'var(--info-bg)' },
                  { label: 'Deductions',  value: fmt(summary.total_deductions), icon: 'remove_circle', color: 'var(--danger)', bg: 'var(--danger-bg)' },
                  { label: 'Total Net',   value: fmt(summary.total_net), icon: 'savings',        color: 'var(--success)', bg: 'var(--success-bg)' },
                  ...(summary.no_salary_count > 0 ? [{ label: 'No Salary Set', value: summary.no_salary_count, icon: 'warning', color: 'var(--warning)', bg: 'var(--warning-bg)' }] : []),
                ].map(c => (
                  <div key={c.label} style={{ background: c.bg, borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${c.color}` }}>
                    <span className="material-icons" aria-hidden="true" style={{ color: c.color, fontSize: 20 }}>{c.icon}</span>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: c.color }}>{c.value}</div>
                      <div style={{ fontSize: 11, color: c.color, opacity: 0.75, fontWeight: 600 }}>{c.label}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pay day + sub-tabs + search */}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[['all', 'All Employees'], ['missing', 'Missing Salary']].map(([k, l]) => (
                    <button key={k} onClick={() => setSubTab(k)} aria-pressed={subTab === k} style={{ padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: subTab === k ? 700 : 400, background: subTab === k ? 'var(--accent-light)' : 'transparent', color: subTab === k ? 'var(--accent)' : 'var(--text-muted)' }}>
                      {l}{k === 'missing' && summary.no_salary_count > 0 && <span className="tag tag-warning" style={{ marginLeft: 4, padding: '0 5px', fontSize: 11 }}>{summary.no_salary_count}</span>}
                    </button>
                  ))}
                </div>
                <input type="search" className="form-input" aria-label="Search employee" placeholder="Search employee…" value={search} onChange={e => setSearch(e.target.value)} style={{ marginLeft: 'auto', maxWidth: 200, height: 32, fontSize: 13 }} />
              </div>

              {/* Pay day */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, padding: '10px 14px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: 'var(--success)' }}>event</span>
                <label htmlFor="payroll-payday" style={{ fontSize: 13, fontWeight: 600 }}>Pay Day</label>
                <input id="payroll-payday" type="date" className="form-input" value={payDay} onChange={e => { setPayDay(e.target.value); setPayDayTouched(true) }} disabled={running} style={{ marginLeft: 'auto', height: 32, fontSize: 13, width: 160 }} />
              </div>

              {/* Employee table */}
              <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-alt,#f8f9fa)' }}>
                      {['Employee ID', 'Employee Name', 'Earnings', 'Taxes (PF+PT)', 'Other Deductions', 'Net Pay'].map(h => (
                        <th key={h} style={{ padding: '9px 12px', textAlign: 'left', borderBottom: '2px solid var(--border)', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr><td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No employees found</td></tr>
                    ) : filtered.map((r, i) => (
                      <tr key={r.user_id} style={{ background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface-alt,#f8f9fa)', borderBottom: '1px solid var(--border)', opacity: r.has_salary ? 1 : 0.55 }}>
                        <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-muted)' }}>{r.employee_id}</td>
                        <td style={{ padding: '9px 12px' }}>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{r.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.department}</div>
                          {!r.has_salary && <span className="tag tag-warning" style={{ fontSize: 10, padding: '1px 6px', fontWeight: 700 }}>No salary set</span>}
                        </td>
                        <td style={{ padding: '9px 12px', fontWeight: 700, color: r.has_salary ? '#3431cc' : 'var(--text-muted)' }}>
                          {r.has_salary ? fmt(r.gross) : '—'}
                          {r.has_salary && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 400 }}>gross</div>}
                        </td>
                        <td style={{ padding: '9px 12px', color: '#dc2626', fontWeight: 600 }}>{r.has_salary ? fmt((Number(r.pf) || 0) + (Number(r.professional_tax) || 0)) : '—'}</td>
                        <td style={{ padding: '9px 12px', color: '#b45309' }}>{r.has_salary && r.other_deductions > 0 ? fmt(r.other_deductions) : '—'}</td>
                        <td style={{ padding: '9px 12px', fontWeight: 800, fontSize: 14, color: r.has_salary ? '#16a34a' : 'var(--text-muted)' }}>{r.has_salary ? fmt(r.net_pay) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {err && <div role="alert" style={{ color: 'var(--danger)', fontSize: 13, marginTop: 10 }}>{err}</div>}
            </div>
          )}

          {/* ── Step 3: Done ── */}
          {step === 3 && done && (
            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
              <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', boxShadow: '0 4px 16px rgba(22,163,74,0.2)' }}>
                <span className="material-icons" style={{ fontSize: 40 }}>check_circle</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Payroll Complete!</div>
              <div style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 28 }}>
                {done.generated} payslips generated for <strong>{fmtM(done.month)}</strong>
                {done.skipped?.length > 0 && <span style={{ color: '#b45309' }}> · {done.skipped.length} skipped (no salary)</span>}
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button className="btn btn-secondary" onClick={onClose}>Close</button>
                <button className="btn btn-primary" onClick={onClose}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>receipt_long</span>View Payroll History
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        {step !== 3 && (
          <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, background: 'var(--surface-alt,#f8f9fa)' }}>
            <button className="btn btn-secondary" onClick={() => step === 1 ? closeWizard() : setStep(s => s - 1)} disabled={running}>
              {step === 1 ? 'Cancel' : <><span className="material-icons" style={{ fontSize: 15 }}>arrow_back</span>Back</>}
            </button>
            {step === 1 && (
              <button className="btn btn-primary" onClick={loadPreview} disabled={loading}>
                {loading ? <><span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />Loading…</> : <>Preview Payroll<span className="material-icons" style={{ fontSize: 15 }}>arrow_forward</span></>}
              </button>
            )}
            {step === 2 && (
              <button className="btn btn-primary" onClick={handleRun} disabled={running || !summary.total_employees} style={{ background: '#16a34a', borderColor: '#16a34a' }}>
                {running ? <><span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />Running…</> : <><span className="material-icons" style={{ fontSize: 16 }}>play_circle</span>Run Payroll for {fmtM(month)}</>}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Payroll Run History ──────────────────────────────────────────────────────
function PayrollHistory({ onRunPayroll }) {
  const [runs,    setRuns]    = useState([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setLoadErr('')
    try { const r = await getPayrollRuns(); setRuns(Array.isArray(r.data) ? r.data : []) }
    catch (e) { setRuns([]); setLoadErr(friendlyError(e, "Couldn't load payroll runs.")) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, padding: '14px 18px', background: 'var(--accent)', borderRadius: 14, color: '#fff' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 28 }}>account_balance</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Payroll</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>Calculate, review and disburse employee salaries</div>
        </div>
        <button onClick={onRunPayroll} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 20px', background: 'var(--surface)', color: 'var(--accent)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>play_circle</span>Run Payroll
        </button>
      </div>

      {/* Feature chips */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 10, marginBottom: 24 }}>
        {[
          { icon: 'calculate',         label: 'Auto Calculations',    sub: 'PF, PT, LOP deducted automatically',  color: '#3431cc' },
          { icon: 'receipt_long',      label: 'Instant Payslips',     sub: 'PDF payslips generated on the spot',   color: '#2563eb' },
          { icon: 'verified_user',     label: 'Statutory Deductions', sub: 'PF and professional tax from each salary structure', color: '#16a34a' },
          { icon: 'history',           label: 'Payroll History',      sub: 'Full audit trail of every run',        color: '#b45309' },
        ].map(f => (
          <div key={f.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 8, background: `${f.color}15`, color: f.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <span className="material-icons" style={{ fontSize: 18 }}>{f.icon}</span>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{f.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{f.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Run history */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Payroll Run History</div>
        <button className="icon-btn" onClick={load} disabled={loading} title="Refresh" aria-label="Refresh payroll run history"><span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span></button>
      </div>

      {loading ? (
        <div className="loading-spinner"><div className="spinner" /></div>
      ) : loadErr ? (
        <LoadError title="Couldn't load payroll runs" message={loadErr} onRetry={load} />
      ) : runs.length === 0 ? (
        <div className="empty-state" style={{ padding: 40 }}>
          <span className="material-icons" style={{ fontSize: 44, color: 'var(--text-muted)' }}>account_balance</span>
          <p style={{ marginBottom: 16 }}>No payroll runs yet. Click <strong>Run Payroll</strong> to process your first payroll.</p>
          <button className="btn btn-primary" onClick={onRunPayroll}>
            <span className="material-icons" style={{ fontSize: 16 }}>play_circle</span>Run Payroll
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {runs.map(r => {
            const statusCls = RUN_STATUS_CLS[String(r.status || '').toLowerCase()] || 'tag-neutral'
            return (
            <div key={r.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.04)', flexWrap: 'wrap' }}>
              {/* Month badge */}
              <div aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 10, background: 'var(--accent-light)', color: 'var(--accent)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', opacity: 0.85 }}>
                  {r.month ? new Date(r.month + '-01').toLocaleDateString('en-IN', { month: 'short' }) : '—'}
                </span>
                <span style={{ fontSize: 14, fontWeight: 800, lineHeight: 1 }}>
                  {r.month ? new Date(r.month + '-01').getFullYear().toString().slice(2) : '—'}
                </span>
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{fmtM(r.month)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Run by {r.run_by} · {r.pay_day ? `Pay day: ${r.pay_day}` : 'Pay day not set'} · {r.total_employees} employees
                </div>
              </div>

              {[
                { label: 'Gross', value: fmt(r.total_gross), color: '#3431cc' },
                { label: 'Deductions', value: fmt(r.total_deductions), color: '#dc2626' },
                { label: 'Net Pay', value: fmt(r.total_net), color: '#16a34a' },
              ].map(col => (
                <div key={col.label} style={{ textAlign: 'right', minWidth: 90 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{col.label}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: col.color }}>{col.value}</div>
                </div>
              ))}

              <span className={`tag ${statusCls}`} style={{ padding: '3px 10px', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{RUN_STATUS_ICON[statusCls]}</span>{r.status || 'unknown'}
              </span>
            </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Main Finance page ────────────────────────────────────────────────────────
export default function Finance() {
  const { user } = useAuth()
  const perms = usePermissions()
  const isHR         = perms.canManageSalary
  const canPayroll   = perms.canRunPayroll

  // Employee-side state
  const [tab,        setTab]        = useState(canPayroll ? 'payroll' : 'salary')
  const [salary,     setSalaryData] = useState(null)
  const [payslips,   setPayslips]   = useState([])
  const [loading,    setLoading]    = useState(true)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [historyKey, setHistoryKey] = useState(0)   // bump to remount/reload PayrollHistory
  const [myErr,      setMyErr]      = useState('')

  const loadMyFinance = useCallback(async () => {
    if (!user?.id) return
    setLoading(true); setMyErr('')
    try {
      const [sRes, pRes] = await Promise.all([getUserSalary(user.id), getPayslips(user.id)])
      setSalaryData(sRes.data)
      setPayslips(Array.isArray(pRes.data) ? pRes.data : [])
    } catch (e) {
      // Don't fall through to "No salary on record" when the request actually failed.
      setMyErr(friendlyError(e, "Couldn't load your salary details."))
    }
    finally { setLoading(false) }
  }, [user?.id])

  useEffect(() => { if (!isHR || tab === 'salary' || tab === 'payslips') loadMyFinance() }, [loadMyFinance, isHR, tab])

  const tabs = [
    ...(canPayroll ? [{ key: 'payroll',   icon: 'account_balance',        label: 'Payroll' }]          : []),
    ...(isHR       ? [{ key: 'team',      icon: 'groups',                 label: 'Team Salaries' }]    : []),
    ...(isHR       ? [{ key: 'revisions', icon: 'trending_up',            label: 'Salary History' }]   : []),
    { key: 'salary',   icon: 'account_balance_wallet', label: 'My Salary' },
    { key: 'payslips', icon: 'receipt_long',            label: 'My Payslips' },
  ]

  const employee = { ...user, employee_id: user?.employee_id, department: user?.department }

  return (
    <div>
      {/* Cmd bar */}
      <div className="cmd-bar">
        <span className="material-icons" style={{ color: '#3431cc', fontSize: 20 }}>payments</span>
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', marginLeft: 4 }}>Finance</span>
        <div className="cmd-separator" />
        {(tab === 'salary' || tab === 'payslips') && (
          <button className="cmd-btn" onClick={loadMyFinance} disabled={loading}>
            <span className="material-icons" aria-hidden="true">refresh</span>Refresh
          </button>
        )}
        {salary?.current && tab === 'salary' && !myErr && (
          <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--text-muted)' }}>
            Net pay: <strong style={{ color: '#16a34a' }}>{fmt(salary.current.net)}</strong> / month
          </span>
        )}
      </div>

      <div className="page-content">
        {/* Tab strip */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              aria-pressed={tab === t.key}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                fontSize: 13, fontWeight: tab === t.key ? 700 : 400,
                background: tab === t.key ? 'var(--accent-light)' : 'transparent',
                color: tab === t.key ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Payroll ── */}
        {tab === 'payroll' && canPayroll && (
          <PayrollHistory key={historyKey} onRunPayroll={() => setWizardOpen(true)} />
        )}

        {/* ── HR: Team Salaries ── */}
        {tab === 'team' && <TeamSalaries onReload={loadMyFinance} />}

        {/* ── HR: Salary History / Revisions ── */}
        {tab === 'revisions' && <SalaryRevisions />}

        {/* ── My Salary ── */}
        {tab === 'salary' && (
          loading
            ? <div className="loading-spinner"><div className="spinner" /><p>Loading salary info…</p></div>
            : myErr ? <LoadError title="Couldn't load your salary" message={myErr} onRetry={loadMyFinance} />
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <SalaryBreakdown salary={salary} />
                {salary?.history?.length > 1 && <HikeChart history={salary.history} />}
              </div>
            )
        )}

        {/* ── My Payslips ── */}
        {tab === 'payslips' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>My Payslips</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Download your monthly salary statements as PDF</div>
              </div>
            </div>
            {myErr && !loading
              ? <LoadError title="Couldn't load your payslips" message={myErr} onRetry={loadMyFinance} />
              : <PayslipList payslips={payslips} employee={employee} loading={loading} orgName={user?.org_name || undefined} />}
          </div>
        )}
      </div>

      {wizardOpen && (
        <RunPayrollWizard
          onClose={() => setWizardOpen(false)}
          onComplete={() => { setHistoryKey(k => k + 1); setTab('payroll') }}
        />
      )}
    </div>
  )
}
