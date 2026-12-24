import React, { useCallback, useEffect, useId, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { todayISO } from '../../lib/dates'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { addPunch, deletePunch, downloadTemplate, importPunches, listPunches, reprocess } from './api'
import { addDays, asList, card, DateRange, Empty, ErrorBar, Field, FieldLabel, fmtDay, Loading, Modal, ModalError, SOURCE_LABELS, td, th } from './ui'

const MATCH = {
  matched:  { label: 'Counted',      cls: 'tag-success' },
  flagged:  { label: 'Counted · review', cls: 'tag-warning' },
  pending:  { label: 'Waiting for review', cls: 'tag-warning' },
  ignored:  { label: 'Ignored',      cls: 'tag-neutral' },
  rejected: { label: 'Rejected',     cls: 'tag-danger' },
}
const MATCH_REASONS = {
  outside_window: 'Outside every scheduled shift', ambiguous: 'Fits two shifts', off_day: 'On a day off',
  inactive_employee: 'Employee is inactive', before_join: 'Before the joining date', future: 'Time is in the future',
  reviewer: 'Decided by a reviewer',
}

function nowLocalInput() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function PunchesTab({ opts, canManage }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [start, setStart] = useState(addDays(todayISO(), -6))
  const [end, setEnd] = useState(todayISO())
  const [userId, setUserId] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [recalcBusy, setRecalcBusy] = useState(false)

  const load = useCallback(async () => {
    if (!start || !end) return
    setLoading(true); setErr('')
    try { setRows(asList(await listPunches({ start, end, user_id: userId || undefined }))) }
    catch (e) { setErr(friendlyError(e, 'Could not load punches')) }
    finally { setLoading(false) }
  }, [start, end, userId])

  useEffect(() => { load() }, [load])

  const remove = async p => {
    const ok = await confirm({ title: 'Remove this punch?', message: `${p.user_name}'s ${p.direction || ''} punch at ${p.punched_at.replace('T', ' ')} will be ignored and the day recalculated.`, confirmLabel: 'Remove', danger: true })
    if (!ok) return
    try { await deletePunch(p.id); toast.success('Punch removed'); load() }
    catch (e) { toast.error(friendlyError(e, 'Could not remove the punch')) }
  }

  const recalc = async () => {
    setRecalcBusy(true)
    try {
      const r = await reprocess({ start, end, user_ids: userId ? [Number(userId)] : [] })
      toast.success(`Recalculated ${r.data?.days_processed ?? 0} employee-days`)
      load()
    } catch (e) { toast.error(friendlyError(e, 'Could not recalculate')) }
    finally { setRecalcBusy(false) }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <DateRange start={start} end={end} max={todayISO()} onChange={(s, e) => { setStart(s); setEnd(e) }} />
        <select className="form-input" style={{ width: 'auto', minWidth: 180 }} aria-label="Filter by employee" value={userId} onChange={e => setUserId(e.target.value)}>
          <option value="">All employees</option>
          {opts.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        {canManage && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost" onClick={recalc} disabled={recalcBusy} title="Re-run the matching for this date range">
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>sync</span>{recalcBusy ? 'Recalculating…' : 'Recalculate'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)}>
              <span className="material-icons" aria-hidden="true">upload_file</span>Import CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <span className="material-icons" aria-hidden="true">add</span>Add punch
            </button>
          </div>
        )}
      </div>

      <ErrorBar message={err} onRetry={load} />
      {loading ? <Loading /> : rows.length === 0 ? (
        <Empty icon="fingerprint" title="No punches in this range"
          sub="Check-ins from the web and mobile app, biometric imports and manual entries appear here." />
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Time</th><th style={th}>Employee</th><th style={th}>Type</th><th style={th}>Source</th>
              <th style={th}>Device / location</th><th style={th}>Counted for</th><th style={th}>Match</th>{canManage && <th style={th}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Actions</span></th>}
            </tr></thead>
            <tbody>
              {rows.map(p => {
                const [d, t] = p.punched_at.split('T')
                const nextDay = p.shift_date && p.shift_date !== d
                return (
                  <tr key={p.id}>
                    <td style={td}><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{t}</strong> <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{fmtDay(d)}</span></td>
                    <td style={td}>{p.user_name}</td>
                    <td style={td}>
                      {p.direction === 'in' ? <span className="tag tag-success" style={{ fontSize: 11 }}>In</span>
                        : p.direction === 'out' ? <span className="tag tag-info" style={{ fontSize: 11 }}>Out</span>
                        : <span className="tag tag-neutral" style={{ fontSize: 11 }}>Auto</span>}
                    </td>
                    <td style={td}><span className="tag tag-neutral" style={{ fontSize: 11 }}>{SOURCE_LABELS[p.source] || p.source}</span></td>
                    <td style={{ ...td, color: 'var(--text-muted)' }}>{p.device_id || p.location || '—'}{p.note && <div style={{ fontSize: 11 }}>{p.note}</div>}</td>
                    <td style={td}>{p.shift_date ? fmtDay(p.shift_date) : '—'}{nextDay && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>overnight shift</div>}</td>
                    <td style={td}>
                      {(() => {
                        const m = MATCH[p.match_status] || MATCH.matched
                        const why = MATCH_REASONS[p.match_reason] || (p.match_reason ? p.match_reason.replace(/_/g, ' ') : '')
                        return <>
                          <span className={`tag ${m.cls}`} style={{ fontSize: 11 }} title={why || undefined}>{m.label}</span>
                          {why && p.match_status !== 'matched' && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{why}</div>}
                        </>
                      })()}
                    </td>
                    {canManage && (
                      <td style={{ ...td, textAlign: 'right' }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(p)} aria-label={`Remove punch at ${p.punched_at.replace('T', ' ')} for ${p.user_name}`}>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete</span>
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length >= 2000 && <div style={{ padding: 10, fontSize: 12, color: 'var(--text-muted)' }}>Showing the latest 2,000 punches. Narrow the range to see more.</div>}
        </div>
      )}

      {addOpen && <AddPunchModal users={opts.users} onClose={() => setAddOpen(false)} onSaved={() => { setAddOpen(false); load() }} />}
      {importOpen && <ImportModal onClose={() => setImportOpen(false)} onDone={load} />}
    </div>
  )
}

function AddPunchModal({ users, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState({ user_id: '', punched_at: nowLocalInput(), direction: '', note: '', shift_date: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setF(p => ({ ...p, [k]: v }))

  const save = async () => {
    if (!f.user_id) { setErr('Choose an employee'); return }
    if (!f.punched_at) { setErr('Enter the punch time'); return }
    setBusy(true); setErr('')
    try {
      const r = await addPunch({ ...f, user_id: Number(f.user_id), direction: f.direction || null, shift_date: f.shift_date || null })
      if (r.data?.match_status === 'pending') toast.success('Punch saved and sent to the review queue — it doesn\'t match one shift')
      else if (r.data?.match_status === 'rejected') toast.error(`Punch rejected: ${MATCH_REASONS[r.data?.match_reason] || r.data?.match_reason}`)
      else toast.success(`Punch added to ${fmtDay(r.data?.shift_date)}`)
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not add the punch')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title="Add punch" icon="more_time" onClose={onClose} busy={busy}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Add punch'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="Employee" value={f.user_id} onChange={set('user_id')} required
          options={[{ value: '', label: 'Choose…' }, ...users.map(u => ({ value: u.id, label: u.name }))]} />
        <Field label="Time" type="datetime-local" value={f.punched_at} onChange={set('punched_at')} required max={nowLocalInput()} />
        <Field label="Type" value={f.direction} onChange={set('direction')}
          options={[{ value: '', label: 'Auto (alternate in/out)' }, { value: 'in', label: 'Check in' }, { value: 'out', label: 'Check out' }]} />
        <Field label="Working day" type="date" value={f.shift_date} onChange={set('shift_date')}
          hint="Leave blank to let Slick match the punch to a shift. Set it when you already know which day's shift this is." />
        <Field label="Note" value={f.note} onChange={set('note')} placeholder="e.g. Biometric was down" />
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Slick files the punch under the right shift (night shifts included) and recalculates that day.</div>
      </div>
    </Modal>
  )
}

function ImportModal({ onClose, onDone }) {
  const toast = useToast()
  const fileId = useId()
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)

  const run = async () => {
    if (!file) { setErr('Choose a CSV file'); return }
    setBusy(true); setErr('')
    try {
      const r = await importPunches(file)
      setResult(r.data)
      toast.success(`Imported ${r.data?.imported ?? 0} punches`)
      onDone()
    } catch (e) { setErr(friendlyError(e, 'Import failed')) }
    finally { setBusy(false) }
  }

  const template = async () => {
    try { await downloadTemplate() } catch (e) { toast.error(friendlyError(e, 'Could not download the template')) }
  }

  return (
    <Modal title="Import punches" icon="upload_file" onClose={onClose} busy={busy} width={540}
      footer={result ? <button type="button" className="btn btn-primary" onClick={onClose}>Done</button> : <>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !file}>{busy ? 'Importing…' : 'Import'}</button>
      </>}>
      <ModalError message={err} />
      {!result ? (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Upload an export from your biometric device or any CSV with one of these layouts:
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li><code>employee_id, timestamp, direction, device_id</code> — one row per punch (direction optional)</li>
              <li><code>employee_id, date, in_time, out_time</code> — one row per day</li>
            </ul>
            Employees can be matched by <code>employee_id</code> or <code>email</code>. Duplicate punches are skipped.
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={template}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>download</span>Download template
          </button>
          <div>
            <FieldLabel htmlFor={fileId}>CSV file</FieldLabel>
            <input id={fileId} type="file" accept=".csv,text/csv" className="form-input" onChange={e => setFile(e.target.files?.[0] || null)} />
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
            {[['Imported', result.imported, '#16a34a'], ['Sent to review', result.sent_to_review ?? 0, result.sent_to_review ? '#d97706' : '#64748b'], ['Rejected', result.rejected ?? 0, result.rejected ? '#dc2626' : '#64748b'], ['Duplicates', result.duplicates, '#64748b'], ['Errors', result.error_count, result.error_count ? '#dc2626' : '#64748b'], ['Days updated', result.days_processed, '#5b58e8']].map(([l, v, c]) => (
              <div key={l} style={{ ...card, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: c }}>{v ?? 0}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l}</div>
              </div>
            ))}
          </div>
          {result.errors?.length > 0 && (
            <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Line</th><th style={th}>Problem</th></tr></thead>
                <tbody>{result.errors.map((e, i) => <tr key={i}><td style={td}>{e.line}</td><td style={{ ...td, whiteSpace: 'normal' }}>{e.error}</td></tr>)}</tbody>
              </table>
              {result.error_count > result.errors.length && <div style={{ padding: 8, fontSize: 12, color: 'var(--text-muted)' }}>Showing the first {result.errors.length} of {result.error_count} errors.</div>}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
