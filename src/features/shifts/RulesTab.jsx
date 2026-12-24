import React, { useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { formatTime12, toLocalISO } from '../../lib/dates'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { createShift, updateShift, deleteShift, createRotation, updateRotation, deleteRotation, listShiftVersions } from './api'
import { addDays, card, Empty, Field, FieldLabel, fmtDay, fmtMins, Loading, Modal, ModalError, ShiftChip, SWATCHES } from './ui'

const MAX_BACKDATE_DAYS = 62   // matches backend MAX_BACKDATE_DAYS

const EMPTY_SHIFT = {
  name: '', code: '', color: SWATCHES[0], branch_id: '', start_time: '09:00', end_time: '18:00',
  break_minutes: 60, grace_in_minutes: 10, grace_out_minutes: 10, half_day_minutes: 240,
  overtime_enabled: true, overtime_after_minutes: 30, punch_before_minutes: 180, punch_after_minutes: 360,
  review_missing_punch: true, review_late_after_minutes: 0, ot_requires_approval: false, ot_auto_approve_minutes: 0,
  review_off_day_work: true,
  punch_pairing: 'pairs', break_deduction: 'auto', min_punch_gap_minutes: 3, max_break_minutes: 0,
}

const PAIRING_LABELS = { pairs: 'In/out pairs', first_last: 'First in, last out' }
const BREAK_LABELS = { auto: 'Fixed break', punched: 'Punched breaks', greater: 'Larger of the two' }

/** Readable names and formats for each versioned rule, used by the history diff. */
const RULE_META = [
  ['start_time', 'Starts', v => formatTime12(v)], ['end_time', 'Ends', v => formatTime12(v)],
  ['break_minutes', 'Unpaid break', fmtMins], ['grace_in_minutes', 'Late grace', fmtMins],
  ['grace_out_minutes', 'Early-exit grace', fmtMins], ['half_day_minutes', 'Half day under', v => v ? fmtMins(v) : 'Off'],
  ['overtime_enabled', 'Count overtime', v => v ? 'Yes' : 'No'], ['overtime_after_minutes', 'Overtime after', fmtMins],
  ['punch_before_minutes', 'Punches from (before start)', fmtMins], ['punch_after_minutes', 'Punches until (after end)', fmtMins],
  ['review_missing_punch', 'Review missing punches', v => v === false ? 'No' : 'Yes'],
  ['review_late_after_minutes', 'Review late over', v => v ? fmtMins(v) : 'Never'],
  ['ot_requires_approval', 'Overtime needs approval', v => v ? 'Yes' : 'No'],
  ['ot_auto_approve_minutes', 'Auto-approve OT up to', fmtMins],
  ['review_off_day_work', 'Review off-day work', v => v === false ? 'No' : 'Yes'],
  ['punch_pairing', 'Punch pairing', v => PAIRING_LABELS[v || 'pairs'] || v],
  ['break_deduction', 'Break deduction', v => BREAK_LABELS[v || 'auto'] || v],
  ['min_punch_gap_minutes', 'Ignore repeat taps within', v => `${v ?? 3}m`],
  ['max_break_minutes', 'Longest allowed break', v => v ? fmtMins(v) : 'No limit'],
]
const fmtRule = (fmt, v) => (v === null || v === undefined || v === '') ? '—' : fmt(v)

/** One-line summary of what this shift sends to the review queue. */
function reviewSummary(s) {
  const parts = []
  if (s.review_missing_punch !== false) parts.push('missing punches')
  if (s.review_late_after_minutes > 0) parts.push(`late > ${fmtMins(s.review_late_after_minutes)}`)
  if (s.ot_requires_approval) parts.push(s.ot_auto_approve_minutes > 0 ? `OT > ${fmtMins(s.ot_auto_approve_minutes)}` : 'all OT')
  if (s.review_off_day_work !== false) parts.push('day-off work')
  return parts.length ? parts.join(' · ') : 'Nothing — all automatic'
}

const PRESETS = [
  { name: 'General', code: 'G', start_time: '09:00', end_time: '18:00', color: '#5b58e8' },
  { name: 'Morning', code: 'M', start_time: '06:00', end_time: '14:00', color: '#ca8a04', break_minutes: 30 },
  { name: 'Evening', code: 'E', start_time: '14:00', end_time: '22:00', color: '#ea580c', break_minutes: 30 },
  { name: 'Night',   code: 'N', start_time: '22:00', end_time: '06:00', color: '#475569', break_minutes: 30 },
]

function Stat({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--text-muted)' }}>{label}</div>
      <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>{value}</div>
    </div>
  )
}

