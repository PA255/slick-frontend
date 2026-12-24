import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { formatTime12 } from '../../lib/dates'
import { useToast } from '../../context/ToastContext'
import { bulkResolve, listReview, resolveReview } from './api'
import { addDays, card, Empty, ErrorBar, Field, fmtDay, fmtMins, Loading, Modal, ModalError, SOURCE_LABELS, td, th } from './ui'

const KINDS = {
  unmatched_punch: { label: 'Punch outside schedule', icon: 'wrong_location', tone: '#d97706' },
  ambiguous_punch: { label: 'Punch fits two shifts',  icon: 'call_split',     tone: '#d97706' },
  missing_in:      { label: 'Missing check-in',       icon: 'login',          tone: '#dc2626' },
  missing_out:     { label: 'Missing check-out',      icon: 'logout',         tone: '#dc2626' },
  late:            { label: 'Late arrival',           icon: 'schedule',       tone: '#b45309' },
  overtime:        { label: 'Overtime approval',      icon: 'more_time',      tone: '#2563eb' },
  off_day_work:    { label: 'Worked on a day off',    icon: 'weekend',        tone: '#7c3aed' },
  long_break:      { label: 'Break too long',         icon: 'free_breakfast', tone: '#c2410c' },
  worked_on_leave: { label: 'Punched while on leave', icon: 'beach_access',   tone: '#0891b2' },
}

const ACTION_LABELS = {
  assign: 'Assign to shift', accept: 'Accept', ignore: 'Ignore punch', set_times: 'Set times',
  approve: 'Approve', reject: 'Reject', excuse: 'Excuse',
}
const ACTION_STYLE = {
  approve: 'btn-primary', accept: 'btn-primary', assign: 'btn-primary', set_times: 'btn-primary',
  reject: 'btn-ghost', ignore: 'btn-ghost', excuse: 'btn-ghost',
}
const RESOLUTION_LABELS = {
  assign: 'Assigned to a shift', accept: 'Accepted', ignore: 'Punch ignored', set_times: 'Times corrected',
  approve: 'Approved', reject: 'Rejected', excuse: 'Excused', auto: 'Cleared automatically',
}
/** Some kinds word the same decision differently. */
const KIND_ACTION_LABELS = {
  worked_on_leave: { accept: 'Count as worked', ignore: 'Ignore punches (keep leave)' },
  long_break: { accept: 'Accept break' },
}
const KIND_RESOLUTION_LABELS = {
  worked_on_leave: { accept: 'Counted as worked', ignore: 'Punches ignored, leave kept' },
  long_break: { accept: 'Break accepted' },
}
const actionLabel = (a, kind) => KIND_ACTION_LABELS[kind]?.[a] || ACTION_LABELS[a] || a
const resolutionLabel = (r, kind) => KIND_RESOLUTION_LABELS[kind]?.[r] || RESOLUTION_LABELS[r] || r

const BULK_ACTIONS = ['approve', 'reject', 'accept']

const hm = v => (v ? formatTime12(v) : '—')

function Details({ it }) {
  const d = it.detail || {}
  const bits = []
  if (it.punch) {
    const [pd, pt] = it.punch.punched_at.split('T')
    bits.push(`${it.punch.direction === 'in' ? 'In' : it.punch.direction === 'out' ? 'Out' : 'Punch'} at ${hm(pt)} on ${fmtDay(pd)}`)
    bits.push([SOURCE_LABELS[it.punch.source] || it.punch.source, it.punch.device_id].filter(Boolean).join(' · '))
  }
  if (d.late_minutes) bits.push(`${fmtMins(d.late_minutes)} late (shift ${hm(d.shift_start)}, in ${hm(d.check_in_time)})`)
  if (d.overtime_minutes) bits.push(`${fmtMins(d.overtime_minutes)} overtime`)
  if (it.kind === 'off_day_work' && d.worked_minutes) bits.push(`${fmtMins(d.worked_minutes)} worked`)
  if (it.kind === 'long_break' && d.break_minutes) bits.push(`${fmtMins(d.break_minutes)} break${d.allowed_minutes ? ` (allowed ${fmtMins(d.allowed_minutes)})` : ''}`)
  if (it.kind === 'worked_on_leave') bits.push([d.check_in_time && `In at ${hm(d.check_in_time)}`, d.worked_minutes && `${fmtMins(d.worked_minutes)} worked on an approved leave day`].filter(Boolean).join(', '))
  if (it.kind === 'missing_out' && d.check_in_time) bits.push(`Checked in ${hm(d.check_in_time)}, no check-out`)
  if (d.check_out_time && it.kind !== 'missing_out') bits.push(`out ${hm(d.check_out_time)}`)
  if (it.kind === 'ambiguous_punch' && d.candidates?.length) {
    bits.push(`Could be ${d.candidates.map(c => `${c.shift_name} (${fmtDay(c.date, { day: 'numeric', month: 'short' })})`).join(' or ')}`)
  }
  return <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'normal', lineHeight: 1.5 }}>{bits.filter(Boolean).join(' · ') || '—'}</div>
}

