import React, { useState, useEffect, useCallback } from 'react'
import { listHolidays, createHoliday, deleteHoliday } from './api'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { todayISO } from '../../lib/dates'
import { friendlyError } from '../../lib/axios'

// Categorical identity colours; bg is an alpha tint so it reads on both light and dark surfaces
const TYPE_META = {
  national:   { label: 'National',   color: '#2563eb', bg: 'rgba(37,99,235,0.14)' },
  optional:   { label: 'Optional',   color: '#b45309', bg: 'rgba(217,119,6,0.16)' },
  restricted: { label: 'Restricted', color: '#8764b8', bg: 'rgba(135,100,184,0.16)' },
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

const EMPTY_FORM = { name: '', date: '', description: '', holiday_type: 'national' }

function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate() }
function firstDay(y, m)    { return new Date(y, m, 1).getDay() }

export default function HolidayCalendar({ canManage }) {
  const toast   = useToast()
  const confirm = useConfirm()
  const [holidays,   setHolidays]   = useState([])
  const [loading,    setLoading]    = useState(true)
  const [loadErr,    setLoadErr]    = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [showModal,  setShowModal]  = useState(false)
  const [form,       setForm]       = useState(EMPTY_FORM)
  const [saving,     setSaving]     = useState(false)
  const [err,        setErr]        = useState('')
  const [viewYear,   setViewYear]   = useState(new Date().getFullYear())
  const [viewMonth,  setViewMonth]  = useState(new Date().getMonth())

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(false)
    try {
      const r = await listHolidays()
      setHolidays((r.data || []).filter(h => h?.date))
    } catch { setLoadErr(true) } // interceptor already toasts
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!showModal) return
    const onKey = e => { if (e.key === 'Escape') setShowModal(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showModal])

  const handleSave = async () => {
    if (saving) return
    if (!form.name.trim() || !form.date) { setErr('Name and date are required'); return }
    setSaving(true); setErr('')
    try {
      await createHoliday(form)
      setShowModal(false); setForm(EMPTY_FORM); load()
      toast.success('Holiday added')
    } catch (e) { setErr(friendlyError(e, 'Failed to save')) }
    finally { setSaving(false) }
  }

  const handleDelete = async (h) => {
    const ok = await confirm({ title: 'Remove holiday?', message: `"${h.name}" will be removed from the holiday calendar for everyone.`, confirmLabel: 'Remove', danger: true })
    if (!ok) return
    setDeletingId(h.id)
    try { await deleteHoliday(h.id); toast.success('Holiday removed'); load() }
    catch { /* interceptor shows the error toast */ }
    finally { setDeletingId(null) }
  }

  // Holidays indexed by date string for fast lookup
  const holidayMap = {}
  holidays.forEach(h => { holidayMap[h.date] = h })

  // Local "today" (not UTC — UTC is still yesterday in IST before 05:30)
  const todayStr = todayISO()
  const today = new Date(todayStr + 'T00:00:00')

  // Upcoming holidays: today onwards, soonest first (next 8)
  const upcoming = holidays
    .filter(h => h.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8)

  const yearHolidays = holidays
    .filter(h => h.date.startsWith(String(viewYear)))
    .sort((a, b) => a.date.localeCompare(b.date))

  // Calendar grid
  const calDays = daysInMonth(viewYear, viewMonth)
  const calOffset = firstDay(viewYear, viewMonth)

  const prevMonth = () => { if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11) } else setViewMonth(m => m - 1) }
  const nextMonth = () => { if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0) } else setViewMonth(m => m + 1) }

  if (loading) return <div className="loading-spinner"><div className="spinner" /></div>

  if (loadErr) return (
    <div className="empty-state" role="alert">
      <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>cloud_off</span>
      <p>Couldn't load the holiday calendar.</p>
      <button type="button" className="btn btn-secondary" style={{ marginTop: 12 }} onClick={load}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>Retry
      </button>
    </div>
  )

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 20, padding: '0 0 24px' }}>

      {/* ── Left: Calendar + list ─────────────────────────── */}
      <div>
        {canManage && (
          <div style={{ marginBottom: 16 }}>
            <button type="button" className="cmd-btn primary" onClick={() => { setForm(EMPTY_FORM); setErr(''); setShowModal(true) }}>
              <span className="material-icons" aria-hidden="true">add</span>Add Holiday
            </button>
          </div>
        )}

        {/* Month navigator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <button type="button" className="icon-btn" onClick={prevMonth} aria-label="Previous month"><span className="material-icons" aria-hidden="true">chevron_left</span></button>
          <span aria-live="polite" style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', minWidth: 160, textAlign: 'center' }}>
            {MONTHS[viewMonth]} {viewYear}
          </span>
          <button type="button" className="icon-btn" onClick={nextMonth} aria-label="Next month"><span className="material-icons" aria-hidden="true">chevron_right</span></button>
          <button type="button" className="cmd-btn" style={{ marginLeft: 8 }} onClick={() => { setViewYear(new Date().getFullYear()); setViewMonth(new Date().getMonth()) }}>Today</button>
        </div>

        {/* Calendar grid */}
        <div className="card" style={{ border: '1px solid var(--border)', marginBottom: 20 }}>
          {/* Day labels */}
          <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border)' }}>
            {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
              <div key={d} style={{ textAlign: 'center', padding: '8px 0', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{d}</div>
            ))}
          </div>

          {/* Day cells */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
            {Array.from({ length: calOffset }).map((_, i) => (
              <div key={`e${i}`} aria-hidden="true" style={{ minHeight: 56, borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)', background: 'var(--surface-alt)' }} />
            ))}
            {Array.from({ length: calDays }).map((_, i) => {
              const day = i + 1
              const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const holiday = holidayMap[dateStr]
              const isToday = dateStr === todayStr
              const isSun = (calOffset + i) % 7 === 0
              const hMeta = holiday ? (TYPE_META[holiday.holiday_type] || TYPE_META.national) : null
              const cellLabel = `${MONTHS[viewMonth]} ${day}, ${viewYear}${isToday ? ' (today)' : ''}${holiday ? `: ${holiday.name}, ${hMeta.label} holiday` : ''}`
              return (
                <div key={day} role="img" aria-label={cellLabel} title={holiday ? `${holiday.name} (${hMeta.label})` : undefined} style={{
                  minHeight: 56,
                  borderRight: '1px solid var(--border)',
                  borderBottom: '1px solid var(--border)',
                  padding: '6px 8px',
                  background: hMeta ? hMeta.bg : 'var(--surface)',
                  position: 'relative',
                }}>
                  <div style={{
                    width: 24, height: 24, borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: isToday ? 700 : 400,
                    background: isToday ? 'var(--accent)' : 'transparent',
                    color: isToday ? '#fff' : isSun ? 'var(--danger)' : 'var(--text-primary)',
                    marginBottom: 2,
                  }}>{day}</div>
                  {holiday && (
                    <div style={{
                      fontSize: 9, fontWeight: 600, lineHeight: 1.2,
                      color: hMeta.color,
                      overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                    }}>{holiday.name}</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Full year holiday list */}
        <div>
          <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
            All Holidays — {viewYear}
          </h3>
          {yearHolidays.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 0' }}>
              <span className="material-icons" aria-hidden="true">event_busy</span>
              <p>No holidays added for {viewYear}</p>
            </div>
          ) : (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Holiday</th>
                    <th>Type</th>
                    <th>Description</th>
                    {canManage && <th style={{ width: 48 }}><span className="sr-only">Actions</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {yearHolidays
                    .map(h => {
                      const meta = TYPE_META[h.holiday_type] || TYPE_META.national
                      const d = new Date(h.date + 'T00:00:00')
                      return (
                        <tr key={h.id}>
                          <td style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                            {d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}
                          </td>
                          <td style={{ fontWeight: 600 }}>{h.name}</td>
                          <td>
                            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: meta.bg, color: meta.color, textTransform: 'uppercase' }}>
                              {meta.label}
                            </span>
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{h.description || '—'}</td>
                          {canManage && (
                            <td>
                              <button type="button" className="icon-btn" style={{ color: 'var(--danger)' }} onClick={() => handleDelete(h)} disabled={deletingId === h.id} title="Remove" aria-label={`Remove holiday ${h.name}`}>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>{deletingId === h.id ? 'hourglass_empty' : 'delete'}</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Right: Upcoming holidays sidebar ──────────────── */}
      <div>
        <div className="card" style={{ border: '1px solid var(--border)', position: 'sticky', top: 16 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)', fontSize: 18 }}>upcoming</span>
            <h3 style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>Upcoming Holidays</h3>
          </div>
          {upcoming.length === 0 ? (
            <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No upcoming holidays
            </div>
          ) : (
            <div>
              {upcoming.map((h, i) => {
                const meta = TYPE_META[h.holiday_type] || TYPE_META.national
                const d = new Date(h.date + 'T00:00:00')
                const diffDays = Math.ceil((d - today) / 86400000)
                return (
                  <div key={h.id} style={{ padding: '12px 16px', borderBottom: i < upcoming.length - 1 ? '1px solid var(--border)' : 'none', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    {/* Date block */}
                    <div style={{ width: 44, flexShrink: 0, textAlign: 'center', background: meta.bg, borderRadius: 8, padding: '6px 4px' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: meta.color, lineHeight: 1 }}>{String(d.getDate()).padStart(2, '0')}</div>
                      <div style={{ fontSize: 9, fontWeight: 700, color: meta.color, textTransform: 'uppercase', letterSpacing: '.05em' }}>{MONTHS[d.getMonth()].slice(0, 3)}</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {diffDays === 0 ? 'Today!' : diffDays === 1 ? 'Tomorrow' : `In ${diffDays} days`}
                      </div>
                      <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 8, background: meta.bg, color: meta.color, textTransform: 'uppercase', marginTop: 4, display: 'inline-block' }}>{meta.label}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Legend */}
          <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Legend</div>
            {Object.entries(TYPE_META).map(([key, meta]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 10, height: 10, borderRadius: 2, background: meta.color, flexShrink: 0 }} />
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{meta.label} Holiday</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Add Holiday Modal ─────────────────────────────── */}
      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-holiday-title" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h3 id="add-holiday-title">Add Public Holiday</h3>
              <button type="button" className="modal-close" aria-label="Close" onClick={() => setShowModal(false)}><span className="material-icons" aria-hidden="true">close</span></button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="holiday-name">Holiday Name *</label>
                <input id="holiday-name" autoFocus className="form-input" placeholder="e.g. Republic Day" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="holiday-date">Date *</label>
                <input id="holiday-date" className="form-input" type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} />
              </div>
              <div className="form-group">
                <div className="form-label" id="holiday-type-label">Type</div>
                <div role="radiogroup" aria-labelledby="holiday-type-label" style={{ display: 'flex', gap: 8 }}>
                  {Object.entries(TYPE_META).map(([key, meta]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={form.holiday_type === key}
                      onClick={() => setForm(p => ({ ...p, holiday_type: key }))}
                      style={{
                        flex: 1, padding: '8px 4px', borderRadius: 8, border: `2px solid ${form.holiday_type === key ? meta.color : 'var(--border)'}`,
                        background: form.holiday_type === key ? meta.bg : 'var(--surface-alt)',
                        color: form.holiday_type === key ? meta.color : 'var(--text-secondary)',
                        fontWeight: 600, fontSize: 12, cursor: 'pointer',
                      }}
                    >
                      {meta.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="holiday-description">Description (optional)</label>
                <input id="holiday-description" className="form-input" placeholder="e.g. National holiday celebrating…" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
              </div>
              {err && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{err}</p>}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Add Holiday'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
