import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { formatTime12 } from '../../lib/dates'
import { getToday } from './api'
import { card, Empty, ErrorBar, fmtMins, Kpi, Loading, td, th } from './ui'

const STATES = {
  on_shift:    { label: 'On shift',      color: '#16a34a' },
  checked_out: { label: 'Checked out',   color: '#2563eb' },
  not_in:      { label: 'Not in yet',    color: '#dc2626' },
  upcoming:    { label: 'Shift later',   color: '#64748b' },
  absent:      { label: 'Absent',        color: '#991b1b' },
  off:         { label: 'Off today',     color: '#94a3b8' },
  leave:       { label: 'On leave',      color: '#7c3aed' },
}

export default function TodayTab({ opts, onGoTo }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const [branch, setBranch] = useState('')
  const [dept, setDept] = useState('')
  const [stateF, setStateF] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await getToday({ branch_id: branch || undefined, department: dept || undefined })
      setData(r.data)
    } catch (e) { setErr(friendlyError(e, 'Could not load today\'s shifts')) }
    finally { setLoading(false) }
  }, [branch, dept])

  useEffect(() => { load() }, [load])

  const t = data?.totals || {}
  const people = (data?.people || []).filter(p => !stateF || p.state === stateF ||
    (stateF === 'late' && p.late_minutes > 0))

  const kpis = [
    { key: '',            icon: 'event_available', label: 'Scheduled today',         value: t.scheduled ?? 0,     tone: '#5b58e8' },
    { key: 'on_shift',    icon: 'login',           label: 'On shift now',            value: t.on_shift ?? 0,      tone: '#16a34a' },
    { key: 'late',        icon: 'schedule',        label: 'Late',                    value: t.late ?? 0,          tone: '#d97706' },
    { key: 'not_in',      icon: 'person_off',      label: 'Not in yet',              value: t.not_in ?? 0,        tone: '#dc2626' },
    { key: 'absent',      icon: 'block',           label: 'Absent',                  value: t.absent ?? 0,        tone: '#991b1b' },
    { key: 'off',         icon: 'weekend',         label: 'Off / holiday',           value: t.off ?? 0,           tone: '#64748b' },
    { key: 'leave',       icon: 'beach_access',    label: 'On leave',                value: t.leave ?? 0,         tone: '#7c3aed' },
    { key: 'missing',     icon: 'report',          label: 'Missing punches (7 days)', value: t.missing_punch ?? 0, tone: '#be123c' },
    { key: 'review',      icon: 'fact_check',      label: 'Waiting for review',      value: t.review_open ?? 0,   tone: '#0891b2' },
  ]

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <select className="form-input" style={{ width: 'auto', minWidth: 160 }} aria-label="Filter by branch" value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="">All branches</option>
          {opts.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className="form-input" style={{ width: 'auto', minWidth: 160 }} aria-label="Filter by department" value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">All departments</option>
          {opts.departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <button type="button" className="btn btn-ghost" onClick={load} style={{ marginLeft: 'auto' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>Refresh
        </button>
      </div>

      <ErrorBar message={err} onRetry={load} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 12, marginBottom: 20 }}>
            {kpis.map(k => (
              <Kpi key={k.label} {...k}
                active={k.key !== 'missing' && k.key !== 'review' && stateF === k.key && k.key !== ''}
                onClick={k.key === 'missing' ? () => onGoTo('reports')
                  : k.key === 'review' ? () => onGoTo('review')
                  : () => setStateF(stateF === k.key ? '' : k.key)} />
            ))}
          </div>

          {t.default_hours > 0 && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14, display: 'flex', gap: 6, alignItems: 'center' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>info</span>
              {t.default_hours} of the scheduled employees have no shift assigned and follow office hours. Assign shifts from the Roster tab.
            </div>
          )}

          {data.by_shift.length > 0 && (
            <div style={{ ...card, marginBottom: 20, overflowX: 'auto' }}>
              <div style={{ padding: '14px 16px 6px', fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>By shift</div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={th}>Shift</th><th style={th}>Hours</th><th style={th}>Scheduled</th>
                  <th style={th}>Checked in</th><th style={th}>Late</th><th style={th}>Not in yet</th>
                </tr></thead>
                <tbody>
                  {data.by_shift.map(s => (
                    <tr key={s.shift}>
                      <td style={{ ...td, fontWeight: 600 }}>{s.shift}</td>
                      <td style={td}>{formatTime12(s.start_time)} – {formatTime12(s.end_time)}</td>
                      <td style={td}>{s.scheduled}</td>
                      <td style={td}>{s.in}</td>
                      <td style={{ ...td, color: s.late ? '#b45309' : undefined }}>{s.late}</td>
                      <td style={{ ...td, color: s.not_in ? '#dc2626' : undefined }}>{s.not_in}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ ...card, overflowX: 'auto' }}>
            <div style={{ padding: '14px 16px 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', flex: 1 }}>People</span>
              <select className="form-input" style={{ width: 'auto' }} aria-label="Filter people by state" value={stateF} onChange={e => setStateF(e.target.value)}>
                <option value="">Everyone</option>
                <option value="late">Late</option>
                {Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            {people.length === 0 ? (
              <div style={{ padding: 16 }}><Empty icon="groups" title="Nobody here" sub="No one matches this filter right now." /></div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={th}>Employee</th><th style={th}>Shift</th><th style={th}>State</th>
                  <th style={th}>In</th><th style={th}>Out</th><th style={th}>Late by</th>
                </tr></thead>
                <tbody>
                  {people.map(p => {
                    const s = STATES[p.state] || { label: p.state, color: '#64748b' }
                    return (
                      <tr key={p.user_id}>
                        <td style={td}><div style={{ fontWeight: 600 }}>{p.name}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.department || ''}</div></td>
                        <td style={td}>{p.shift_name ? <>{p.shift_name}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime12(p.start_time)} – {formatTime12(p.end_time)}</div></> : '—'}</td>
                        <td style={td}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: s.color }}>
                            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: s.color }} />{s.label}
                          </span>
                        </td>
                        <td style={td}>{formatTime12(p.check_in_time)}</td>
                        <td style={td}>{formatTime12(p.check_out_time)}</td>
                        <td style={{ ...td, color: p.late_minutes ? '#b45309' : 'var(--text-muted)' }}>{p.late_minutes ? fmtMins(p.late_minutes) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
