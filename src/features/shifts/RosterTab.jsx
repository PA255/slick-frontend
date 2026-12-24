import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { todayISO } from '../../lib/dates'
import { useToast } from '../../context/ToastContext'
import { getRoster, setRoster, clearRoster, listAssignments, createAssignments, updateAssignment, deleteAssignment, explainDay } from './api'
import {
  addDays, asList, ATT_STATUS, card, Empty, ErrorBar, EXCEPTION_LABELS, Field, FieldLabel, fmtDay, fmtMins, Loading, Modal, ModalError,
  monthEnd, monthStart, mondayOf, PeoplePicker, ShiftChip, SOURCE_LABELS, StatusPill, td, th, WEEKDAYS, weekdayIndex,
} from './ui'

const MAX_BACKDATE_DAYS = 62   // matches backend MAX_BACKDATE_DAYS

const VIEWS = [
  { key: 'week',  label: 'Week',    days: 7 },
  { key: '2week', label: '2 weeks', days: 14 },
  { key: 'month', label: 'Month',   days: 0 },
]

function rangeFor(view, anchor) {
  if (view === 'month') return [monthStart(anchor), monthEnd(anchor)]
  const start = mondayOf(anchor)
  return [start, addDays(start, (view === '2week' ? 14 : 7) - 1)]
}

function Cell({ plan, selected, today }) {
  if (!plan) return null
  const st = plan.attendance_status && ATT_STATUS[plan.attendance_status]
  let body
  if (plan.holiday && !plan.shift_id) body = <span style={{ fontSize: 10, fontWeight: 700, color: '#0f766e' }}>Hol</span>
  else if (plan.is_off) body = <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>Off</span>
  else if (plan.source === 'default') body = <span style={{ fontSize: 10, color: 'var(--text-muted)', opacity: .7 }} title="No shift assigned — office hours">OH</span>
  else body = <ShiftChip small name={`${plan.shift_name} (${plan.start_time}–${plan.end_time})`} code={plan.shift_code} color={plan.color} />
  return (
    <div style={{ position: 'relative', height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6,
      background: selected ? 'rgba(91,88,232,.18)' : today ? 'rgba(91,88,232,.05)' : 'transparent',
      outline: selected ? '2px solid #5b58e8' : 'none', outlineOffset: -2 }}>
      {body}
      {st && <span title={st.label} aria-hidden="true" style={{ position: 'absolute', bottom: 3, right: 4, width: 6, height: 6, borderRadius: '50%', background: st.color }} />}
      {plan.source === 'roster' && <span title="Changed for this day only" aria-hidden="true" style={{ position: 'absolute', top: 2, right: 3, width: 0, height: 0, borderTop: '6px solid #5b58e8', borderLeft: '6px solid transparent' }} />}
    </div>
  )
}

function describe(plan) {
  if (!plan) return 'No data'
  const parts = []
  if (plan.holiday) parts.push(`Holiday: ${plan.holiday}`)
  if (plan.is_off) parts.push('Off')
  else if (plan.shift_name) parts.push(`${plan.shift_name} ${plan.start_time}–${plan.end_time}`)
  if (plan.source === 'default') parts.push('no shift assigned')
  if (plan.source === 'roster') parts.push('changed for this day')
  if (plan.attendance_status) parts.push(ATT_STATUS[plan.attendance_status]?.label || plan.attendance_status)
  return parts.join(', ')
}

