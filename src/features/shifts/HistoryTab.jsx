import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { todayISO } from '../../lib/dates'
import { listRevisions } from './api'
import { addDays, asList, card, DateRange, Empty, ErrorBar, fmtDay, Loading } from './ui'

const ENTITIES = [
  { value: '', label: 'All changes' },
  { value: 'shift', label: 'Shift rules' },
  { value: 'assignment', label: 'Assignments' },
  { value: 'rotation', label: 'Rotation patterns' },
  { value: 'roster', label: 'Day changes' },
  { value: 'branch_members', label: 'Branch members' },
]

const ACTION_META = {
  create:      { label: 'Created',     icon: 'add_circle',     tone: '#16a34a' },
  update:      { label: 'Updated',     icon: 'edit',           tone: '#2563eb' },
  new_version: { label: 'New rules',   icon: 'new_releases',   tone: '#5b58e8' },
  split:       { label: 'Changed',     icon: 'call_split',     tone: '#2563eb' },
  end:         { label: 'Ended',       icon: 'event_busy',     tone: '#b45309' },
  delete:      { label: 'Deleted',     icon: 'delete',         tone: '#dc2626' },
  set:         { label: 'Day changed', icon: 'edit_calendar',  tone: '#0891b2' },
  clear:       { label: 'Day reset',   icon: 'event_repeat',   tone: '#64748b' },
}

const ENTITY_LABEL = Object.fromEntries(ENTITIES.filter(e => e.value).map(e => [e.value, e.label]))

const fmtVal = v => {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** Field-by-field comparison of a revision's before/after snapshots. */
function Diff({ before, after }) {
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x)
  if (!isObj(before) && !isObj(after)) {
    return <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(after ?? before, null, 2)}</pre>
  }
  const keys = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])]
  const rows = keys.map(k => ({ k, b: before?.[k], a: after?.[k], changed: before && after && JSON.stringify(before[k]) !== JSON.stringify(after[k]) }))
  const show = before && after ? rows.filter(r => r.changed) : rows
  if (!show.length) return <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No field differences recorded.</div>
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
      <thead>
        <tr>
          <th scope="col" style={{ textAlign: 'left', padding: '4px 8px 4px 0', color: 'var(--text-muted)', fontWeight: 600 }}>Field</th>
          {before && <th scope="col" style={{ textAlign: 'left', padding: '4px 8px', color: 'var(--text-muted)', fontWeight: 600 }}>Before</th>}
          {after && <th scope="col" style={{ textAlign: 'left', padding: '4px 8px', color: 'var(--text-muted)', fontWeight: 600 }}>After</th>}
        </tr>
      </thead>
      <tbody>
        {show.map(r => (
          <tr key={r.k} style={{ borderTop: '1px solid var(--border)' }}>
            <th scope="row" style={{ textAlign: 'left', fontWeight: 500, padding: '4px 8px 4px 0', color: 'var(--text-secondary)' }}>{r.k.replace(/_/g, ' ')}</th>
            {before && <td style={{ padding: '4px 8px', color: 'var(--text-muted)', wordBreak: 'break-word' }}>{fmtVal(r.b)}</td>}
            {after && <td style={{ padding: '4px 8px', color: 'var(--text-primary)', fontWeight: r.changed ? 600 : 400, wordBreak: 'break-word' }}>{fmtVal(r.a)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function HistoryTab() {
  const [entity, setEntity] = useState('')
  const [start, setStart] = useState(addDays(todayISO(), -30))
  const [end, setEnd] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(new Set())

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try { setRows(asList(await listRevisions({ entity: entity || undefined, start, end }))) }
    catch (e) { setErr(friendlyError(e, 'Could not load the change history')) }
    finally { setLoading(false) }
  }, [entity, start, end])
  useEffect(() => { load() }, [load])

  const toggle = id => setOpen(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const when = iso => {
    if (!iso) return '—'
    const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`)   // stored in UTC without a zone marker
    return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="form-input" style={{ width: 'auto', minWidth: 170 }} aria-label="What changed" value={entity} onChange={e => setEntity(e.target.value)}>
          {ENTITIES.map(e => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
        <DateRange start={start} end={end} max={todayISO()} onChange={(s, e) => { setStart(s); setEnd(e) }} />
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          Every change to who works when, and under which rules. Newest first{rows.length >= 500 ? ' (latest 500 shown)' : ''}.
        </span>
      </div>

      <ErrorBar message={err} onRetry={load} />
      {loading ? <Loading /> : rows.length === 0 ? (
        <Empty icon="history" title="No changes in this period" sub="Shift rule, assignment, rotation and roster changes will appear here." />
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {rows.map(r => {
            const m = ACTION_META[r.action] || { label: r.action, icon: 'history', tone: '#64748b' }
            const expanded = open.has(r.id)
            const hasDiff = r.before || r.after
            return (
              <li key={r.id} style={{ ...card, padding: '10px 14px' }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 9, background: `${m.tone}1a`, color: m.tone, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-icons" style={{ fontSize: 17 }}>{m.icon}</span>
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: m.tone, textTransform: 'uppercase', letterSpacing: '.04em' }}>{m.label}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ENTITY_LABEL[r.entity] || r.entity}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2, wordBreak: 'break-word' }}>{r.summary}</div>
                    {r.reason && <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: 2 }}>Reason: {r.reason}</div>}
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{r.changed_by_name || 'System'} · {when(r.changed_at)}</div>
                  </div>
                  {hasDiff && (
                    <button type="button" className="btn btn-ghost btn-sm" aria-expanded={expanded} aria-controls={`rev-${r.id}`} onClick={() => toggle(r.id)}>
                      {expanded ? 'Hide' : 'Details'}
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{expanded ? 'expand_less' : 'expand_more'}</span>
                    </button>
                  )}
                </div>
                {expanded && hasDiff && (
                  <div id={`rev-${r.id}`} style={{ marginTop: 10, marginLeft: 44, padding: 10, background: 'var(--bg)', borderRadius: 8, overflowX: 'auto' }}>
                    <Diff before={r.before} after={r.after} />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {!loading && rows.length > 0 && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>
          Shown from {fmtDay(start, { day: 'numeric', month: 'short', year: 'numeric' })} to {fmtDay(end, { day: 'numeric', month: 'short', year: 'numeric' })}.
        </div>
      )}
    </div>
  )
}
