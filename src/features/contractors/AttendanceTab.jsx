import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { getMuster } from './api'
import { card, td, th, addDays, today, DateRange, Empty, ErrorBar, Loading, SectionHead, Select, num } from './shared'

const CODE_STYLE = {
  P:  { color: '#16a34a', bg: '#dcfce7', label: 'Present' },
  H:  { color: '#c2410c', bg: '#ffedd5', label: 'Half day' },
  A:  { color: '#dc2626', bg: '#fee2e2', label: 'Absent' },
  L:  { color: '#2563eb', bg: '#dbeafe', label: 'Leave' },
  WO: { color: '#64748b', bg: '#f1f5f9', label: 'Weekly off' },
  HO: { color: '#0f766e', bg: '#ccfbf1', label: 'Holiday' },
}

const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000)

export default function AttendanceTab({ opts }) {
  const [agency, setAgency] = useState(opts.agencies[0]?.id || '')
  const [range, setRange] = useState(() => ({ start: addDays(today(), -6), end: today() }))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!agency) return
    if (daysBetween(range.start, range.end) > 92) { setError('Pick a period of at most 93 days'); return }
    setError(''); setData(null)
    getMuster(agency, range).then(r => setData(r.data)).catch(e => setError(friendlyError(e, "Couldn't load the muster")))
  }, [agency, range])
  useEffect(() => { load() }, [load])

  if (!opts.agencies.length) return <Empty icon="handshake" title="No agencies yet" sub="Add an agency and its workers to see their attendance." />

  return (
    <div>
      <SectionHead title="Muster"
        sub="Day-by-day attendance of an agency's workers, worked out by the shift engine from device punches, imports and manual punches in Shifts → Punches.">
        <Select label="Agency" value={agency} onChange={v => setAgency(v)} options={opts.agencies.map(a => ({ value: a.id, label: a.name }))} />
        <DateRange start={range.start} end={range.end} max={today()} onChange={(s, e) => setRange({ start: s, end: e })} />
      </SectionHead>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
        {Object.entries(CODE_STYLE).map(([k, s]) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ padding: '1px 6px', borderRadius: 5, background: s.bg, color: s.color, fontWeight: 800, fontSize: 10 }}>{k}</span>{s.label}
          </span>
        ))}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: '#7c3aed' }} />Under review
        </span>
      </div>

      <ErrorBar message={error} onRetry={load} />
      {!error && (data === null ? <Loading /> : data.rows.length === 0 ? (
        <Empty icon="event_busy" title="No workers in this period" sub="Nobody from this agency was deployed in the selected dates." />
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
            <thead><tr>
              <th style={{ ...th, position: 'sticky', left: 0, zIndex: 1 }}>Worker</th>
              {data.dates.map(d => {
                const [y, m, dd] = d.split('-').map(Number); const dt = new Date(y, m - 1, dd)
                return (
                  <th key={d} style={{ ...th, textAlign: 'center', padding: '8px 4px', minWidth: 34 }} title={d}>
                    <div>{dt.getDate()}</div>
                    <div style={{ fontWeight: 500, fontSize: 9 }}>{dt.toLocaleDateString('en-IN', { weekday: 'narrow' })}</div>
                  </th>
                )
              })}
              <th style={{ ...th, textAlign: 'right' }}>Full</th>
              <th style={{ ...th, textAlign: 'right' }}>Half</th>
              <th style={{ ...th, textAlign: 'right' }}>Hours</th>
            </tr></thead>
            <tbody>
              {data.rows.map(r => (
                <tr key={r.user_id}>
                  <td style={{ ...td, position: 'sticky', left: 0, background: 'var(--surface)', zIndex: 1 }}>
                    <strong>{r.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.employee_id}{r.trade ? ` · ${r.trade}` : ''}{r.status !== 'active' ? ' · ended' : ''}</div>
                  </td>
                  {r.days.map(c => {
                    const s = CODE_STYLE[c.code]
                    const tip = [c.date, c.status ? (s?.label || c.status) : 'No record', c.in && `in ${c.in}`, c.out && `out ${c.out}`,
                      c.hours ? `${c.hours}h` : null, c.review && 'open review item'].filter(Boolean).join(' · ')
                    return (
                      <td key={c.date} title={tip} style={{ ...td, padding: '6px 3px', textAlign: 'center', position: 'relative' }}>
                        {c.code ? (
                          <span style={{ display: 'inline-block', minWidth: 22, padding: '2px 3px', borderRadius: 5, fontSize: 10, fontWeight: 800, background: s?.bg || 'var(--border)', color: s?.color || 'var(--text-muted)' }}>{c.code}</span>
                        ) : <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>·</span>}
                        {c.review && <span aria-label="under review" style={{ position: 'absolute', top: 3, right: 3, width: 6, height: 6, borderRadius: 3, background: '#7c3aed' }} />}
                      </td>
                    )
                  })}
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{r.full_days}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{r.half_days}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{num(r.hours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