export default function RulesTab({ opts, canManage, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [shiftModal, setShiftModal] = useState(null)      // null | {id?, form}
  const [rotModal, setRotModal] = useState(null)          // null | {id?, name, cycle}
  const [showArchived, setShowArchived] = useState(false)
  const [historyFor, setHistoryFor] = useState(null)      // shift whose versions are shown

  const shifts = opts.shifts.filter(s => showArchived || s.is_active)
  const archivedCount = opts.shifts.filter(s => !s.is_active).length
  const branchName = id => opts.branches.find(b => b.id === id)?.name

  const removeShift = async s => {
    const ok = await confirm({ title: `Delete ${s.name}?`, message: 'If it was ever used, it is archived instead so past attendance stays correct.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try {
      const r = await deleteShift(s.id)
      toast.success(r.data?.message || 'Shift removed')
      onChanged()
    } catch (e) { toast.error(friendlyError(e, 'Could not delete the shift')) }
  }

  const restoreShift = async s => {
    try { await updateShift(s.id, { ...s, is_active: true }); toast.success('Shift restored'); onChanged() }
    catch (e) { toast.error(friendlyError(e, 'Could not restore the shift')) }
  }

  const removeRotation = async r => {
    const ok = await confirm({ title: `Delete ${r.name}?`, message: 'This rotation pattern will be removed.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try { await deleteRotation(r.id); toast.success('Rotation pattern deleted'); onChanged() }
    catch (e) { toast.error(friendlyError(e, 'Could not delete the pattern')) }
  }

  return (
    <div>
      <section aria-labelledby="shift-rules-h" style={{ marginBottom: 30 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <h2 id="shift-rules-h" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', flex: 1 }}>Shifts</h2>
          {archivedCount > 0 && (
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Show archived ({archivedCount})
            </label>
          )}
          {canManage && (
            <button type="button" className="btn btn-primary" onClick={() => setShiftModal({ form: { ...EMPTY_SHIFT } })}>
              <span className="material-icons" aria-hidden="true">add</span>New shift
            </button>
          )}
        </div>

        {shifts.length === 0 ? (
          <Empty icon="schedule" title="No shifts yet"
            sub={canManage ? 'Start from a common shift, then adjust the rules.' : 'An admin hasn\'t set up shifts yet.'}
            action={canManage && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {PRESETS.map(p => (
                  <button key={p.name} type="button" className="btn btn-secondary btn-sm" onClick={() => setShiftModal({ form: { ...EMPTY_SHIFT, ...p } })}>
                    {p.name} {p.start_time}–{p.end_time}
                  </button>
                ))}
              </div>
            )} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
            {shifts.map(s => (
              <article key={s.id} style={{ ...card, padding: 16, opacity: s.is_active ? 1 : .6, borderTop: `3px solid ${s.color || '#5b58e8'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <ShiftChip name={s.name} code={s.code} color={s.color} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>{s.name}</h3>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatTime12(s.start_time)} – {formatTime12(s.end_time)} · {fmtMins(s.duration_minutes)}
                      {s.overnight && <span className="tag tag-info" style={{ marginLeft: 6, fontSize: 10, padding: '1px 7px' }}>Overnight</span>}
                      {!s.is_active && <span className="tag tag-neutral" style={{ marginLeft: 6, fontSize: 10, padding: '1px 7px' }}>Archived</span>}
                    </div>
                  </div>
                  {s.version && (
                    <button type="button" onClick={() => setHistoryFor(s)} title="Policy history"
                      aria-label={`${s.name} policy version ${s.version} of ${s.version_count}. Show history`}
                      style={{ border: '1px solid var(--border)', background: 'var(--bg)', borderRadius: 20, padding: '2px 9px', fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      v{s.version}
                    </button>
                  )}
                </div>
                {s.upcoming_change && (
                  <div style={{ fontSize: 12, color: '#b45309', background: '#fef3c7', borderRadius: 8, padding: '5px 9px', marginBottom: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>event</span>
                    Rules change on {fmtDay(s.upcoming_change.effective_from, { day: 'numeric', month: 'short', year: 'numeric' })} (v{s.upcoming_change.version})
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: canManage ? 12 : 0 }}>
                  <Stat label="Late after" value={`${s.grace_in_minutes}m grace`} />
                  <Stat label="Early exit" value={`${s.grace_out_minutes}m grace`} />
                  <Stat label="Break" value={fmtMins(s.break_minutes)} />
                  <Stat label="Half day under" value={s.half_day_minutes ? fmtMins(s.half_day_minutes) : 'Off'} />
                  <Stat label="Overtime" value={s.overtime_enabled ? `after ${fmtMins(s.overtime_after_minutes)}` : 'Off'} />
                  <Stat label="Branch" value={branchName(s.branch_id) || 'All'} />
                  <Stat label="Punches" value={PAIRING_LABELS[s.punch_pairing] || 'In/out pairs'} />
                  <Stat label="Breaks" value={BREAK_LABELS[s.break_deduction] || 'Fixed break'} />
                  <Stat label="Max break" value={s.max_break_minutes ? fmtMins(s.max_break_minutes) : 'No limit'} />
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: canManage ? 12 : 0 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 15, color: '#0891b2' }}>fact_check</span>
                  <span><strong style={{ color: 'var(--text-secondary)' }}>Review:</strong> {reviewSummary(s)}</span>
                </div>
                {(canManage || s.version_count > 1) && (
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    {s.version_count > 1 && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistoryFor(s)} aria-label={`Policy history of ${s.name}`} style={{ marginRight: 'auto' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>history</span>History
                      </button>
                    )}
                    {!canManage ? null : s.is_active ? (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShiftModal({ id: s.id, form: { ...EMPTY_SHIFT, ...s, branch_id: s.branch_id || '' } })} aria-label={`Edit ${s.name}`}>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>edit</span>Edit
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeShift(s)} aria-label={`Delete ${s.name}`}>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete</span>
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => restoreShift(s)}>Restore</button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="rotations-h">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <h2 id="rotations-h" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Rotation patterns</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>A repeating cycle of shifts and off days, e.g. 5 mornings, 2 off, 5 nights, 2 off.</p>
          </div>
          {canManage && (
            <button type="button" className="btn btn-secondary" disabled={!opts.shifts.some(s => s.is_active)}
              onClick={() => setRotModal({ name: '', cycle: [] })}>
              <span className="material-icons" aria-hidden="true">add</span>New pattern
            </button>
          )}
        </div>
        {opts.rotations.length === 0 ? (
          <div style={{ ...card, padding: 16, fontSize: 13, color: 'var(--text-muted)' }}>No rotation patterns yet.</div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {opts.rotations.map(r => (
              <div key={r.id} style={{ ...card, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 160 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{r.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.cycle_length}-day cycle · {r.summary}</div>
                </div>
                <CycleStrip cycle={r.cycle} shifts={opts.shifts} />
                {canManage && (
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRotModal({ id: r.id, name: r.name, cycle: [...r.cycle] })} aria-label={`Edit ${r.name}`}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>edit</span>Edit
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeRotation(r)} aria-label={`Delete ${r.name}`}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {shiftModal && <ShiftModal initial={shiftModal} branches={opts.branches} onClose={() => setShiftModal(null)} onSaved={() => { setShiftModal(null); onChanged() }} />}
      {historyFor && <VersionHistory shift={historyFor} onClose={() => setHistoryFor(null)} />}
      {rotModal && <RotationModal initial={rotModal} shifts={opts.shifts} onClose={() => setRotModal(null)} onSaved={() => { setRotModal(null); onChanged() }} />}
    </div>
  )
}

function CycleStrip({ cycle, shifts }) {
  return (
    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }} aria-hidden="true">
      {cycle.map((sid, i) => {
        const s = shifts.find(x => x.id === sid)
        return s ? <ShiftChip key={i} small name={s.name} code={s.code} color={s.color} />
          : <span key={i} style={{ minWidth: 26, padding: '2px 5px', borderRadius: 6, fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', border: '1px dashed var(--border)', textAlign: 'center' }}>Off</span>
      })}
    </div>
  )
}

function ShiftModal({ initial, branches, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState(initial.form)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const today = toLocalISO(new Date())
  const minFrom = addDays(today, -MAX_BACKDATE_DAYS)
  const [applyFrom, setApplyFrom] = useState(today)
  const [reason, setReason] = useState('')
  const set = k => v => setF(p => ({ ...p, [k]: v }))
  const overnight = f.end_time && f.start_time && f.end_time <= f.start_time

  const save = async () => {
    if (!f.name.trim()) { setErr('Name is required'); return }
    setBusy(true); setErr('')
    const num = k => (f[k] === '' || f[k] === null ? 0 : Number(f[k]))
    const body = {
      ...f, branch_id: f.branch_id ? Number(f.branch_id) : null,
      break_minutes: num('break_minutes'), grace_in_minutes: num('grace_in_minutes'), grace_out_minutes: num('grace_out_minutes'),
      half_day_minutes: num('half_day_minutes'), overtime_after_minutes: num('overtime_after_minutes'),
      punch_before_minutes: num('punch_before_minutes'), punch_after_minutes: num('punch_after_minutes'),
      review_late_after_minutes: num('review_late_after_minutes'), ot_auto_approve_minutes: num('ot_auto_approve_minutes'),
      review_missing_punch: !!f.review_missing_punch, ot_requires_approval: !!f.ot_requires_approval,
      review_off_day_work: !!f.review_off_day_work,
      min_punch_gap_minutes: f.min_punch_gap_minutes === '' || f.min_punch_gap_minutes == null ? 3 : Number(f.min_punch_gap_minutes),
      max_break_minutes: num('max_break_minutes'),
      reason: reason.trim() || undefined,
    }
    // Strip read-only fields from the list payload
    ;['id', 'overnight', 'duration_minutes', 'version', 'version_count', 'upcoming_change'].forEach(k => delete body[k])
    if (initial.id) {
      if (!applyFrom || applyFrom < minFrom) { setBusy(false); setErr(`Changes can apply from ${fmtDay(minFrom)} at the earliest`); return }
      body.effective_from = applyFrom
    }
    try {
      if (initial.id) await updateShift(initial.id, body); else await createShift(body)
      toast.success(!initial.id ? 'Shift created'
        : applyFrom > today ? `Saved — new rules start ${fmtDay(applyFrom)}`
        : applyFrom < today ? `Saved — attendance from ${fmtDay(applyFrom)} recalculated` : 'Shift updated')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not save the shift')) }
    finally { setBusy(false) }
  }

  const grid2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }
  return (
    <Modal title={initial.id ? 'Edit shift' : 'New shift'} icon="schedule" onClose={onClose} busy={busy} width={560}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save shift'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <Field label="Name" value={f.name} onChange={set('name')} required placeholder="e.g. Night" />
          <Field label="Short code" value={f.code || ''} onChange={set('code')} placeholder="N" hint="Shown in the roster" />
        </div>
        <div>
          <FieldLabel>Colour</FieldLabel>
          <div role="radiogroup" aria-label="Colour" style={{ display: 'flex', gap: 8 }}>
            {SWATCHES.map(c => (
              <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={c} onClick={() => set('color')(c)}
                style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: f.color === c ? '3px solid var(--text-primary)' : '2px solid transparent', cursor: 'pointer' }} />
            ))}
          </div>
        </div>
        <div style={grid2}>
          <Field label="Starts" type="time" value={f.start_time} onChange={set('start_time')} required />
          <Field label="Ends" type="time" value={f.end_time} onChange={set('end_time')} required hint={overnight ? 'Ends the next day (overnight shift)' : undefined} />
        </div>
        <div style={grid2}>
          <Field label="Late grace (minutes)" type="number" min={0} max={240} value={f.grace_in_minutes} onChange={set('grace_in_minutes')} hint="Late only after start + grace" />
          <Field label="Early-exit grace (minutes)" type="number" min={0} max={240} value={f.grace_out_minutes} onChange={set('grace_out_minutes')} />
        </div>
        <div style={grid2}>
          <Field label="Unpaid break (minutes)" type="number" min={0} max={600} value={f.break_minutes} onChange={set('break_minutes')} hint="Deducted when no break is punched" />
          <Field label="Half day under (minutes)" type="number" min={0} max={1440} value={f.half_day_minutes} onChange={set('half_day_minutes')} hint="0 turns half days off" />
        </div>
        <div style={{ ...grid2, alignItems: 'end' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)', paddingBottom: 10 }}>
            <input type="checkbox" checked={!!f.overtime_enabled} onChange={e => set('overtime_enabled')(e.target.checked)} />Count overtime
          </label>
          <Field label="Overtime after (minutes past end)" type="number" min={0} max={600} value={f.overtime_after_minutes} onChange={set('overtime_after_minutes')} disabled={!f.overtime_enabled} />
        </div>
        <fieldset style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px 14px', margin: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', padding: '0 6px' }}>Review rules</legend>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>What goes to the manager / HR review queue instead of being settled automatically.</div>
          <div style={{ display: 'grid', gap: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)' }}>
              <input type="checkbox" checked={!!f.review_missing_punch} onChange={e => set('review_missing_punch')(e.target.checked)} />
              Missing check-in or check-out
            </label>
            <Field label="Late arrivals over (minutes)" type="number" min={0} max={720} value={f.review_late_after_minutes}
              onChange={set('review_late_after_minutes')} hint="0 = never review lateness; it's simply counted as late" />
            <div style={{ ...grid2, alignItems: 'end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)', paddingBottom: 10 }}>
                <input type="checkbox" checked={!!f.ot_requires_approval} onChange={e => set('ot_requires_approval')(e.target.checked)} disabled={!f.overtime_enabled} />
                Overtime needs approval
              </label>
              <Field label="Auto-approve up to (minutes)" type="number" min={0} max={720} value={f.ot_auto_approve_minutes}
                onChange={set('ot_auto_approve_minutes')} disabled={!f.ot_requires_approval || !f.overtime_enabled}
                hint="Overtime above this waits for approval before it's paid" />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-primary)' }}>
              <input type="checkbox" checked={!!f.review_off_day_work} onChange={e => set('review_off_day_work')(e.target.checked)} />
              Work on a weekly off or holiday
            </label>
          </div>
        </fieldset>
        <fieldset style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px 14px', margin: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', padding: '0 6px' }}>Breaks &amp; punches</legend>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={grid2}>
              <Field label="Counting punches" value={f.punch_pairing} onChange={set('punch_pairing')}
                options={[{ value: 'pairs', label: 'In/out pairs (break punches count)' }, { value: 'first_last', label: 'First in, last out only' }]}
                hint={f.punch_pairing === 'first_last' ? 'Punches in between are ignored' : 'Gaps between out and in are breaks'} />
              <Field label="Break deduction" value={f.break_deduction} onChange={set('break_deduction')}
                disabled={f.punch_pairing === 'first_last'}
                options={[{ value: 'auto', label: 'Fixed break (above)' }, { value: 'punched', label: 'Only punched breaks' }, { value: 'greater', label: 'Larger of fixed or punched' }]}
                hint={f.punch_pairing === 'first_last' ? 'Fixed break always applies' : undefined} />
            </div>
            <div style={grid2}>
              <Field label="Ignore repeat taps within (min)" type="number" min={0} max={30} value={f.min_punch_gap_minutes} onChange={set('min_punch_gap_minutes')} hint="A second tap this soon is a duplicate" />
              <Field label="Longest allowed break (min)" type="number" min={0} max={600} value={f.max_break_minutes} onChange={set('max_break_minutes')}
                disabled={f.punch_pairing === 'first_last'} hint="Longer breaks go to review. 0 = no limit" />
            </div>
          </div>
        </fieldset>
        <details>
          <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>Punch matching and branch</summary>
          <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
            <div style={grid2}>
              <Field label="Accept punches from (min before start)" type="number" min={0} max={720} value={f.punch_before_minutes} onChange={set('punch_before_minutes')} />
              <Field label="Accept punches until (min after end)" type="number" min={0} max={720} value={f.punch_after_minutes} onChange={set('punch_after_minutes')} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Punches inside this window belong to this shift, even after midnight. Past the window, a missing check-out is flagged.</div>
            <Field label="Branch" value={f.branch_id || ''} onChange={set('branch_id')}
              options={[{ value: '', label: 'All branches' }, ...branches.map(b => ({ value: b.id, label: b.name }))]} />
          </div>
        </details>
        {initial.id && (
          <fieldset style={{ border: '1px solid #c7d2fe', background: 'rgba(91,88,232,.04)', borderRadius: 12, padding: '12px 14px 14px', margin: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', padding: '0 6px' }}>When does this change apply?</legend>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
              <Field label="Applies from" type="date" value={applyFrom} onChange={setApplyFrom} min={minFrom} required />
              <Field label="Reason" value={reason} onChange={setReason} placeholder="e.g. New factory agreement" />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
              {applyFrom > today
                ? `Days before ${fmtDay(applyFrom)} keep today's rules; the new rules start that day.`
                : applyFrom < today
                  ? `Attendance from ${fmtDay(applyFrom)} to today is recalculated with the new rules. Earlier days are untouched.`
                  : 'Applies from today. Earlier days keep the rules they were judged by.'}
              {' '}Name, code and colour changes apply everywhere.
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  )
}

function RotationModal({ initial, shifts, onClose, onSaved }) {
  const toast = useToast()
  const active = shifts.filter(s => s.is_active || initial.cycle.includes(s.id))
  const [name, setName] = useState(initial.name)
  const [cycle, setCycle] = useState(initial.cycle)
  const [qCount, setQCount] = useState(5)
  const [qShift, setQShift] = useState(active[0]?.id ?? 'off')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const quickAdd = () => {
    const n = Math.max(1, Math.min(31, Number(qCount) || 1))
    const v = qShift === 'off' ? null : Number(qShift)
    setCycle(c => [...c, ...Array(n).fill(v)].slice(0, 62))
  }

  const save = async () => {
    if (!name.trim()) { setErr('Name is required'); return }
    if (!cycle.length) { setErr('Add at least one day'); return }
    setBusy(true); setErr('')
    try {
      if (initial.id) await updateRotation(initial.id, { name, cycle }); else await createRotation({ name, cycle })
      toast.success(initial.id ? 'Pattern updated' : 'Pattern created')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not save the pattern')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={initial.id ? 'Edit rotation pattern' : 'New rotation pattern'} icon="autorenew" onClose={onClose} busy={busy} width={620}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save pattern'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="Name" value={name} onChange={setName} required placeholder="e.g. 4-on 2-off rotating" />
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', padding: 12, background: 'var(--bg)', borderRadius: 10 }}>
          <div style={{ width: 80 }}><Field label="Days" type="number" min={1} max={31} value={qCount} onChange={setQCount} /></div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <Field label="of" value={qShift} onChange={setQShift}
              options={[...active.map(s => ({ value: s.id, label: s.name })), { value: 'off', label: 'Off' }]} />
          </div>
          <button type="button" className="btn btn-secondary" onClick={quickAdd}>Add days</button>
          {cycle.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => setCycle([])}>Clear</button>}
        </div>
        <div>
          <FieldLabel>Cycle ({cycle.length} days)</FieldLabel>
          {cycle.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Add days above. The cycle repeats from its first day.</div>
          ) : (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
              {cycle.map((sid, i) => (
                <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, border: '1px solid var(--border)', borderRadius: 8, padding: '4px 6px' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 22 }}>D{i + 1}</span>
                  <select aria-label={`Day ${i + 1}`} value={sid ?? 'off'} onChange={e => { const v = e.target.value; setCycle(c => c.map((x, j) => j === i ? (v === 'off' ? null : Number(v)) : x)) }}
                    style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', fontSize: 12, color: 'var(--text-primary)' }}>
                    {active.map(s => <option key={s.id} value={s.id}>{s.code || s.name}</option>)}
                    <option value="off">Off</option>
                  </select>
                  <button type="button" aria-label={`Remove day ${i + 1}`} onClick={() => setCycle(c => c.filter((_, j) => j !== i))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)' }}>close</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </Modal>
  )
}

function VersionHistory({ shift, onClose }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    listShiftVersions(shift.id)
      .then(r => { if (live) setRows(Array.isArray(r?.data) ? r.data : []) })
      .catch(e => { if (live) setErr(friendlyError(e, 'Could not load the history')) })
    return () => { live = false }
  }, [shift.id])

  const today = toLocalISO(new Date())
  // rows are newest first; each version is compared with the one before it
  return (
    <Modal title={`${shift.name} — policy history`} icon="history" onClose={onClose} width={620}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>}>
      <ModalError message={err} />
      {!rows && !err && <Loading />}
      {rows && rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No versions recorded yet. The first change you save starts the history.</div>}
      {rows && rows.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {rows.map((v, i) => {
            const prev = rows[i + 1]
            const changes = prev ? RULE_META.filter(([k]) => String(prev.rules?.[k] ?? '') !== String(v.rules?.[k] ?? '')) : []
            const state = !v.effective_from || v.effective_from <= today
              ? (rows.find(x => !x.effective_from || x.effective_from <= today) === v ? 'current' : 'past') : 'upcoming'
            return (
              <li key={v.version} style={{ ...card, padding: 14, borderLeft: `3px solid ${state === 'current' ? '#16a34a' : state === 'upcoming' ? '#ca8a04' : 'var(--border)'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>v{v.version}</strong>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {v.effective_from ? `from ${fmtDay(v.effective_from, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'from the start'}
                  </span>
                  {state === 'current' && <span className="tag tag-success" style={{ fontSize: 10, padding: '1px 7px' }}>In force</span>}
                  {state === 'upcoming' && <span className="tag tag-warning" style={{ fontSize: 10, padding: '1px 7px' }}>Upcoming</span>}
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
                    {v.created_by_name || 'System'}{v.created_at ? ` · ${new Date(v.created_at + (v.created_at.endsWith('Z') ? '' : 'Z')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </span>
                </div>
                {v.note && <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic', marginBottom: 6 }}>“{v.note}”</div>}
                {prev ? (
                  changes.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Same rules as v{prev.version}.</div> : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <caption className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Changes from v{prev.version}</caption>
                      <tbody>
                        {changes.map(([k, label, fmt]) => (
                          <tr key={k}>
                            <th scope="row" style={{ textAlign: 'left', fontWeight: 500, color: 'var(--text-muted)', padding: '3px 8px 3px 0', width: '45%' }}>{label}</th>
                            <td style={{ padding: '3px 0', color: 'var(--text-primary)' }}>
                              <span style={{ textDecoration: 'line-through', color: 'var(--text-muted)' }}>{fmtRule(fmt, prev.rules?.[k])}</span>
                              <span aria-hidden="true" style={{ margin: '0 6px' }}>→</span><span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}> changed to </span>
                              <strong>{fmtRule(fmt, v.rules?.[k])}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    First version: {formatTime12(v.rules?.start_time)}–{formatTime12(v.rules?.end_time)}, break {fmtMins(v.rules?.break_minutes)}, late grace {fmtMins(v.rules?.grace_in_minutes)}.
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </Modal>
  )
}