export default function ReviewTab({ onCountsChanged }) {
  const toast = useToast()
  const [status, setStatus] = useState('open')
  const [kind, setKind] = useState('')
  const [scope, setScope] = useState('all')
  const [data, setData] = useState({ items: [], counts: { total: 0, mine: 0, by_kind: {} } })
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState(new Set())
  const [acting, setActing] = useState(null)       // { item, action }
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkResult, setBulkResult] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await listReview({ status, kind: kind || undefined, scope })
      setData(r.data || { items: [], counts: { total: 0, mine: 0, by_kind: {} } })
      setSel(new Set())
      onCountsChanged?.(r.data?.counts)
    } catch (e) { setErr(friendlyError(e, 'Could not load the review queue')) }
    finally { setLoading(false) }
  }, [status, kind, scope, onCountsChanged])

  useEffect(() => { load() }, [load])

  const items = data.items || []
  const counts = data.counts || { total: 0, mine: 0, by_kind: {} }
  const selectable = items.filter(i => i.status === 'open')
  const selected = items.filter(i => sel.has(i.id))
  const bulkOk = a => selected.length > 0 && selected.some(i => i.actions.includes(a))

  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAll = () => setSel(s => (s.size === selectable.length ? new Set() : new Set(selectable.map(i => i.id))))

  const doBulk = async action => {
    const ids = selected.filter(i => i.actions.includes(action)).map(i => i.id)
    if (!ids.length) return
    setBulkBusy(true); setBulkResult(null)
    try {
      const r = await bulkResolve({ ids, action })
      const res = r.data || { resolved: 0, skipped: [] }
      const notApplicable = selected.length - ids.length
      setBulkResult({ ...res, notApplicable, action })
      if (res.resolved) toast.success(`${res.resolved} item${res.resolved === 1 ? '' : 's'} ${RESOLUTION_LABELS[action].toLowerCase()}`)
      load()
    } catch (e) { toast.error(friendlyError(e, 'Bulk action failed')) }
    finally { setBulkBusy(false) }
  }

  const quick = async (item, action) => {
    try {
      await resolveReview(item.id, { action })
      toast.success(`${KINDS[item.kind]?.label || item.label}: ${resolutionLabel(action, item.kind).toLowerCase()}`)
      load()
    } catch (e) { toast.error(friendlyError(e, 'Could not resolve the item')) }
  }

  const kindChips = useMemo(() => Object.entries(counts.by_kind || {}).sort((a, b) => b[1] - a[1]), [counts])

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="form-input" style={{ width: 'auto', minWidth: 140 }} aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="all">All</option>
        </select>
        <select className="form-input" style={{ width: 'auto', minWidth: 200 }} aria-label="Type" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <div role="radiogroup" aria-label="Whose items" style={{ display: 'flex', gap: 4, background: 'var(--surface-2, var(--surface))', border: '1px solid var(--border)', borderRadius: 10, padding: 3 }}>
          {[['all', 'All'], ['mine', `Assigned to me${counts.mine ? ` (${counts.mine})` : ''}`], ['hr', 'HR queue']].map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={scope === k} onClick={() => setScope(k)}
              style={{ border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                background: scope === k ? '#5b58e8' : 'transparent', color: scope === k ? '#fff' : 'var(--text-secondary)' }}>
              {l}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost" onClick={load} style={{ marginLeft: 'auto' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>Refresh
        </button>
      </div>

      {kindChips.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }} aria-label="Open items by type">
          {kindChips.map(([k, n]) => {
            const c = KINDS[k] || { label: k, icon: 'help', tone: '#64748b' }
            const on = kind === k
            return (
              <button key={k} type="button" onClick={() => setKind(on ? '' : k)} aria-pressed={on}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  border: `1px solid ${on ? c.tone : 'var(--border)'}`, background: on ? `${c.tone}14` : 'var(--surface)', color: c.tone }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{c.icon}</span>
                {c.label}<span style={{ background: `${c.tone}22`, borderRadius: 999, padding: '0 7px' }}>{n}</span>
              </button>
            )
          })}
        </div>
      )}

      {selected.length > 0 && (
        <div style={{ ...card, padding: '10px 14px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13 }}>{selected.length} selected</strong>
          <span style={{ flex: 1 }} />
          {BULK_ACTIONS.map(a => (
            <button key={a} type="button" className={`btn btn-sm ${ACTION_STYLE[a]}`} disabled={bulkBusy || !bulkOk(a)} onClick={() => doBulk(a)}>
              {ACTION_LABELS[a]} {bulkOk(a) ? `(${selected.filter(i => i.actions.includes(a)).length})` : ''}
            </button>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSel(new Set())} disabled={bulkBusy}>Clear</button>
        </div>
      )}

      {bulkResult && (bulkResult.skipped?.length > 0 || bulkResult.notApplicable > 0) && (
        <div role="status" style={{ padding: '10px 14px', background: 'var(--warning-bg, #fef3c7)', borderRadius: 10, fontSize: 12, marginBottom: 12, color: '#92400e' }}>
          {bulkResult.notApplicable > 0 && <div>{bulkResult.notApplicable} selected item(s) can't be {RESOLUTION_LABELS[bulkResult.action].toLowerCase()} and were left alone.</div>}
          {bulkResult.skipped?.map(s => <div key={s.id}>Item #{s.id}: {s.error}</div>)}
          <button type="button" onClick={() => setBulkResult(null)} style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', padding: 0, marginTop: 4 }}>Dismiss</button>
        </div>
      )}

      <ErrorBar message={err} onRetry={load} />
      {loading ? <Loading /> : items.length === 0 ? (
        <Empty icon="task_alt" title={status === 'open' ? 'Nothing to review' : 'No items'}
          sub={status === 'open' ? 'Punches that don\'t match a shift, missing punches and overtime approvals will appear here.' : undefined} />
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={{ ...th, width: 36 }}>
                {selectable.length > 0 && (
                  <input type="checkbox" aria-label="Select all open items" checked={sel.size > 0 && sel.size === selectable.length} onChange={toggleAll} />
                )}
              </th>
              <th style={th}>Employee</th><th style={th}>Day</th><th style={th}>Issue</th><th style={th}>Details</th>
              <th style={th}>Reviewer</th><th style={{ ...th, textAlign: 'right' }}>{status === 'open' ? 'Actions' : 'Outcome'}</th>
            </tr></thead>
            <tbody>
              {items.map(it => {
                const k = KINDS[it.kind] || { label: it.label, icon: 'help', tone: '#64748b' }
                return (
                  <tr key={it.id} style={{ background: sel.has(it.id) ? 'rgba(91,88,232,.06)' : undefined }}>
                    <td style={{ ...td, verticalAlign: 'top' }}>
                      {it.status === 'open' && <input type="checkbox" aria-label={`Select ${it.name}, ${it.label}`} checked={sel.has(it.id)} onChange={() => toggle(it.id)} />}
                    </td>
                    <td style={{ ...td, verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600 }}>{it.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{[it.employee_id, it.department].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td style={{ ...td, verticalAlign: 'top' }}>{fmtDay(it.shift_date)}</td>
                    <td style={{ ...td, verticalAlign: 'top' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: k.tone }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{k.icon}</span>{k.label}
                      </span>
                      {it.escalated && <span className="tag tag-danger" style={{ fontSize: 10, marginLeft: 6 }}>Escalated</span>}
                      {it.status !== 'open' && <span className="tag tag-neutral" style={{ fontSize: 10, marginLeft: 6 }}>{it.status}</span>}
                    </td>
                    <td style={{ ...td, verticalAlign: 'top', minWidth: 220, maxWidth: 380 }}>
                      <Details it={it} />
                      {it.employee_note && (
                        <blockquote style={{ margin: '6px 0 0', padding: '4px 10px', borderLeft: '3px solid #5b58e8', fontSize: 12, color: 'var(--text-primary)', whiteSpace: 'normal', fontStyle: 'italic' }}>
                          “{it.employee_note}”
                        </blockquote>
                      )}
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                        Raised {it.created_at ? new Date(it.created_at + 'Z').toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'}
                      </div>
                    </td>
                    <td style={{ ...td, verticalAlign: 'top', fontSize: 12 }}>
                      {it.assigned_to_name || <span style={{ color: 'var(--text-muted)' }}>HR queue</span>}
                    </td>
                    <td style={{ ...td, verticalAlign: 'top', textAlign: 'right', whiteSpace: 'normal', minWidth: 180 }}>
                      {it.status === 'open' ? (
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {it.actions.map(a => (
                            <button key={a} type="button" className={`btn btn-sm ${ACTION_STYLE[a]}`}
                              aria-label={`${actionLabel(a, it.kind)} — ${it.name}, ${k.label}, ${fmtDay(it.shift_date)}`}
                              onClick={() => (['assign', 'set_times', 'reject', 'excuse', 'ignore'].includes(a) ? setActing({ item: it, action: a }) : quick(it, a))}>
                              {actionLabel(a, it.kind)}
                            </button>
                          ))}
                          <button type="button" className="btn btn-ghost btn-sm" title="Add a note with your decision"
                            aria-label={`Decide with a note — ${it.name}, ${k.label}`} onClick={() => setActing({ item: it, action: it.actions[0] })}>
                            <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>edit_note</span>
                          </button>
                        </div>
                      ) : (
                        <div style={{ fontSize: 12 }}>
                          <div style={{ fontWeight: 600 }}>{resolutionLabel(it.resolution, it.kind) || '—'}</div>
                          {it.resolved_by_name && <div style={{ color: 'var(--text-muted)' }}>by {it.resolved_by_name}</div>}
                          {it.resolution_note && <div style={{ color: 'var(--text-secondary)', fontStyle: 'italic' }}>“{it.resolution_note}”</div>}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {acting && <ResolveModal item={acting.item} initialAction={acting.action} onClose={() => setActing(null)}
        onDone={() => { setActing(null); load() }} />}
    </div>
  )
}

function ResolveModal({ item, initialAction, onClose, onDone }) {
  const toast = useToast()
  const k = KINDS[item.kind] || { label: item.label }
  const [action, setAction] = useState(initialAction)
  const [note, setNote] = useState('')
  const [day, setDay] = useState('')
  const [inT, setInT] = useState(item.kind === 'missing_in' ? '' : (item.detail?.check_in_time || ''))
  const [outT, setOutT] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const dayChoices = useMemo(() => {
    if (item.kind === 'ambiguous_punch' && item.detail?.candidates?.length) {
      return item.detail.candidates.map(c => ({ date: c.date, title: c.shift_name, sub: `${formatTime12(c.start_time)} – ${formatTime12(c.end_time)}` }))
    }
    const pd = item.punch?.punched_at?.slice(0, 10) || item.shift_date
    return [-1, 0, 1].map(n => {
      const d = addDays(pd, n)
      return { date: d, title: n === -1 ? 'Day before' : n === 0 ? 'Same day' : 'Day after', sub: fmtDay(d) }
    })
  }, [item])

  const save = async () => {
    const body = { action, note: note.trim() || undefined }
    if (action === 'assign') {
      if (!day) { setErr('Choose the working day this punch belongs to'); return }
      body.date = day
    }
    if (action === 'set_times') {
      if (!inT && !outT) { setErr('Enter the check-in or check-out time'); return }
      if (item.kind === 'missing_in' && !inT) { setErr('Enter the check-in time'); return }
      if (item.kind === 'missing_out' && !outT) { setErr('Enter the check-out time'); return }
      body.in_time = inT || undefined
      body.out_time = outT || undefined
    }
    setBusy(true); setErr('')
    try {
      await resolveReview(item.id, body)
      toast.success(`${k.label}: ${resolutionLabel(action, item.kind).toLowerCase()}`)
      onDone()
    } catch (e) { setErr(friendlyError(e, 'Could not resolve the item')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={`${k.label} — ${item.name}`} icon="fact_check" onClose={onClose} busy={busy} width={500}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className={`btn ${action === 'reject' || action === 'ignore' ? 'btn-danger' : 'btn-primary'}`} onClick={save} disabled={busy}>
          {busy ? 'Saving…' : actionLabel(action, item.kind)}
        </button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          <strong>{fmtDay(item.shift_date, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
          <div style={{ marginTop: 4 }}><Details it={item} /></div>
          {item.employee_note && <div style={{ marginTop: 6, fontStyle: 'italic' }}>Employee says: “{item.employee_note}”</div>}
        </div>

        {item.actions.length > 1 && (
          <div role="radiogroup" aria-label="Decision" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {item.actions.map(a => (
              <button key={a} type="button" role="radio" aria-checked={action === a} onClick={() => { setAction(a); setErr('') }}
                style={{ padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  border: `1px solid ${action === a ? '#5b58e8' : 'var(--border)'}`, background: action === a ? 'rgba(91,88,232,.1)' : 'var(--surface)',
                  color: action === a ? '#3431cc' : 'var(--text-secondary)' }}>
                {actionLabel(a, item.kind)}
              </button>
            ))}
          </div>
        )}

        {action === 'assign' && (
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }}>Which working day does this punch belong to?</div>
            <div role="radiogroup" aria-label="Working day" style={{ display: 'grid', gridTemplateColumns: `repeat(${dayChoices.length}, 1fr)`, gap: 8 }}>
              {dayChoices.map(c => (
                <button key={c.date} type="button" role="radio" aria-checked={day === c.date} onClick={() => setDay(c.date)}
                  style={{ padding: '10px 8px', borderRadius: 10, cursor: 'pointer', textAlign: 'center',
                    border: `2px solid ${day === c.date ? '#5b58e8' : 'var(--border)'}`, background: day === c.date ? 'rgba(91,88,232,.08)' : 'var(--surface)' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{c.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{c.sub}</div>
                  {item.kind === 'ambiguous_punch' && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmtDay(c.date)}</div>}
                </button>
              ))}
            </div>
          </div>
        )}

        {action === 'set_times' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Check-in" type="time" value={inT} onChange={setInT} required={item.kind === 'missing_in'} />
            <Field label="Check-out" type="time" value={outT} onChange={setOutT} required={item.kind === 'missing_out'}
              hint="Earlier than check-in = next morning (night shift)" />
          </div>
        )}

        {action === 'ignore' && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.kind === 'worked_on_leave'
          ? "This day's punches stay in the history but won't count. The day stays as leave."
          : "The punch stays in the history but won't count toward attendance."}</div>}
        {action === 'accept' && item.kind === 'worked_on_leave' && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>The day counts as worked. Consider cancelling the leave so the balance is returned.</div>}
        {action === 'accept' && item.kind === 'long_break' && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>The break stands as punched; worked hours are unchanged.</div>}
        {action === 'reject' && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>The hours stay on record, but the overtime won't be paid.</div>}
        {action === 'excuse' && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>The day counts as present instead of late.</div>}

        <Field label="Note (optional)" value={note} onChange={setNote} placeholder="Shared with the employee" />
      </div>
    </Modal>
  )
}