export default function RosterTab({ opts, canManage }) {
  const toast = useToast()
  const [view, setView] = useState('week')
  const [anchor, setAnchor] = useState(todayISO())
  const [branch, setBranch] = useState('')
  const [dept, setDept] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState(new Set())        // "uid|date"
  const anchorCell = useRef(null)
  const [applyShift, setApplyShift] = useState('')
  const [busy, setBusy] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignments, setAssignments] = useState([])
  const [changing, setChanging] = useState(null)   // assignment being changed
  const [removing, setRemoving] = useState(null)   // assignment being removed
  const [explain, setExplain] = useState(null)     // {user, date}

  const [start, end] = rangeFor(view, anchor)
  const today = todayISO()

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await getRoster({ start, end, branch_id: branch || undefined, department: dept || undefined })
      setData(r.data)
    } catch (e) { setErr(friendlyError(e, 'Could not load the roster')) }
    finally { setLoading(false) }
  }, [start, end, branch, dept])

  const loadAssignments = useCallback(async () => {
    try { setAssignments(asList(await listAssignments())) } catch { setAssignments([]) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { loadAssignments() }, [loadAssignments])
  useEffect(() => { setSel(new Set()) }, [start, end, branch, dept])

  const users = data?.users || []
  const days = data?.days || []
  const manage = canManage && data?.can_manage !== false

  const shift = n => {
    if (view === 'month') {
      const [y, m] = anchor.split('-').map(Number)
      const d = new Date(y, m - 1 + n, 1)
      setAnchor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`)
    } else setAnchor(addDays(anchor, n * (view === '2week' ? 14 : 7)))
  }

  const onCell = (ui, di, e) => {
    if (!manage) return
    const key = `${users[ui].id}|${days[di]}`
    if (e.shiftKey && anchorCell.current) {
      const [au, ad] = anchorCell.current
      const next = new Set(e.metaKey || e.ctrlKey ? sel : [])
      for (let u = Math.min(au, ui); u <= Math.max(au, ui); u++)
        for (let d = Math.min(ad, di); d <= Math.max(ad, di); d++) next.add(`${users[u].id}|${days[d]}`)
      setSel(next)
      return
    }
    anchorCell.current = [ui, di]
    const next = new Set(sel)
    next.has(key) ? next.delete(key) : next.add(key)
    setSel(next)
  }

  const selectRow = ui => { const n = new Set(sel); days.forEach(d => n.add(`${users[ui].id}|${d}`)); setSel(n) }
  const selectCol = di => { const n = new Set(sel); users.forEach(u => n.add(`${u.id}|${days[di]}`)); setSel(n) }

  // The API sets a whole user×date grid at once; group the selection so each call is one rectangle-free batch.
  const batches = useMemo(() => {
    const byDates = new Map()
    const perUser = new Map()
    sel.forEach(k => { const [u, d] = k.split('|'); if (!perUser.has(u)) perUser.set(u, []); perUser.get(u).push(d) })
    perUser.forEach((ds, u) => {
      const key = ds.sort().join(',')
      if (!byDates.has(key)) byDates.set(key, { user_ids: [], dates: ds })
      byDates.get(key).user_ids.push(Number(u))
    })
    return [...byDates.values()]
  }, [sel])

  const apply = async (mode) => {
    if (!sel.size || busy) return
    if (mode === 'shift' && !applyShift) { toast.error('Pick a shift first'); return }
    setBusy(true)
    try {
      for (const b of batches) {
        if (mode === 'clear') await clearRoster(b)
        else await setRoster({ ...b, shift_id: mode === 'shift' ? Number(applyShift) : null, is_off: mode === 'off' })
      }
      toast.success(mode === 'clear' ? 'Back to the assigned schedule' : 'Roster updated')
      setSel(new Set()); load()
    } catch (e) { toast.error(friendlyError(e, 'Could not update the roster')) }
    finally { setBusy(false) }
  }

  const afterAssignmentChange = () => { setChanging(null); setRemoving(null); loadAssignments(); load() }

  const singleSel = sel.size === 1 ? [...sel][0].split('|') : null
  const openExplainSel = () => {
    if (!singleSel) return
    const u = users.find(x => String(x.id) === singleSel[0])
    if (u) setExplain({ user: u, date: singleSel[1] })
  }

  const activeShifts = opts.shifts.filter(s => s.is_active)
  const label = view === 'month'
    ? fmtDay(start, { month: 'long', year: 'numeric' })
    : `${fmtDay(start, { day: 'numeric', month: 'short' })} – ${fmtDay(end, { day: 'numeric', month: 'short', year: 'numeric' })}`

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="Previous period"><span className="material-icons" aria-hidden="true">chevron_left</span></button>
          <span style={{ fontWeight: 700, fontSize: 14, minWidth: 170, textAlign: 'center', color: 'var(--text-primary)' }} aria-live="polite">{label}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label="Next period"><span className="material-icons" aria-hidden="true">chevron_right</span></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnchor(todayISO())}>Today</button>
        </div>
        <div role="group" aria-label="Period length" style={{ display: 'flex', gap: 4 }}>
          {VIEWS.map(v => (
            <button key={v.key} type="button" className={`btn btn-sm ${view === v.key ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={view === v.key} onClick={() => setView(v.key)}>{v.label}</button>
          ))}
        </div>
        <select className="form-input" style={{ width: 'auto', minWidth: 150 }} aria-label="Filter by branch" value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {opts.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className="form-input" style={{ width: 'auto', minWidth: 150 }} aria-label="Filter by department" value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {opts.departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        {manage && (
          <button type="button" className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setAssignOpen(true)} disabled={!activeShifts.length}
            title={activeShifts.length ? undefined : 'Create a shift in Shift rules first'}>
            <span className="material-icons" aria-hidden="true">assignment_ind</span>Assign shifts
          </button>
        )}
      </div>

      {manage && sel.size > 0 && (
        <div style={{ ...card, padding: '10px 14px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', position: 'sticky', top: 8, zIndex: 5 }}>
          <strong style={{ fontSize: 13 }}>{sel.size} day{sel.size > 1 ? 's' : ''} selected</strong>
          <select className="form-input" style={{ width: 'auto' }} aria-label="Shift to set" value={applyShift} onChange={e => setApplyShift(e.target.value)}>
            <option value="">Choose shift…</option>
            {activeShifts.map(s => <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>)}
          </select>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => apply('shift')}>Set shift</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => apply('off')}>Mark off</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => apply('clear')}>Undo day changes</button>
          {singleSel && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={openExplainSel}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>help_outline</span>Explain this day
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setSel(new Set())}>Deselect</button>
        </div>
      )}

      <ErrorBar message={err} onRetry={load} />
      {loading && !data ? <Loading /> : data && (users.length === 0 ? (
        <Empty icon="groups" title="No employees" sub="Nobody matches these filters." />
      ) : (
        <div style={{ ...card, overflow: 'auto', maxHeight: '65vh' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...th, position: 'sticky', left: 0, top: 0, zIndex: 3, minWidth: 190 }}>Employee</th>
                {days.map((d, di) => (
                  <th key={d} style={{ ...th, position: 'sticky', top: 0, zIndex: 2, textAlign: 'center', padding: '8px 4px', minWidth: 46, color: d === today ? '#5b58e8' : th.color, background: weekdayIndex(d) >= 5 ? 'var(--surface-2, var(--surface))' : 'var(--surface)' }}>
                    {manage ? (
                      <button type="button" onClick={() => selectCol(di)} aria-label={`Select everyone on ${fmtDay(d)}`} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit' }}>
                        {WEEKDAYS[weekdayIndex(d)].slice(0, 2)}<div style={{ fontSize: 13 }}>{Number(d.slice(8))}</div>
                      </button>
                    ) : (<>{WEEKDAYS[weekdayIndex(d)].slice(0, 2)}<div style={{ fontSize: 13 }}>{Number(d.slice(8))}</div></>)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u, ui) => (
                <tr key={u.id}>
                  <td style={{ ...td, position: 'sticky', left: 0, background: 'var(--surface)', zIndex: 1, padding: '6px 12px' }}>
                    {manage ? (
                      <button type="button" onClick={() => selectRow(ui)} aria-label={`Select all days for ${u.name}`} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit' }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{u.name}</div>
                      </button>
                    ) : <div style={{ fontWeight: 600, fontSize: 13 }}>{u.name}</div>}
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{[u.department, u.branch_name].filter(Boolean).join(' · ') || '—'}</div>
                  </td>
                  {days.map((d, di) => {
                    const plan = data.cells[String(u.id)]?.[d]
                    const selected = sel.has(`${u.id}|${d}`)
                    return (
                      <td key={d} style={{ ...td, padding: 3 }}>
                        {manage ? (
                          <button type="button" onClick={e => onCell(ui, di, e)} aria-pressed={selected}
                            aria-label={`${u.name}, ${fmtDay(d)}: ${describe(plan)}`}
                            style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                            <Cell plan={plan} selected={selected} today={d === today} />
                          </button>
                        ) : (
                          <button type="button" onClick={() => setExplain({ user: u, date: d })}
                            aria-label={`${u.name}, ${fmtDay(d)}: ${describe(plan)}. Explain this day`} title={describe(plan)}
                            style={{ display: 'block', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                            <Cell plan={plan} today={d === today} />
                          </button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11, color: 'var(--text-muted)', margin: '10px 2px 24px' }}>
        {manage ? <span>Click days to select them. Shift-click selects a range. Click a name or date to select a whole row or column. Select one day to see why it came out that way.</span>
          : <span>Click a day to see why it came out that way.</span>}
        <span>OH = no shift assigned (office hours)</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span aria-hidden="true" style={{ width: 0, height: 0, borderTop: '6px solid #5b58e8', borderLeft: '6px solid transparent' }} />changed for that day only</span>
        {Object.entries(ATT_STATUS).map(([k, v]) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: v.color }} />{v.label}</span>
        ))}
      </div>

      <AssignmentsList assignments={assignments} manage={manage} onChange={setChanging} onRemove={setRemoving} />

      {changing && <ChangeAssignmentModal a={changing} opts={opts} onClose={() => setChanging(null)} onSaved={afterAssignmentChange} />}
      {removing && <RemoveAssignmentModal a={removing} onClose={() => setRemoving(null)} onSaved={afterAssignmentChange} />}
      {explain && <ExplainPanel user={explain.user} date={explain.date} onClose={() => setExplain(null)} />}

      {assignOpen && (
        <AssignModal opts={opts} onClose={() => setAssignOpen(false)}
          onSaved={() => { setAssignOpen(false); loadAssignments(); load() }} />
      )}
    </div>
  )
}

function AssignmentsList({ assignments, manage, onChange, onRemove }) {
  const typeLabel = { user: 'Employee', team: 'Team', department: 'Department', branch: 'Branch' }
  return (
    <div style={{ ...card, overflowX: 'auto' }}>
      <div style={{ padding: '14px 16px 6px', fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>Shift assignments</div>
      <div style={{ padding: '0 16px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
        The most specific rule wins: a day change, then the employee's own assignment, then team, department and branch.
      </div>
      {assignments.length === 0 ? (
        <div style={{ padding: '0 16px 16px', fontSize: 13, color: 'var(--text-muted)' }}>No assignments yet. Everyone follows office hours.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Applies to</th><th style={th}>Schedule</th><th style={th}>Weekly offs</th><th style={th}>From</th><th style={th}>Until</th>{manage && <th style={th}><span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Actions</span></th>}
          </tr></thead>
          <tbody>
            {assignments.map(a => (
              <tr key={a.id}>
                <td style={td}><div style={{ fontWeight: 600 }}>{a.target_name}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{typeLabel[a.target_type]}</div></td>
                <td style={td}>{a.shift_name ? a.shift_name : <>Rotation: {a.rotation_name}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>cycle starts {fmtDay(a.rotation_start)}</div></>}</td>
                <td style={td}>{a.rotation_id ? 'In pattern' : (a.weekly_offs.length ? a.weekly_offs.map(i => WEEKDAYS[i]).join(', ') : 'None')}</td>
                <td style={td}>{fmtDay(a.effective_from)}</td>
                <td style={td}>{a.effective_to ? fmtDay(a.effective_to) : 'Ongoing'}</td>
                {manage && (
                  <td style={{ ...td, textAlign: 'right' }}>
                    {(!a.effective_to || a.effective_to >= todayISO()) && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(a)} aria-label={`Change assignment for ${a.target_name}`}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>edit_calendar</span>Change
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRemove(a)} aria-label={`Remove assignment for ${a.target_name}`}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete</span>
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function AssignModal({ opts, onClose, onSaved }) {
  const toast = useToast()
  const [targetType, setTargetType] = useState('user')
  const [userIds, setUserIds] = useState([])
  const [target, setTarget] = useState('')
  const [mode, setMode] = useState('fixed')
  const [shiftId, setShiftId] = useState('')
  const [rotationId, setRotationId] = useState('')
  const [offs, setOffs] = useState([6])
  const [from, setFrom] = useState(todayISO())
  const [to, setTo] = useState('')
  const [rotStart, setRotStart] = useState(todayISO())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const activeShifts = opts.shifts.filter(s => s.is_active)
  const targetOptions = targetType === 'team' ? opts.teams.map(t => ({ value: t.id, label: t.name }))
    : targetType === 'department' ? opts.departments.map(d => ({ value: d, label: d }))
    : targetType === 'branch' ? opts.branches.map(b => ({ value: b.id, label: b.name })) : []

  const save = async () => {
    const targets = targetType === 'user' ? userIds : (target ? [target] : [])
    if (!targets.length) { setErr('Choose who this is for'); return }
    if (mode === 'fixed' && !shiftId) { setErr('Choose a shift'); return }
    if (mode === 'rotation' && !rotationId) { setErr('Choose a rotation pattern'); return }
    setBusy(true); setErr('')
    try {
      await createAssignments({
        target_type: targetType, targets,
        shift_id: mode === 'fixed' ? Number(shiftId) : null,
        rotation_id: mode === 'rotation' ? Number(rotationId) : null,
        weekly_offs: mode === 'fixed' ? offs : [],
        rotation_start: mode === 'rotation' ? rotStart : null,
        effective_from: from, effective_to: to || null,
      })
      toast.success('Shift assigned')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not assign the shift')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title="Assign shifts" icon="assignment_ind" onClose={onClose} busy={busy} width={560}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Assign'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <FieldLabel>Assign to</FieldLabel>
          <div role="radiogroup" aria-label="Assign to" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['user', 'Employees'], ['team', 'Team'], ['department', 'Department'], ['branch', 'Branch']].map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={targetType === k} className={`btn btn-sm ${targetType === k ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => { setTargetType(k); setTarget('') }}>{l}</button>
            ))}
          </div>
        </div>
        {targetType === 'user' ? (
          <PeoplePicker users={opts.users} selected={userIds} onChange={setUserIds} height={180} />
        ) : (
          <Field label={targetType === 'team' ? 'Team' : targetType === 'department' ? 'Department' : 'Branch'} value={target} onChange={setTarget}
            options={[{ value: '', label: targetOptions.length ? 'Choose…' : 'None set up yet' }, ...targetOptions]} />
        )}

        <div>
          <FieldLabel>Schedule</FieldLabel>
          <div role="radiogroup" aria-label="Schedule type" style={{ display: 'flex', gap: 6 }}>
            <button type="button" role="radio" aria-checked={mode === 'fixed'} className={`btn btn-sm ${mode === 'fixed' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('fixed')}>Fixed shift</button>
            <button type="button" role="radio" aria-checked={mode === 'rotation'} className={`btn btn-sm ${mode === 'rotation' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('rotation')} disabled={!opts.rotations.length}
              title={opts.rotations.length ? undefined : 'Create a rotation pattern in Shift rules first'}>Rotation</button>
          </div>
        </div>

        {mode === 'fixed' ? (
          <>
            <Field label="Shift" value={shiftId} onChange={setShiftId} required
              options={[{ value: '', label: 'Choose…' }, ...activeShifts.map(s => ({ value: s.id, label: `${s.name} (${s.start_time}–${s.end_time})` }))]} />
            <div>
              <FieldLabel>Weekly offs</FieldLabel>
              <div role="group" aria-label="Weekly offs" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {WEEKDAYS.map((w, i) => (
                  <label key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, cursor: 'pointer', background: offs.includes(i) ? 'rgba(91,88,232,.1)' : 'transparent' }}>
                    <input type="checkbox" checked={offs.includes(i)} onChange={() => setOffs(offs.includes(i) ? offs.filter(x => x !== i) : [...offs, i])} />{w}
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Rotation pattern" value={rotationId} onChange={setRotationId} required
              options={[{ value: '', label: 'Choose…' }, ...opts.rotations.map(r => ({ value: r.id, label: `${r.name} (${r.cycle_length} days)` }))]} />
            <Field label="Day 1 of the cycle" type="date" value={rotStart} onChange={setRotStart} hint="The date the pattern's first day falls on" />
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Starts" type="date" value={from} onChange={setFrom} required />
          <Field label="Ends" type="date" value={to} onChange={setTo} min={from} hint="Leave empty to keep it ongoing" />
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Attendance from the last 14 days is recalculated with the new schedule.</div>
      </div>
    </Modal>
  )
}

function ChangeAssignmentModal({ a, opts, onClose, onSaved }) {
  const toast = useToast()
  const today = todayISO()
  const minFrom = addDays(today, -MAX_BACKDATE_DAYS)
  const [mode, setMode] = useState(a.rotation_id ? 'rotation' : 'fixed')
  const [shiftId, setShiftId] = useState(a.shift_id ? String(a.shift_id) : '')
  const [rotationId, setRotationId] = useState(a.rotation_id ? String(a.rotation_id) : '')
  const [offs, setOffs] = useState(a.weekly_offs || [])
  const [changeFrom, setChangeFrom] = useState(a.effective_from > today ? a.effective_from : today)
  const [rotStart, setRotStart] = useState(a.effective_from > today ? a.effective_from : today)
  const [to, setTo] = useState(a.effective_to || '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const activeShifts = opts.shifts.filter(s => s.is_active)
  const sameRotation = mode === 'rotation' && Number(rotationId) === a.rotation_id
  const splits = changeFrom > a.effective_from

  const save = async () => {
    if (mode === 'fixed' && !shiftId) { setErr('Choose a shift'); return }
    if (mode === 'rotation' && !rotationId) { setErr('Choose a rotation pattern'); return }
    if (!changeFrom || changeFrom < minFrom) { setErr(`The change can apply from ${fmtDay(minFrom)} at the earliest`); return }
    if (to && to < changeFrom) { setErr('End date is before the change date'); return }
    setBusy(true); setErr('')
    try {
      const r = await updateAssignment(a.id, {
        change_from: changeFrom,
        shift_id: mode === 'fixed' ? Number(shiftId) : null,
        rotation_id: mode === 'rotation' ? Number(rotationId) : null,
        weekly_offs: mode === 'fixed' ? offs : [],
        rotation_start: mode === 'rotation' ? (sameRotation ? a.rotation_start : rotStart) : null,
        effective_to: to || null,
        reason: reason.trim() || undefined,
      })
      toast.success(r.data?.split ? `Changed from ${fmtDay(changeFrom)} — earlier days keep the old schedule` : 'Assignment changed')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not change the assignment')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={`Change schedule — ${a.target_name}`} icon="edit_calendar" onClose={onClose} busy={busy} width={540}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save change'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--bg)', borderRadius: 8, padding: '8px 10px' }}>
          Now: <strong style={{ color: 'var(--text-secondary)' }}>{a.shift_name || `Rotation: ${a.rotation_name}`}</strong> from {fmtDay(a.effective_from)}{a.effective_to ? ` until ${fmtDay(a.effective_to)}` : ', ongoing'}
        </div>
        <div>
          <FieldLabel>Schedule</FieldLabel>
          <div role="radiogroup" aria-label="Schedule type" style={{ display: 'flex', gap: 6 }}>
            <button type="button" role="radio" aria-checked={mode === 'fixed'} className={`btn btn-sm ${mode === 'fixed' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('fixed')}>Fixed shift</button>
            <button type="button" role="radio" aria-checked={mode === 'rotation'} className={`btn btn-sm ${mode === 'rotation' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('rotation')} disabled={!opts.rotations.length}>Rotation</button>
          </div>
        </div>
        {mode === 'fixed' ? (
          <>
            <Field label="Shift" value={shiftId} onChange={setShiftId} required
              options={[{ value: '', label: 'Choose…' }, ...activeShifts.map(s => ({ value: s.id, label: `${s.name} (${s.start_time}–${s.end_time})` }))]} />
            <div>
              <FieldLabel>Weekly offs</FieldLabel>
              <div role="group" aria-label="Weekly offs" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {WEEKDAYS.map((w, i) => (
                  <label key={w} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, cursor: 'pointer', background: offs.includes(i) ? 'rgba(91,88,232,.1)' : 'transparent' }}>
                    <input type="checkbox" checked={offs.includes(i)} onChange={() => setOffs(offs.includes(i) ? offs.filter(x => x !== i) : [...offs, i])} />{w}
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Rotation pattern" value={rotationId} onChange={setRotationId} required
              options={[{ value: '', label: 'Choose…' }, ...opts.rotations.map(r => ({ value: r.id, label: `${r.name} (${r.cycle_length} days)` }))]} />
            {sameRotation
              ? <Field label="Day 1 of the cycle" value={fmtDay(a.rotation_start)} onChange={() => {}} disabled hint="Same pattern — the cycle carries on" />
              : <Field label="Day 1 of the cycle" type="date" value={rotStart} onChange={setRotStart} />}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Change applies from" type="date" value={changeFrom} onChange={setChangeFrom} min={minFrom} required />
          <Field label="Ends" type="date" value={to} onChange={setTo} min={changeFrom} hint="Leave empty to keep it ongoing" />
        </div>
        <Field label="Reason" value={reason} onChange={setReason} placeholder="e.g. Moved to night crew" />
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {splits
            ? `The current schedule stays for days up to ${fmtDay(addDays(changeFrom, -1))}; the new one starts ${fmtDay(changeFrom)}.`
            : 'The assignment is updated in place (it had not started before this date).'}
          {changeFrom < today && ' Attendance from that date is recalculated.'}
        </div>
      </div>
    </Modal>
  )
}

function RemoveAssignmentModal({ a, onClose, onSaved }) {
  const toast = useToast()
  const today = todayISO()
  const minFrom = addDays(today, -MAX_BACKDATE_DAYS)
  const started = a.effective_from < today
  const [mode, setMode] = useState(started ? 'end' : 'delete')
  const [endFrom, setEndFrom] = useState(today)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (mode === 'end' && (!endFrom || endFrom < minFrom)) { setErr(`Pick a date from ${fmtDay(minFrom)} onwards`); return }
    setBusy(true); setErr('')
    try {
      const r = await deleteAssignment(a.id, mode, mode === 'end' ? endFrom : undefined)
      toast.success(r.data?.ended ? `Ended — last day ${fmtDay(addDays(endFrom, -1))}` : 'Assignment deleted')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not remove the assignment')) }
    finally { setBusy(false) }
  }

  const option = (key, title, sub) => (
    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', border: `1px solid ${mode === key ? '#5b58e8' : 'var(--border)'}`, borderRadius: 10, cursor: 'pointer' }}>
      <input type="radio" name="remove-mode" checked={mode === key} onChange={() => setMode(key)} style={{ marginTop: 3 }} />
      <span><span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</span></span>
    </label>
  )

  return (
    <Modal title={`Remove ${a.shift_name || a.rotation_name} for ${a.target_name}?`} icon="event_busy" onClose={onClose} busy={busy} width={500}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={save} disabled={busy} style={{ background: 'var(--danger)', color: '#fff' }}>{busy ? 'Saving…' : mode === 'end' ? 'End assignment' : 'Delete entirely'}</button>
      </>}>
      <ModalError message={err} />
      <div role="radiogroup" aria-label="How to remove" style={{ display: 'grid', gap: 10 }}>
        {option('end', 'End it from a date', 'Days before that keep this schedule, so past attendance stays as it was. Use this when the schedule really changed.')}
        {mode === 'end' && (
          <div style={{ paddingLeft: 30, maxWidth: 260 }}>
            <Field label="No longer applies from" type="date" value={endFrom} onChange={setEndFrom} min={minFrom} />
          </div>
        )}
        {option('delete', 'Delete entirely', 'As if it never existed. Every day it covered is recalculated. Use this for a mistake.')}
      </div>
    </Modal>
  )
}

const SCHEDULE_SOURCE = { roster: 'Day change', user: 'Employee assignment', team: 'Team assignment', department: 'Department assignment', branch: 'Branch assignment', default: 'Office hours', assignment: 'Assignment' }
const MATCH_TONE = { matched: '#16a34a', flagged: '#b45309', pending: '#2563eb', ignored: '#64748b', rejected: '#dc2626' }

function ExplainPanel({ user, date, onClose }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    setData(null); setErr('')
    explainDay(user.id, date).then(r => { if (live) setData(r.data) })
      .catch(e => { if (live) setErr(friendlyError(e, 'Could not explain this day')) })
    return () => { live = false }
  }, [user.id, date])

  const att = data?.attendance
  const sectionH = { fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--text-muted)', margin: '16px 0 8px' }
  return (
    <Modal title={`${user.name} · ${fmtDay(date, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}`} icon="help_outline" onClose={onClose} width={600}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>}>
      <ModalError message={err} />
      {!data && !err && <Loading />}
      {data && (
        <div>
          {att ? (
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', padding: '10px 12px', background: 'var(--bg)', borderRadius: 10 }}>
              <StatusPill status={att.status} />
              <span style={{ fontSize: 13 }}>{att.check_in_time || '—'} → {att.check_out_time || '—'}</span>
              {att.hours_worked != null && <span style={{ fontSize: 13 }}>{Number(att.hours_worked).toFixed(2)} h</span>}
              {att.late_minutes > 0 && <span style={{ fontSize: 12, color: '#b45309' }}>Late {fmtMins(att.late_minutes)}</span>}
              {att.early_exit_minutes > 0 && <span style={{ fontSize: 12, color: '#c2410c' }}>Left {fmtMins(att.early_exit_minutes)} early</span>}
              {att.overtime_minutes > 0 && <span style={{ fontSize: 12, color: '#16a34a' }}>OT {fmtMins(att.overtime_minutes)}{att.overtime_status ? ` (${att.overtime_status})` : ''}</span>}
              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>{att.is_final ? 'Final' : 'Provisional'}</span>
            </div>
          ) : <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No attendance record for this day yet.</div>}
          {att && (att.shift_version || att.schedule_source) && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
              {att.schedule_source && <>Schedule from: {SCHEDULE_SOURCE[att.schedule_source] || att.schedule_source}</>}
              {att.shift_version && <>{att.schedule_source ? ' · ' : ''}Judged by policy v{att.shift_version}</>}
            </div>
          )}

          <h3 style={sectionH}>How it was decided</h3>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, fontSize: 13, color: 'var(--text-primary)' }}>
            {data.steps.map((st, i) => <li key={i}>{st}</li>)}
          </ol>

          <h3 style={sectionH}>Punches ({data.punches.length})</h3>
          {data.punches.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No punches filed to this day.</div> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
              {data.punches.map(p => (
                <li key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, padding: '5px 8px', borderRadius: 6, background: 'var(--bg)' }}>
                  <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600, minWidth: 92 }}>{p.punched_at.slice(0, 10) !== date ? fmtDay(p.punched_at.slice(0, 10), { day: 'numeric', month: 'short' }) + ' ' : ''}{p.punched_at.slice(11, 16)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', minWidth: 30 }}>{p.direction === 'in' ? 'In' : p.direction === 'out' ? 'Out' : '—'}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{SOURCE_LABELS[p.source] || p.source}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: MATCH_TONE[p.match_status] || 'var(--text-muted)' }} title={p.match_reason || undefined}>{p.match_status}</span>
                </li>
              ))}
            </ul>
          )}

          {att?.exceptions?.length > 0 && (
            <>
              <h3 style={sectionH}>Flags</h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {att.exceptions.map(x => <span key={x} className="tag tag-warning" style={{ fontSize: 11 }}>{EXCEPTION_LABELS[x] || x.replace(/_/g, ' ')}</span>)}
              </div>
            </>
          )}

          {data.reviews?.length > 0 && (
            <>
              <h3 style={sectionH}>Review items</h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
                {data.reviews.map(r => (
                  <li key={r.id} style={{ fontSize: 13, display: 'flex', gap: 8 }}>
                    <span style={{ fontWeight: 600 }}>{r.label || r.kind}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{r.status}{r.resolution ? ` · ${r.resolution}` : ''}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
