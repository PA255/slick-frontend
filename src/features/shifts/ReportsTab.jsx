import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { friendlyError } from '../../lib/axios'
import { todayISO, formatTime12 } from '../../lib/dates'
import { useToast } from '../../context/ToastContext'
import { exportPayroll, getSummary, listExceptions } from './api'
import { asList, card, DateRange, Empty, ErrorBar, EXCEPTION_LABELS, fmtDay, fmtMins, Loading, Modal, monthStart, StatusPill, td, th } from './ui'

const EXC_TONE = {
  late: 'tag-warning', early_exit: 'tag-warning', missing_out: 'tag-danger', missing_in: 'tag-danger',
  overtime: 'tag-info', absent: 'tag-danger', half_day: 'tag-warning', off_day_work: 'tag-info',
}

export default function ReportsTab({ opts, onGoTo }) {
  const toast = useToast()
  const [start, setStart] = useState(monthStart(todayISO()))
  const [end, setEnd] = useState(todayISO())
  const [branch, setBranch] = useState('')
  const [dept, setDept] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [exporting, setExporting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sort, setSort] = useState({ key: 'name', dir: 1 })

  const [kind, setKind] = useState('')
  const [exc, setExc] = useState([])
  const [excLoading, setExcLoading] = useState(true)
  const [excErr, setExcErr] = useState('')

  const params = useMemo(() => ({ start, end, branch_id: branch || undefined, department: dept || undefined }), [start, end, branch, dept])

  const load = useCallback(async () => {
    if (!start || !end) return
    setLoading(true); setErr('')
    try { const r = await getSummary(params); setRows(r.data?.rows || []) }
    catch (e) { setErr(friendlyError(e, 'Could not load the report')) }
    finally { setLoading(false) }
  }, [params, start, end])

  const loadExc = useCallback(async () => {
    if (!start || !end) return
    setExcLoading(true); setExcErr('')
    try { setExc(asList(await listExceptions({ start, end, kind: kind || undefined }))) }
    catch (e) { setExcErr(friendlyError(e, 'Could not load exceptions')) }
    finally { setExcLoading(false) }
  }, [start, end, kind])

  useEffect(() => { load() }, [load])
  useEffect(() => { loadExc() }, [loadExc])

  const unresolved = useMemo(() => rows.reduce((n, r) => n + (r.unresolved || 0), 0), [rows])

  const runExport = async () => {
    setConfirmOpen(false)
    setExporting(true)
    try { await exportPayroll(params) }
    catch (e) { toast.error(friendlyError(e, 'Export failed')) }
    finally { setExporting(false) }
  }
  const doExport = () => (unresolved > 0 ? setConfirmOpen(true) : runExport())

  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sort.dir
    return String(x ?? '').localeCompare(String(y ?? '')) * sort.dir
  }), [rows, sort])

  const totals = useMemo(() => rows.reduce((t, r) => ({
    payable: t.payable + r.payable_days, absent: t.absent + r.absent, late: t.late + r.late, ot: t.ot + r.overtime_hours,
  }), { payable: 0, absent: 0, late: 0, ot: 0 }), [rows])

  const cols = [
    ['name', 'Employee'], ['days_worked', 'Worked'], ['late', 'Late'], ['half_day', 'Half'], ['absent', 'Absent'],
    ['leave', 'Leave'], ['weekly_off', 'Off'], ['holiday', 'Hol.'], ['payable_days', 'Payable'],
    ['hours_worked', 'Hours'], ['overtime_hours', 'Approved OT'], ['pending_overtime_hours', 'OT pending'],
    ['late_minutes', 'Late min'], ['exceptions', 'Issues'], ['unresolved', 'To review'],
  ]

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <DateRange start={start} end={end} max={todayISO()} onChange={(s, e) => { setStart(s); setEnd(e) }} />
        <select className="form-input" style={{ width: 'auto', minWidth: 150 }} aria-label="Filter by branch" value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {opts.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className="form-input" style={{ width: 'auto', minWidth: 150 }} aria-label="Filter by department" value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {opts.departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <button type="button" className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={doExport} disabled={exporting || !rows.length}>
          <span className="material-icons" aria-hidden="true">download</span>{exporting ? 'Exporting…' : 'Export payroll CSV'}
        </button>
      </div>

      <ErrorBar message={err} onRetry={load} />
      {loading ? <Loading /> : rows.length === 0 ? (
        <Empty icon="summarize" title="No attendance in this range" />
      ) : (
        <>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 10 }}>
            <span><strong>{rows.length}</strong> employees</span>
            <span><strong>{totals.payable}</strong> payable days</span>
            <span><strong>{totals.absent}</strong> absences</span>
            <span><strong>{totals.late}</strong> late days</span>
            <span><strong>{Math.round(totals.ot * 10) / 10}</strong> approved overtime hours</span>
            {unresolved > 0 && (
              <button type="button" onClick={() => onGoTo?.('review')}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#b45309', fontSize: 13, fontWeight: 600 }}>
                {unresolved} review{unresolved === 1 ? '' : 's'} still open →
              </button>
            )}
          </div>
          <div style={{ ...card, overflow: 'auto', maxHeight: '55vh', marginBottom: 28 }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead><tr>
                {cols.map(([k, l]) => (
                  <th key={k} style={{ ...th, position: 'sticky', top: 0, zIndex: 1, textAlign: k === 'name' ? 'left' : 'right' }}
                    aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => setSort(s => ({ key: k, dir: s.key === k ? -s.dir : (k === 'name' ? 1 : -1) }))}
                      style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textTransform: 'inherit', letterSpacing: 'inherit' }}>
                      {l}{sort.key === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                    </button>
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {sorted.map(r => (
                  <tr key={r.user_id}>
                    <td style={td}><div style={{ fontWeight: 600 }}>{r.name}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{[r.employee_id, r.department, r.branch].filter(Boolean).join(' · ')}</div></td>
                    {cols.slice(1).map(([k]) => (
                      <td key={k} style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums',
                        color: (k === 'absent' && r.absent) || (k === 'exceptions' && r.exceptions) ? '#dc2626'
                          : ((k === 'late' && r.late) || (k === 'pending_overtime_hours' && r[k]) || (k === 'unresolved' && r[k])) ? '#b45309' : undefined,
                        background: (k === 'unresolved' && r[k]) ? 'rgba(217,119,6,.08)' : undefined,
                        fontWeight: k === 'payable_days' || (k === 'unresolved' && r[k]) ? 700 : undefined }}>
                        {k === 'late_minutes' ? (r[k] ? fmtMins(r[k]) : '—') : r[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <section aria-labelledby="exc-h">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <h2 id="exc-h" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', flex: 1 }}>Exceptions</h2>
          <select className="form-input" style={{ width: 'auto', minWidth: 180 }} aria-label="Filter exceptions" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">All exceptions</option>
            {Object.entries(EXCEPTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <Link to="/app/attendance" className="btn btn-ghost btn-sm">
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>edit_calendar</span>Fix in Attendance
          </Link>
        </div>
        <ErrorBar message={excErr} onRetry={loadExc} />
        {excLoading ? <Loading /> : exc.length === 0 ? (
          <div style={{ ...card, padding: 16, fontSize: 13, color: 'var(--text-muted)' }}>No exceptions in this range.</div>
        ) : (
          <div style={{ ...card, overflow: 'auto', maxHeight: '50vh' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead><tr>
                {['Date', 'Employee', 'Shift', 'Status', 'In', 'Out', 'Issues'].map(h => <th key={h} style={{ ...th, position: 'sticky', top: 0, zIndex: 1 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {exc.map(r => (
                  <tr key={`${r.attendance_id}`}>
                    <td style={td}>{fmtDay(r.date)}</td>
                    <td style={td}><div style={{ fontWeight: 600 }}>{r.name}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.department || ''}</div></td>
                    <td style={td}>{r.shift_name || '—'}</td>
                    <td style={td}><StatusPill status={r.status} /></td>
                    <td style={td}>{formatTime12(r.check_in_time)}</td>
                    <td style={td}>{formatTime12(r.check_out_time)}</td>
                    <td style={{ ...td, whiteSpace: 'normal' }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {r.exceptions.map(x => (
                          <span key={x} className={`tag ${EXC_TONE[x] || 'tag-neutral'}`} style={{ fontSize: 10.5, padding: '1px 8px' }}>
                            {EXCEPTION_LABELS[x] || x}
                            {x === 'late' && r.late_minutes ? ` ${fmtMins(r.late_minutes)}` : ''}
                            {x === 'early_exit' && r.early_exit_minutes ? ` ${fmtMins(r.early_exit_minutes)}` : ''}
                            {x === 'overtime' && r.overtime_minutes ? ` ${fmtMins(r.overtime_minutes)}` : ''}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {confirmOpen && (
        <Modal title="Reviews still open" icon="fact_check" onClose={() => setConfirmOpen(false)}
          footer={<>
            <button type="button" className="btn btn-ghost" onClick={() => { setConfirmOpen(false); onGoTo?.('review') }}>Open review queue</button>
            <button type="button" className="btn btn-primary" onClick={runExport}>Export anyway</button>
          </>}>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {unresolved} attendance review{unresolved === 1 ? ' is' : 's are'} still open for this period — export anyway?
            Overtime waiting for approval is listed separately and isn't counted as approved overtime.
          </p>
        </Modal>
      )}
    </div>
  )
}
