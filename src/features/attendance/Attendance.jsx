import React, { useState, useEffect, useCallback, useRef } from 'react'
import { getAttendance, checkIn, checkOut, getMyAttendance, submitRegularize, getRegularizations, reviewRegularize, directUpdateAttendance, listWFH, requestWFH, cancelWFH, reviewWFH, getTeamMonthly } from './api'
import { getActiveFence } from '../geofence/api'
import { getOrgSettings } from '../settings/api'
import { getMySchedule } from '../shifts/api'
import UnderReviewCard from './UnderReviewCard'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { todayISO, toLocalISO, formatTime12, yearOptions } from '../../lib/dates'

// Escape API-provided text before it goes into Leaflet popup HTML
function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]))
}

// Close on Escape while a dialog is open
function useEscape(active, onClose) {
  useEffect(() => {
    if (!active) return
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, onClose])
}

function LoadError({ message, onRetry }) {
  return (
    <div className="empty-state" role="alert" style={{ padding:'24px 0' }}>
      <span className="material-icons" aria-hidden="true">error_outline</span>
      <p>{message}</p>
      {onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  )
}

// ── Shared Leaflet loader (CDN, no API key) ────────────────────────────────────
let _leafletReady = false
let _leafletCallbacks = []
function ensureLeaflet(cb) {
  if (typeof window !== 'undefined' && window.L) { _leafletReady = true }
  if (_leafletReady) { cb(window.L); return }
  _leafletCallbacks.push(cb)
  if (document.getElementById('leaflet-css')) return
  const link = document.createElement('link')
  link.id = 'leaflet-css'; link.rel = 'stylesheet'
  link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
  document.head.appendChild(link)
  const script = document.createElement('script')
  script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
  script.onload = () => { _leafletReady = true; _leafletCallbacks.forEach(f => f(window.L)); _leafletCallbacks = [] }
  document.head.appendChild(script)
}

// Haversine distance in metres
function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000, d2r = Math.PI / 180
  const dLat = (lat2 - lat1) * d2r, dLon = (lon2 - lon1) * d2r
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*d2r)*Math.cos(lat2*d2r)*Math.sin(dLon/2)**2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
}

// ── Check-in Map component ────────────────────────────────────────────────────
function CheckInMap({ fence, userLat, userLng, onLocate, locating, gpsError }) {
  const divRef = useRef(null)
  const mapRef = useRef(null)

  useEffect(() => {
    if (!fence || !divRef.current) return
    ensureLeaflet(Lx => {
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null }
      const map = Lx.map(divRef.current, { zoomControl: true, dragging: true, scrollWheelZoom: false })
        .setView([fence.latitude, fence.longitude], 15)
      Lx.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
      }).addTo(map)

      const inside = userLat && userLng && haversineM(userLat, userLng, fence.latitude, fence.longitude) <= fence.radius_meters
      const fenceColor = !userLat ? '#3431cc' : inside ? '#16a34a' : '#dc2626'

      // Geofence circle
      Lx.circle([fence.latitude, fence.longitude], {
        radius: fence.radius_meters, color: fenceColor, fillColor: fenceColor, fillOpacity: 0.12, weight: 2.5,
      }).addTo(map)

      // Office pin
      Lx.circleMarker([fence.latitude, fence.longitude], {
        radius: 9, color: '#3431cc', fillColor: '#3431cc', fillOpacity: 0.9, weight: 2,
      }).addTo(map).bindPopup(`<b>${escapeHtml(fence.name)}</b><br>Radius: ${escapeHtml(fence.radius_meters)}m`)

      // User dot
      if (userLat && userLng) {
        Lx.circleMarker([userLat, userLng], {
          radius: 11, color: inside ? '#16a34a' : '#dc2626',
          fillColor: inside ? '#16a34a' : '#dc2626', fillOpacity: 1, weight: 3,
        }).addTo(map).bindPopup(inside ? 'You are inside the zone' : 'You are outside the zone').openPopup()

        try {
          map.fitBounds([[fence.latitude, fence.longitude], [userLat, userLng]], { padding: [40, 40], maxZoom: 16 })
        } catch (_) {}
      }

      mapRef.current = map
    })
    return () => { if (mapRef.current) { mapRef.current.remove(); mapRef.current = null } }
  }, [fence, userLat, userLng]) // eslint-disable-line react-hooks/exhaustive-deps

  const inside = userLat && userLng && fence && haversineM(userLat, userLng, fence.latitude, fence.longitude) <= fence.radius_meters
  const dist   = userLat && fence ? Math.round(haversineM(userLat, userLng, fence.latitude, fence.longitude)) : null

  return (
    <div style={{ borderRadius: 12, overflow: 'hidden', border: `2px solid ${!userLat ? '#3431cc' : inside ? '#16a34a' : '#dc2626'}`, marginBottom: 20 }}>
      {/* Status bar */}
      <div style={{ padding: '8px 14px', background: !userLat ? '#f0f0ff' : inside ? '#f0faf2' : '#fff5f5', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: !userLat ? '#3431cc' : inside ? '#16a34a' : '#dc2626' }}>
          {!userLat ? 'radar' : inside ? 'check_circle' : 'cancel'}
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: !userLat ? '#3431cc' : inside ? '#16a34a' : '#dc2626' }}>
            {!userLat ? `Active geofence: ${fence.name} (${fence.radius_meters}m radius)` : inside ? `Inside the zone — ${dist}m from centre` : `Outside the zone — ${dist}m from centre (radius: ${fence.radius_meters}m)`}
          </div>
          {!userLat && !gpsError && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Verify your location before checking in</div>}
          {gpsError && <div role="alert" style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 600 }}>{gpsError}</div>}
        </div>
        <button type="button" className="cmd-btn" onClick={onLocate} disabled={locating} style={{ fontSize: 11, padding: '4px 10px', gap: 4 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{locating ? 'hourglass_empty' : 'my_location'}</span>
          {locating ? 'Locating…' : userLat ? 'Refresh' : 'Locate Me'}
        </button>
      </div>
      {/* Map */}
      <div ref={divRef} style={{ height: 200 }} />
    </div>
  )
}

/** Mon–Sun ISO dates of the week `offset` weeks from the current one. */
function weekDatesFor(offset) {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, i) => {
    const dd = new Date(d); dd.setDate(d.getDate() + i)
    return toLocalISO(dd)
  })
}
const isWeekendISO = ds => { const dow = new Date(ds + 'T00:00:00').getDay(); return dow === 0 || dow === 6 }

function initials(name) { return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U' }
function hashColor(name) {
  const colors = ['#2563eb','#16a34a','#8764b8','#dc2626','#b45309','#004e8c','#038387']
  let h = 0
  for (let c of (name||'')) h = (h*31 + c.charCodeAt(0)) % colors.length
  return colors[h]
}

// "2026-06-19" → "Fri, 19 Jun 2026" (parsed as a local date, not UTC)
function fmtDay(iso) {
  if (!iso) return '—'
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric' })
}

const REQ_STATUS = {
  pending:   { icon:'hourglass_top', label:'Pending' },
  approved:  { icon:'check_circle',  label:'Approved' },
  rejected:  { icon:'cancel',        label:'Rejected' },
  cancelled: { icon:'block',         label:'Cancelled' },
}
function ReqStatus({ status }) {
  const s = REQ_STATUS[status] || { icon:'help_outline', label: status || 'Unknown' }
  return (
    <span className={`req-status is-${status || 'unknown'}`}>
      <span className="material-icons" aria-hidden="true">{s.icon}</span>{s.label}
    </span>
  )
}
function ReqEmpty({ icon, text }) {
  return (
    <div className="req-empty">
      <span className="material-icons" aria-hidden="true">{icon}</span>
      <p>{text}</p>
    </div>
  )
}

const STATUS_MAP = {
  present: { cls:'tag-success',  label:'Present' },
  late:    { cls:'tag-warning',  label:'Late' },
  absent:  { cls:'tag-danger',   label:'Absent' },
  leave:   { cls:'tag-info',     label:'On Leave' },
  half_day:   { cls:'tag-warning', label:'Half day' },
  weekly_off: { cls:'tag-neutral', label:'Weekly off' },
  holiday:    { cls:'tag-info',    label:'Holiday' },
}

const STATUS_STYLE = {
  present: { bg:'#dcfce7', color:'#16a34a' },
  late:    { bg:'#fef3c7', color:'#b45309' },
  absent:  { bg:'#fee2e2', color:'#dc2626' },
  leave:   { bg:'#deeeff', color:'#2563eb' },
  half_day:   { bg:'#ffedd5', color:'#c2410c' },
  weekly_off: { bg:'#f1f5f9', color:'#64748b' },
  holiday:    { bg:'#ccfbf1', color:'#0f766e' },
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

// ─── Session History Modal ────────────────────────────────────────────────────
function SessionHistoryModal({ onClose, todaySessions }) {
  const [view,         setView]         = useState('today')
  const [records,      setRecords]      = useState([])
  const [loading,      setLoading]      = useState(false)
  const [selectedDate, setSelectedDate] = useState(null)   // 'YYYY-MM-DD'
  const [loadErr,      setLoadErr]      = useState(false)
  const [reloadKey,    setReloadKey]    = useState(0)
  useEscape(true, onClose)

  const toMins  = t => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const fmtMins = mins => {
    const h = Math.floor(mins / 60), m = mins % 60
    return h > 0 ? `${h}h ${m > 0 ? `${m}m` : ''}`.trim() : `${m}m`
  }

  const normSessions = rec => {
    const s = rec.sessions || []
    if (s.length) return s
    if (rec.check_in_time) return [{ in: rec.check_in_time, out: rec.check_out_time || null }]
    return []
  }
  const effMins  = sessions => sessions.reduce((sum, s) => s.out ? sum + Math.max(0, toMins(s.out) - toMins(s.in)) : sum, 0)
  const spanMins = sessions => {
    if (!sessions.length) return 0
    const endT = sessions[sessions.length - 1].out || new Date().toTimeString().slice(0, 5)
    return Math.max(0, toMins(endT) - toMins(sessions[0].in))
  }

  useEffect(() => {
    if (view === 'today') return
    const now = new Date()
    setLoading(true); setLoadErr(false)
    getMyAttendance(now.getFullYear(), now.getMonth() + 1)
      .then(r => setRecords((r.data || []).sort((a, b) => b.date.localeCompare(a.date))))
      .catch(() => { setRecords([]); setLoadErr(true) })
      .finally(() => setLoading(false))
  }, [view, reloadKey])

  const displayRecords = view === 'week' ? records.slice(0, 7) : records

  const todayEff  = effMins(todaySessions)
  const todaySpan = spanMins(todaySessions)
  const todayBreak = Math.max(0, todaySpan - todayEff)

  const totalEff  = displayRecords.reduce((s, r) => s + effMins(normSessions(r)), 0)
  const totalSpan = displayRecords.reduce((s, r) => s + spanMins(normSessions(r)), 0)
  const daysPresent = displayRecords.filter(r => normSessions(r).length > 0).length

  const fmtDate = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })

  const kpis = view === 'today'
    ? [
        { label: 'Effective', value: todayEff > 0 ? fmtMins(todayEff) : '—', icon: 'timer', color: '#16a34a', bg: '#f0faf2' },
        { label: 'Total Span', value: todaySpan > 0 ? fmtMins(todaySpan) : '—', icon: 'schedule', color: '#2563eb', bg: '#f0f7ff' },
        { label: 'Break', value: todayBreak > 0 ? fmtMins(todayBreak) : '—', icon: 'free_breakfast', color: '#b45309', bg: '#fffbeb' },
      ]
    : [
        { label: view === 'week' ? '7-Day Effective' : 'Month Effective', value: totalEff > 0 ? fmtMins(totalEff) : '—', icon: 'timer', color: '#16a34a', bg: '#f0faf2' },
        { label: view === 'week' ? '7-Day Span' : 'Month Span', value: totalSpan > 0 ? fmtMins(totalSpan) : '—', icon: 'schedule', color: '#2563eb', bg: '#f0f7ff' },
        { label: 'Days Present', value: daysPresent, icon: 'check_circle', color: '#5b58e8', bg: '#f0f0ff' },
      ]

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="session-history-title" style={{ maxWidth: 640, width: '96vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)', fontSize: 20 }}>history</span>
          <span id="session-history-title" style={{ fontWeight: 800, fontSize: 16 }}>Session History</span>
          <div style={{ display: 'flex', gap: 2, marginLeft: 16, background: 'var(--surface-alt)', borderRadius: 8, padding: 3 }}>
            {[['today','Today'],['week','Last 7 Days'],['month','This Month']].map(([k, l]) => (
              <button type="button" key={k} onClick={() => setView(k)} aria-pressed={view === k} style={{ padding: '4px 11px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: view === k ? 700 : 500, background: view === k ? 'var(--surface)' : 'transparent', color: view === k ? 'var(--accent)' : 'var(--text-muted)', boxShadow: view === k ? '0 1px 4px rgba(0,0,0,0.1)' : 'none', transition: 'all .15s' }}>{l}</button>
            ))}
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close session history" style={{ marginLeft: 'auto' }}><span className="material-icons" aria-hidden="true">close</span></button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>

          {/* KPI strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 20 }}>
            {kpis.map(c => (
              <div key={c.label} style={{ background: c.bg, borderRadius: 10, padding: '11px 14px', borderLeft: `3px solid ${c.color}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: c.color }}>{c.icon}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, color: c.color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{c.label}</span>
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: c.color }}>{c.value}</div>
              </div>
            ))}
          </div>

          {/* ── Today view ── */}
          {view === 'today' && (
            todaySessions.length === 0
              ? <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 44, display: 'block', marginBottom: 10 }}>event_busy</span>No sessions today
                </div>
              : <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {todaySessions.map((s, i) => {
                      const isActive = !s.out
                      const dur = s.out ? Math.max(0, toMins(s.out) - toMins(s.in)) : null
                      return (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', background: isActive ? '#fffbeb' : 'var(--surface-alt)', borderRadius: 10, border: `1px solid ${isActive ? '#fbbf24' : 'var(--border)'}` }}>
                          <div style={{ width: 26, height: 26, borderRadius: '50%', background: isActive ? '#f59e0b' : '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <span style={{ fontSize: 11, fontWeight: 800, color: 'white' }}>#{i + 1}</span>
                          </div>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 14, color: '#16a34a' }}>{s.in}</span>
                          <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)' }}>arrow_forward</span>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 14, color: isActive ? '#f59e0b' : '#dc2626' }}>{s.out || 'Active'}</span>
                          {isActive && <span style={{ background: '#fef9c3', color: '#b45309', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}>LIVE</span>}
                          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                            {dur !== null
                              ? <><div style={{ fontSize: 15, fontWeight: 800, color: '#16a34a' }}>{fmtMins(dur)}</div><div style={{ fontSize: 9, color: 'var(--text-muted)' }}>duration</div></>
                              : <span style={{ fontSize: 11, color: '#b45309' }}>in progress</span>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {/* Day span footer */}
                  {todaySessions.length > 1 && (
                    <div style={{ marginTop: 12, padding: '10px 14px', background: '#f0f7ff', borderRadius: 10, border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: '#2563eb' }}>timeline</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Full Day Span</div>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#16a34a' }}>{todaySessions[0].in}</span>
                        <span style={{ color: 'var(--text-muted)', margin: '0 8px' }}>→</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#dc2626' }}>{todaySessions[todaySessions.length - 1].out || 'ongoing'}</span>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#2563eb' }}>{fmtMins(todaySpan)}</div>
                        <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>total span</div>
                      </div>
                    </div>
                  )}
                </>
          )}

          {view !== 'today' && loadErr && !loading && (
            <LoadError message="Couldn't load your attendance history." onRetry={() => setReloadKey(k => k + 1)} />
          )}

          {/* ── Week view — list ── */}
          {view === 'week' && !loadErr && (
            loading
              ? <div style={{ textAlign: 'center', padding: '40px 0' }}><div className="spinner" /></div>
              : displayRecords.length === 0
              ? <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 44, display: 'block', marginBottom: 10 }}>event_busy</span>No records found
                </div>
              : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {displayRecords.map(rec => {
                    const sessions = normSessions(rec)
                    if (!sessions.length) return null
                    const eM = effMins(sessions), sM = spanMins(sessions), bM = Math.max(0, sM - eM)
                    return (
                      <div key={rec.date} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--surface-alt)', borderBottom: '1px solid var(--border)' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{fmtDate(rec.date)}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                              {sessions[0].in} → {sessions[sessions.length - 1].out || 'ongoing'} · {sessions.length} session{sessions.length > 1 ? 's' : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 14 }}>
                            <div style={{ textAlign: 'right' }}><div style={{ fontSize: 13, fontWeight: 800, color: '#16a34a' }}>{eM > 0 ? fmtMins(eM) : '—'}</div><div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>effective</div></div>
                            <div style={{ textAlign: 'right' }}><div style={{ fontSize: 13, fontWeight: 800, color: '#2563eb' }}>{sM > 0 ? fmtMins(sM) : '—'}</div><div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>total span</div></div>
                            {bM > 0 && <div style={{ textAlign: 'right' }}><div style={{ fontSize: 13, fontWeight: 700, color: '#b45309' }}>{fmtMins(bM)}</div><div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>break</div></div>}
                          </div>
                        </div>
                        <div style={{ padding: '6px 14px 10px' }}>
                          {sessions.map((s, i) => {
                            const dur = s.out ? Math.max(0, toMins(s.out) - toMins(s.in)) : null
                            return (
                              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', borderBottom: i < sessions.length - 1 ? '1px solid var(--border)' : 'none' }}>
                                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', width: 20, textAlign: 'right' }}>#{i + 1}</span>
                                <div style={{ width: 6, height: 6, borderRadius: '50%', background: s.out ? '#16a34a' : '#f59e0b', flexShrink: 0 }} />
                                <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, color: '#16a34a' }}>{s.in}</span>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize: 12, color: 'var(--text-muted)' }}>arrow_forward</span>
                                <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, color: s.out ? '#dc2626' : '#f59e0b' }}>{s.out || 'active'}</span>
                                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{dur !== null ? fmtMins(dur) : '…'}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
          )}

          {/* ── Month view — calendar ── */}
          {view === 'month' && !loadErr && (() => {
            if (loading) return <div style={{ textAlign: 'center', padding: '40px 0' }}><div className="spinner" /></div>

            const now   = new Date()
            const year  = now.getFullYear()
            const month = now.getMonth()          // 0-indexed
            const daysInMonth = new Date(year, month + 1, 0).getDate()
            const firstDow    = new Date(year, month, 1).getDay()  // 0=Sun
            const startOffset = (firstDow + 6) % 7                // Mon-first: Mon=0…Sun=6
            const todayStr    = toLocalISO(now)

            // Build record map keyed by date string
            const recMap = {}
            records.forEach(r => { recMap[r.date] = r })

            // Build cell list (nulls for padding, then {day, dateStr, weekday})
            const cells = []
            for (let i = 0; i < startOffset; i++) cells.push(null)
            for (let d = 1; d <= daysInMonth; d++) {
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
              const dow = (startOffset + d - 1) % 7   // 0=Mon…6=Sun
              cells.push({ day: d, dateStr, dow })
            }

            // Selected date detail
            const selRec      = selectedDate ? recMap[selectedDate] : null
            const selSessions = selRec ? normSessions(selRec) : []
            const selEff      = effMins(selSessions)
            const selSpan     = spanMins(selSessions)
            const selBreak    = Math.max(0, selSpan - selEff)

            return (
              <>
                {/* Day-of-week headers */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 3, marginBottom: 6 }}>
                  {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
                    <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0', letterSpacing: '0.04em' }}>{d}</div>
                  ))}
                </div>

                {/* Calendar grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 3 }}>
                  {cells.map((cell, i) => {
                    if (!cell) return <div key={`pad-${i}`} />
                    const rec      = recMap[cell.dateStr]
                    const sessions = rec ? normSessions(rec) : []
                    const eM       = effMins(sessions)
                    const sM       = spanMins(sessions)
                    const isWknd   = cell.dow >= 5
                    const hasWork  = sessions.length > 0
                    const isToday  = cell.dateStr === todayStr
                    const isSel    = selectedDate === cell.dateStr

                    // Color tier
                    let bg = 'var(--surface-alt)', dotClr = 'transparent', textClr = 'var(--text-muted)'
                    if (isWknd && !hasWork) { bg = '#f0f0ff'; textClr = '#a5a8fc' }
                    else if (hasWork) {
                      if (eM >= 360)       { bg = '#f0fdf4'; dotClr = '#22c55e'; textClr = '#15803d' }
                      else if (eM >= 180)  { bg = '#fffbeb'; dotClr = '#f59e0b'; textClr = '#92400e' }
                      else                 { bg = '#fff5f5'; dotClr = '#ef4444'; textClr = '#b91c1c' }
                    }
                    if (isSel) bg = '#ede9fe'

                    // Bar height proportional to hours (max 8h = full)
                    const barH = hasWork ? Math.min(100, (eM / 480) * 100) : 0

                    return (
                      <button
                        type="button"
                        key={cell.dateStr}
                        onClick={() => hasWork && setSelectedDate(isSel ? null : cell.dateStr)}
                        disabled={!hasWork}
                        aria-pressed={hasWork ? isSel : undefined}
                        aria-label={`${fmtDate(cell.dateStr)}${hasWork ? `, ${fmtMins(eM)} effective` : isWknd ? ', weekend' : ', no sessions'}`}
                        style={{
                          font: 'inherit', width: '100%', color: 'inherit',
                          background: bg,
                          borderRadius: 8,
                          padding: '5px 4px 4px',
                          textAlign: 'center',
                          cursor: hasWork ? 'pointer' : 'default',
                          border: isToday ? '2px solid var(--accent)' : isSel ? '2px solid #8b5cf6' : '1px solid var(--border)',
                          minHeight: 62,
                          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                          transition: 'all .12s',
                          position: 'relative',
                        }}
                        onMouseEnter={e => { if (hasWork) e.currentTarget.style.transform = 'scale(1.04)' }}
                        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)' }}
                      >
                        <span style={{ fontSize: 12, fontWeight: isToday ? 800 : 600, color: isToday ? 'var(--accent)' : textClr, lineHeight: 1 }}>{cell.day}</span>

                        {hasWork ? (
                          <>
                            {/* Mini bar chart */}
                            <div style={{ width: '70%', height: 18, background: 'rgba(0,0,0,0.06)', borderRadius: 3, overflow: 'hidden', position: 'relative', marginTop: 2 }}>
                              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${barH}%`, background: dotClr, borderRadius: 3, transition: 'height .3s' }} />
                            </div>
                            <span style={{ fontSize: 9, fontWeight: 700, color: textClr, letterSpacing: '0.02em' }}>
                              {Math.floor(eM / 60)}h{eM % 60 > 0 ? `${eM % 60}m` : ''}
                            </span>
                            {sM > eM && (
                              <span style={{ fontSize: 8, color: 'var(--text-muted)' }}>{fmtMins(sM)} span</span>
                            )}
                          </>
                        ) : isWknd ? (
                          <span style={{ fontSize: 9, color: '#a5a8fc', marginTop: 6 }}>OFF</span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>

                {/* Legend */}
                <div style={{ display: 'flex', gap: 14, marginTop: 10, justifyContent: 'center' }}>
                  {[['#22c55e','≥6h'],['#f59e0b','3–6h'],['#ef4444','<3h'],['#a5a8fc','Weekend']].map(([c, l]) => (
                    <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <div style={{ width: 8, height: 8, borderRadius: 2, background: c }} />
                      <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>{l}</span>
                    </div>
                  ))}
                </div>

                {/* Day detail panel — slides in below calendar on click */}
                {selectedDate && (
                  <div style={{ marginTop: 16, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}>
                    {/* Panel header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: 'linear-gradient(135deg,#3431cc,#7c3aed)', color: 'white' }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>event</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>{fmtDate(selectedDate)}</div>
                        <div style={{ fontSize: 11, opacity: 0.8, marginTop: 1 }}>
                          {selSessions.length} session{selSessions.length !== 1 ? 's' : ''}
                          {selEff > 0 && ` · ${fmtMins(selEff)} effective`}
                          {selSpan > 0 && ` · ${fmtMins(selSpan)} span`}
                        </div>
                      </div>
                      {/* Metrics */}
                      <div style={{ display: 'flex', gap: 14 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 15, fontWeight: 800 }}>{selEff > 0 ? fmtMins(selEff) : '—'}</div>
                          <div style={{ fontSize: 9, opacity: 0.7, textTransform: 'uppercase' }}>effective</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 15, fontWeight: 800 }}>{selSpan > 0 ? fmtMins(selSpan) : '—'}</div>
                          <div style={{ fontSize: 9, opacity: 0.7, textTransform: 'uppercase' }}>total span</div>
                        </div>
                        {selBreak > 0 && (
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 15, fontWeight: 700 }}>{fmtMins(selBreak)}</div>
                            <div style={{ fontSize: 9, opacity: 0.7, textTransform: 'uppercase' }}>break</div>
                          </div>
                        )}
                      </div>
                      <button type="button" onClick={() => setSelectedDate(null)} aria-label="Close day details" style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 6, color: 'white', cursor: 'pointer', width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>close</span>
                      </button>
                    </div>

                    {/* Sessions list */}
                    <div style={{ padding: '8px 16px 12px' }}>
                      {selSessions.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '16px 0', color: 'var(--text-muted)', fontSize: 13 }}>No session data</div>
                      ) : (
                        <>
                          {selSessions.map((s, i) => {
                            const isActive = !s.out
                            const dur = s.out ? Math.max(0, toMins(s.out) - toMins(s.in)) : null
                            return (
                              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: i < selSessions.length - 1 ? '1px solid var(--border)' : 'none' }}>
                                <div style={{ width: 24, height: 24, borderRadius: '50%', background: isActive ? '#f59e0b' : '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                  <span style={{ fontSize: 10, fontWeight: 800, color: 'white' }}>#{i + 1}</span>
                                </div>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13, color: '#16a34a' }}>{s.in}</span>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)' }}>arrow_forward</span>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13, color: isActive ? '#f59e0b' : '#dc2626' }}>{s.out || 'Active'}</span>
                                {isActive && <span style={{ background: '#fef9c3', color: '#b45309', padding: '1px 7px', borderRadius: 10, fontSize: 10, fontWeight: 700 }}>LIVE</span>}
                                <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                                  {dur !== null
                                    ? <><span style={{ fontSize: 13, fontWeight: 800, color: '#16a34a' }}>{fmtMins(dur)}</span><div style={{ fontSize: 9, color: 'var(--text-muted)' }}>duration</div></>
                                    : <span style={{ fontSize: 11, color: '#b45309' }}>in progress</span>}
                                </div>
                              </div>
                            )
                          })}
                          {/* First→last span bar */}
                          {selSessions.length > 1 && selSpan > 0 && (
                            <div style={{ marginTop: 10, padding: '8px 12px', background: '#f0f7ff', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: '#2563eb' }}>timeline</span>
                              <div style={{ flex: 1, fontSize: 12 }}>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#16a34a' }}>{selSessions[0].in}</span>
                                <span style={{ color: 'var(--text-muted)', margin: '0 6px' }}>→</span>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#dc2626' }}>{selSessions[selSessions.length - 1].out || 'ongoing'}</span>
                              </div>
                              <span style={{ fontSize: 13, fontWeight: 800, color: '#2563eb' }}>{fmtMins(selSpan)}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            )
          })()}
        </div>
      </div>
    </div>
  )
}

function WorkTimeline({ checkIn, checkOut, sessions }) {
  const parseH = t => { if (!t) return null; const [h,m] = t.split(':').map(Number); return h + m/60 }
  const DAY_START = 7, DAY_END = 20, SPAN = DAY_END - DAY_START

  const bars = sessions && sessions.length > 0
    ? sessions.map(s => ({
        inH:   parseH(s.in)  ?? DAY_START,
        outH:  s.out ? parseH(s.out) : null,
        done:  !!s.out,
        label: `${s.in}${s.out ? ' → ' + s.out : ' (active)'}`,
      }))
    : checkIn
    ? [{ inH: parseH(checkIn) ?? DAY_START, outH: checkOut ? parseH(checkOut) : null, done: !!checkOut, label: `${checkIn}${checkOut ? ' → ' + checkOut : ' (active)'}` }]
    : []

  if (!bars.length) return <span style={{ color:'var(--text-muted)', fontSize:11 }}>—</span>

  return (
    <div title={bars.map(b => b.label).join('  |  ')}
      style={{ position:'relative', width:100, height:7, borderRadius:4, background:'var(--border)', overflow:'hidden', flexShrink:0 }}>
      {bars.map((b, i) => {
        const leftPct  = Math.max(0, ((b.inH - DAY_START) / SPAN) * 100)
        const widthPct = b.outH ? Math.max(1, ((b.outH - b.inH) / SPAN) * 100) : 2
        return (
          <div key={i} style={{
            position:'absolute', left:`${leftPct}%`,
            width:`${Math.min(widthPct, 100 - leftPct)}%`,
            height:'100%', background: b.done ? '#16a34a' : '#f59e0b', borderRadius:4,
          }} />
        )
      })}
    </div>
  )
}

function calcDuration(inTime, outTime) {
  if (!inTime || !outTime) return null
  const [ih, im] = inTime.split(':').map(Number)
  const [oh, om] = outTime.split(':').map(Number)
  const mins = (oh * 60 + om) - (ih * 60 + im)
  if (mins <= 0) return null
  const h = Math.floor(mins / 60), m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function TimeInput({ id, value, onChange }) {
  return (
    <input
      id={id}
      type="time"
      className="form-input"
      value={value}
      onChange={e => onChange(e.target.value)}
      style={{ height:36, fontSize:13, fontFamily:'monospace' }}
    />
  )
}

export default function Attendance() {
  const { user } = useAuth()
  const perms = usePermissions()
  const canManageTeam = perms.isAdmin || perms.isHR || perms.isManager || perms.isCEO || perms.canViewAllAttendance
  const canApproveWFH = perms.canApproveWFH
  const toast   = useToast()
  const confirm = useConfirm()

  // ── Active tab ────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState('log')

  // ── Org office hours (for timings display) ────────────────────────────────
  const [orgOfficeStart, setOrgOfficeStart] = useState('09:00')
  const [myShift, setMyShift] = useState(null)   // today's plan from the shift engine; null = none / office hours
  const [orgOfficeEnd,   setOrgOfficeEnd]   = useState('18:00')

  // ── Today tab state ───────────────────────────────────────────────────────
  const [now,         setNow]         = useState(new Date())
  const [attendance,  setAttendance]  = useState([])
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState(null)
  const [checkedIn,   setCheckedIn]   = useState(false)
  const [checkInTime, setCheckInTime] = useState(null)
  const [actionMsg,   setActionMsg]   = useState(null)
  const [acting,      setActing]      = useState(false)

  // ── Geofence map state ────────────────────────────────────────────────────
  const [activeFence,  setActiveFence]  = useState(null)
  const [myGps,        setMyGps]        = useState(null)   // { lat, lng }
  const [gpsLoading,   setGpsLoading]   = useState(false)
  const [gpsError,     setGpsError]     = useState(null)

  // ── Team tab filter state ─────────────────────────────────────────────────
  const _td = new Date()
  const [teamView,       setTeamView]       = useState('today')   // 'today' | 'week' | 'month'
  const [teamYear,       setTeamYear]       = useState(_td.getFullYear())
  const [teamMonth,      setTeamMonth]      = useState(_td.getMonth() + 1)
  const [teamWeekOffset, setTeamWeekOffset] = useState(0)          // 0 = current week
  const [teamMember,     setTeamMember]     = useState('')          // '' = all
  const [teamStatus,     setTeamStatus]     = useState('')          // today view: '' | present | late | leave | absent
  const [showTeamMap,    setShowTeamMap]    = useState(false)
  const [teamMonthData,  setTeamMonthData]  = useState(null)        // { users, records, days_in_month }
  const [teamMonthLoading, setTeamMonthLoading] = useState(false)
  const [teamMonthError,   setTeamMonthError]   = useState(false)

  // ── My Attendance tab state ───────────────────────────────────────────────
  const todayDate = new Date()
  const [attYear,    setAttYear]    = useState(todayDate.getFullYear())
  const [attMonth,   setAttMonth]   = useState(todayDate.getMonth() + 1)
  const [myAtt,      setMyAtt]      = useState([])
  const [attLoading, setAttLoading] = useState(false)
  const [attError,   setAttError]   = useState(false)

  // ── Requests tab state ────────────────────────────────────────────────────
  const [regs,       setRegs]       = useState([])
  const [regsLoading,setRegsLoading]= useState(false)
  const [regsError,  setRegsError]  = useState(false)
  const [regActingId, setRegActingId] = useState(null)

  // ── WFH state ─────────────────────────────────────────────────────────────
  const [wfhList,     setWfhList]    = useState([])
  const [wfhLoading,  setWfhLoading] = useState(false)
  const [showWfhForm, setShowWfhForm]= useState(false)
  const [wfhDate,     setWfhDate]    = useState(todayISO())
  const [wfhReason,   setWfhReason]  = useState('')
  const [wfhActing,   setWfhActing]  = useState(false)
  const [wfhMsg,      setWfhMsg]     = useState(null)
  const [wfhDone,     setWfhDone]    = useState(false)
  const [wfhError,    setWfhError]   = useState(false)
  const [wfhActingId, setWfhActingId] = useState(null)
  const wfhCloseTimer = useRef(null)
  useEffect(() => () => clearTimeout(wfhCloseTimer.current), [])

  // ── Regularize modal ──────────────────────────────────────────────────────
  const [regModal,   setRegModal]   = useState(null)
  const [regForm,    setRegForm]    = useState({ requested_in:'', requested_out:'', reason:'' })
  const [regErr,     setRegErr]     = useState('')
  const [regSaving,  setRegSaving]  = useState(false)

  // ── Direct edit modal ─────────────────────────────────────────────────────
  const [directEdit, setDirectEdit] = useState(null)
  const [deSaving,   setDeSaving]   = useState(false)

  // ── History modal ─────────────────────────────────────────────────────────
  const [showHistory, setShowHistory] = useState(false)

  // ── Clock tick ────────────────────────────────────────────────────────────
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  // ── Load today attendance ─────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const r = await getAttendance('today')
      const records = r.data || []
      setAttendance(records)
      const mine = records.find(a => a.user_id === user?.id)
      const sessions = mine?.sessions || []
      if (sessions.length > 0) {
        const last = sessions[sessions.length - 1]
        if (!last.out) { setCheckedIn(true); setCheckInTime(last.in) }
        else           { setCheckedIn(false); setCheckInTime(null) }
      } else if (mine?.check_in_time && !mine?.check_out_time) {
        setCheckedIn(true); setCheckInTime(mine.check_in_time)
      } else {
        setCheckedIn(false); setCheckInTime(null)
      }
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load attendance.')
    } finally { setLoading(false) }
  }, [user?.id])

  useEffect(() => { load() }, [load])

  // ── Today's shift (hidden when the employee just follows office hours) ────
  useEffect(() => {
    getMySchedule()
      .then(r => { const t = r.data?.today; setMyShift(t && t.source !== 'default' ? t : null) })
      .catch(() => setMyShift(null))
  }, [])

  // ── Load org settings (office hours) ──────────────────────────────────────
  useEffect(() => {
    getOrgSettings()
      .then(r => {
        setOrgOfficeStart(r.data?.office_start_time || '09:00')
        setOrgOfficeEnd(r.data?.office_end_time     || '18:00')
      })
      .catch(() => {})
  }, [])

  // ── Load active geofence ──────────────────────────────────────────────────
  useEffect(() => {
    if (activeTab !== 'team') return
    getActiveFence()
      .then(r => setActiveFence(r.data || null))
      .catch(() => setActiveFence(null))
  }, [activeTab])

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) { setGpsError('Location is not supported by this browser.'); return }
    setGpsLoading(true); setGpsError(null)
    navigator.geolocation.getCurrentPosition(
      pos => { setMyGps({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setGpsLoading(false) },
      err => {
        setGpsLoading(false)
        setGpsError(err?.code === 1
          ? 'Location permission denied. Allow location access in your browser settings to verify your position.'
          : "Couldn't get your location. Please try again.")
      },
      { timeout: 8000 }
    )
  }, [])

  // ── Load team monthly attendance ──────────────────────────────────────────
  const loadTeamMonthly = useCallback(async (year, month) => {
    setTeamMonthLoading(true); setTeamMonthError(false)
    try {
      const r = await getTeamMonthly(year, month)
      setTeamMonthData(r.data || null)
    } catch (_) { setTeamMonthData(null); setTeamMonthError(true) }
    finally { setTeamMonthLoading(false) }
  }, [])

  // A week can span two months: load each month it touches and merge them
  const loadTeamWeek = useCallback(async (offset) => {
    const dates = weekDatesFor(offset)
    const months = [...new Set([dates[0], dates[6]].map(ds => ds.slice(0, 7)))]
    setTeamMonthLoading(true); setTeamMonthError(false)
    try {
      const parts = await Promise.all(months.map(ym => getTeamMonthly(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))))
      const users = new Map(), records = {}
      parts.forEach(r => {
        const d = r.data || {}
        ;(d.users || []).forEach(u => users.set(u.id, u))
        Object.entries(d.records || {}).forEach(([uid, days]) => { records[uid] = { ...(records[uid] || {}), ...days } })
      })
      setTeamMonthData({ users: [...users.values()], records })
    } catch (_) { setTeamMonthData(null); setTeamMonthError(true) }
    finally { setTeamMonthLoading(false) }
  }, [])

  const reloadTeamGrid = useCallback(() => {
    if (teamView === 'week') loadTeamWeek(teamWeekOffset)
    else loadTeamMonthly(teamYear, teamMonth)
  }, [teamView, teamWeekOffset, teamYear, teamMonth, loadTeamWeek, loadTeamMonthly])

  useEffect(() => {
    if (activeTab === 'team' && (teamView === 'week' || teamView === 'month')) reloadTeamGrid()
  }, [activeTab, teamView, reloadTeamGrid])

  // ── Load my monthly attendance ────────────────────────────────────────────
  const loadMyAtt = useCallback(async (year, month) => {
    setAttLoading(true); setAttError(false)
    try {
      const r = await getMyAttendance(year, month)
      setMyAtt(r.data || [])
    } catch (_) { setMyAtt([]); setAttError(true) }
    finally { setAttLoading(false) }
  }, [])

  useEffect(() => {
    if (activeTab === 'log' || activeTab === 'calendar') loadMyAtt(attYear, attMonth)
  }, [activeTab, attYear, attMonth, loadMyAtt])

  // ── Load regularizations ──────────────────────────────────────────────────
  const loadRegs = useCallback(async () => {
    setRegsLoading(true); setRegsError(false)
    try {
      const r = await getRegularizations()
      setRegs(r.data || [])
    } catch (_) { setRegs([]); setRegsError(true) }
    finally { setRegsLoading(false) }
  }, [])

  useEffect(() => {
    if (activeTab === 'requests' || activeTab === 'log') loadRegs()
  }, [activeTab, loadRegs])

  // ── Load WFH requests ─────────────────────────────────────────────────────
  const loadWFH = useCallback(async () => {
    setWfhLoading(true); setWfhError(false)
    try {
      const r = await listWFH()
      setWfhList(r.data || [])
    } catch (_) { setWfhList([]); setWfhError(true) }
    finally { setWfhLoading(false) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab === 'requests') loadWFH()
  }, [activeTab, loadWFH])

  // ── WFH submit ────────────────────────────────────────────────────────────
  const closeWfhForm = () => {
    clearTimeout(wfhCloseTimer.current)
    setShowWfhForm(false); setWfhMsg(null); setWfhDone(false)
  }

  const handleWFHSubmit = async () => {
    if (!wfhDate) { toast.warning('Please pick a date for your WFH request.'); return }
    if (wfhActing || wfhDone) return
    setWfhActing(true); setWfhMsg(null)
    try {
      await requestWFH(wfhDate, wfhReason)
      setWfhDone(true)
      setWfhMsg({ ok:true, text:'WFH request submitted successfully!' })
      setWfhReason('')
      wfhCloseTimer.current = setTimeout(() => { closeWfhForm(); loadWFH() }, 1600)
    } catch(e) {
      setWfhMsg({ ok:false, text: e?.response?.data?.message || 'Failed to submit.' })
    } finally { setWfhActing(false) }
  }

  const handleWFHCancel = async (id) => {
    if (wfhActingId) return
    if (!(await confirm({ title:'Cancel WFH request?', message:'This work-from-home request will be withdrawn.', confirmLabel:'Cancel request', danger:true }))) return
    setWfhActingId(id)
    try { await cancelWFH(id); loadWFH() }
    catch (_) { /* error toast shown by API client */ }
    finally { setWfhActingId(null) }
  }

  const handleWFHReview = async (id, status) => {
    if (wfhActingId) return
    if (status === 'rejected' && !(await confirm({ title:'Reject WFH request?', message:'The employee will be notified that their request was rejected.', confirmLabel:'Reject', danger:true }))) return
    setWfhActingId(id)
    try { await reviewWFH(id, status, ''); loadWFH() }
    catch (_) { /* error toast shown by API client */ }
    finally { setWfhActingId(null) }
  }

  // ── Check-in / Check-out ──────────────────────────────────────────────────
  const handleAction = async () => {
    if (!user?.id || acting) return
    setActing(true); setActionMsg(null)
    try {
      if (checkedIn) {
        const r = await checkOut(user.id)
        setCheckedIn(false)
        setActionMsg({ type:'success', text:`Checked out at ${formatTime12(r.data.check_out_time)} · ${r.data.hours_worked}h logged` })
      } else {
        let lat = null, lon = null
        try {
          if (navigator.geolocation) {
            const pos = await new Promise((res, rej) =>
              navigator.geolocation.getCurrentPosition(res, rej, { timeout: 6000 })
            )
            lat = pos.coords.latitude
            lon = pos.coords.longitude
            setMyGps({ lat, lng: lon })
          }
        } catch (geoErr) {
          if (geoErr?.code === 1) toast.warning('Location permission denied, so checking in without GPS verification.')
        }
        const r = await checkIn(user.id, lat ? 'GPS Location' : 'Office', lat, lon)
        setCheckedIn(true); setCheckInTime(r.data.check_in_time)
        setActionMsg({ type:'success', text:`Checked in at ${formatTime12(r.data.check_in_time)}${lat ? ' · GPS verified' : ''}` })
      }
      document.dispatchEvent(new CustomEvent('slick:attendance-changed'))
      await load()
    } catch (_) {
      // API client already shows an error toast
    } finally { setActing(false) }
  }

  // ── Regularize handlers ───────────────────────────────────────────────────
  const openRegModal = (rec) => {
    setRegModal(rec)
    setRegForm({ requested_in: rec.check_in_time || '', requested_out: rec.check_out_time || '', reason: '' })
    setRegErr('')
  }

  const handleSubmitReg = async () => {
    if (regSaving) return
    if (!regForm.reason.trim()) { setRegErr('Please provide a reason'); return }
    setRegSaving(true); setRegErr('')
    try {
      await submitRegularize({
        attendance_id: regModal.id,
        date: regModal.date,
        requested_in:  regForm.requested_in  || null,
        requested_out: regForm.requested_out || null,
        reason: regForm.reason,
      })
      setRegModal(null)
      loadMyAtt(attYear, attMonth)
    } catch(e) { const d = e?.response?.data; setRegErr(d?.message || (typeof d?.detail === 'string' ? d.detail : '') || 'Submit failed') }
    finally { setRegSaving(false) }
  }

  const handleReview = async (id, status) => {
    if (regActingId) return
    if (status === 'rejected' && !(await confirm({ title:'Reject regularization?', message:'The attendance correction request will be rejected.', confirmLabel:'Reject', danger:true }))) return
    setRegActingId(id)
    try {
      await reviewRegularize(id, status, '')
      loadRegs()
      loadMyAtt(attYear, attMonth)
    } catch (_) { /* error toast shown by API client */ }
    finally { setRegActingId(null) }
  }

  const handleDirectSave = async () => {
    if (!directEdit || deSaving) return
    setDeSaving(true)
    try {
      await directUpdateAttendance({
        user_id: directEdit.user_id,
        date: directEdit.date,
        check_in_time:  directEdit.check_in_time  || null,
        check_out_time: directEdit.check_out_time || null,
      })
      setDirectEdit(null)
      loadMyAtt(attYear, attMonth)
      loadRegs()
      toast.success('Attendance updated')
    } catch (_) { /* error toast shown by API client */ }
    finally { setDeSaving(false) }
  }

  // ── Derived values ────────────────────────────────────────────────────────
  const timeStr  = now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', hour12:true })
  const dateStr  = now.toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' })
  const present  = attendance.filter(a => a.status === 'present' || a.status === 'late').length
  const late     = attendance.filter(a => a.status === 'late').length
  const onLeave  = attendance.filter(a => a.status === 'leave').length
  const avgHrs   = (() => { const w = attendance.filter(a => a.hours_worked > 0); return w.length ? (w.reduce((s,a) => s + a.hours_worked, 0) / w.length).toFixed(1) : 0 })()

  const totalPresent = myAtt.filter(a => a.status === 'present' || a.status === 'late').length
  const totalAbsent  = myAtt.filter(a => a.status === 'absent').length
  const totalLate    = myAtt.filter(a => a.status === 'late').length
  const totalHours   = myAtt.reduce((s, a) => s + (a.hours_worked || 0), 0)
  const totalHrsStr  = `${Math.floor(totalHours)}h ${Math.round((totalHours % 1) * 60)}m`

  const pendingTeamRegs = regs.filter(r => r.status === 'pending' && !r.is_own)
  const myRegs          = regs.filter(r => r.is_own)
  const myWFH           = wfhList.filter(r => r.is_own || r.user_id === user?.id)
  const teamWFHAll      = canApproveWFH ? wfhList.filter(r => !r.is_own && r.user_id !== user?.id) : []
  const teamWFHPending  = teamWFHAll.filter(r => r.status === 'pending')
  const pendingBadge    = pendingTeamRegs.length + teamWFHPending.length

  // ── Keka-style stats ──────────────────────────────────────────────────────
  const todayMine       = attendance.find(a => a.user_id === user?.id)
  const todaySessions   = todayMine?.sessions || []
  const toMins          = t => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const effMins         = ss => ss.reduce((s, x) => x.out ? s + Math.max(0, toMins(x.out) - toMins(x.in)) : s, 0)
  const spanMins        = ss => { if (!ss.length) return 0; const e = ss[ss.length-1].out || now.toTimeString().slice(0,5); return Math.max(0, toMins(e) - toMins(ss[0].in)) }
  const fmtM            = m => { const h = Math.floor(m/60), mn = m%60; return h > 0 ? `${h}h ${mn}m` : `${mn}m` }

  // My monthly stats
  const myPresentDays   = myAtt.filter(a => a.status === 'present' || a.status === 'late').length
  const myLateDays      = myAtt.filter(a => a.status === 'late').length
  const myOnTime        = myPresentDays > 0 ? Math.round(((myPresentDays - myLateDays) / myPresentDays) * 100) : 0
  const myTotalH        = myAtt.reduce((s,a) => s+(a.hours_worked||0), 0)
  const myAvgH          = myPresentDays > 0 ? myTotalH / myPresentDays : 0
  const myAvgHStr       = myAvgH > 0 ? `${Math.floor(myAvgH)}h ${Math.round((myAvgH%1)*60)}m` : '—'

  // Team today stats
  const teamPresent     = attendance.filter(a => a.status === 'present' || a.status === 'late')
  const teamLate        = attendance.filter(a => a.status === 'late')
  const teamOnTime      = teamPresent.length > 0 ? Math.round(((teamPresent.length - teamLate.length) / teamPresent.length) * 100) : 0
  const teamAvgH        = teamPresent.length > 0 ? teamPresent.reduce((s,a)=>s+(a.hours_worked||0),0)/teamPresent.length : 0
  const teamAvgHStr     = teamAvgH > 0 ? `${Math.floor(teamAvgH)}h ${Math.round((teamAvgH%1)*60)}m` : '—'

  // Today's session info for Timings panel
  const todayEffMins    = effMins(todaySessions)
  const todaySpanMins   = spanMins(todaySessions)
  const todayBreakMins  = Math.max(0, todaySpanMins - todayEffMins)
  const firstIn         = todaySessions[0]?.in || null
  const lastOut         = todaySessions.length > 0 ? (todaySessions[todaySessions.length-1].out || null) : null

  // Days-of-week highlighting
  const DOW_LABELS = ['M','T','W','T','F','S','S']
  const todayDow   = (now.getDay() + 6) % 7   // Mon=0..Sun=6

  const closeRegModal   = useCallback(() => setRegModal(null), [])
  const closeDirectEdit = useCallback(() => setDirectEdit(null), [])
  useEscape(!!regModal, closeRegModal)
  useEscape(!!directEdit, closeDirectEdit)

  // ── Keka-style timeline bar for a day ───────────────────────────────────
  function DayTimeline({ sessions, checkInTime: ci, checkOutTime: co }) {
    const DAY_START = 7, DAY_END = 20, SPAN = DAY_END - DAY_START
    const parseH = t => { if (!t) return null; const [h,m] = t.split(':').map(Number); return h+m/60 }
    const bars = sessions && sessions.length > 0
      ? sessions.map(s => ({ inH: parseH(s.in) ?? DAY_START, outH: s.out ? parseH(s.out) : null, done: !!s.out }))
      : ci ? [{ inH: parseH(ci) ?? DAY_START, outH: co ? parseH(co) : null, done: !!co }] : []
    if (!bars.length) return <span style={{ color:'var(--text-muted)', fontSize:11 }}>—</span>
    return (
      <div style={{ position:'relative', width:120, height:8, borderRadius:4, background:'var(--border)', overflow:'hidden' }}>
        {bars.map((b, i) => {
          const lp = Math.max(0, ((b.inH - DAY_START) / SPAN) * 100)
          const wp = b.outH ? Math.max(1, ((b.outH - b.inH) / SPAN) * 100) : 3
          return <div key={i} style={{ position:'absolute', left:`${lp}%`, width:`${Math.min(wp, 100-lp)}%`, height:'100%', background: b.done ? '#0d9488' : '#fbbf24', borderRadius:4 }} />
        })}
      </div>
    )
  }

  return (
    <div>
      <div className="page-content">

        {/* ══════════════ KEKA-STYLE 3-COLUMN HERO ══════════════ */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:16, marginBottom:24 }}>

          {/* ── Col 1: Attendance Stats ── */}
          <div className="card" style={{ padding:20 }}>
            <div style={{ fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', color:'var(--text-muted)', marginBottom:16 }}>Attendance Stats</div>
            <div style={{ display:'flex', justifyContent:'space-between', marginBottom:8, paddingBottom:8, borderBottom:'1px solid var(--border)' }}>
              <div style={{ fontSize:11, color:'var(--text-muted)' }} />
              <div style={{ display:'flex', gap:24 }}>
                <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', textAlign:'center' }}>AVG HRS / DAY</div>
                <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', textAlign:'center' }}>ON TIME ARRIVAL</div>
              </div>
            </div>
            {/* Me row */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:34, height:34, borderRadius:'50%', background:'#fef3c7', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:18, color:'#f59e0b' }}>person</span>
                </div>
                <span style={{ fontWeight:600, fontSize:13 }}>Me</span>
              </div>
              <div style={{ display:'flex', gap:24 }}>
                <div style={{ textAlign:'center', minWidth:70 }}>
                  <div style={{ fontWeight:700, fontSize:18, color:'var(--text-primary)' }}>{attLoading ? '—' : myAvgHStr}</div>
                </div>
                <div style={{ textAlign:'center', minWidth:70 }}>
                  <div style={{ fontWeight:700, fontSize:18, color:'var(--text-primary)' }}>{attLoading ? '—' : `${myOnTime}%`}</div>
                </div>
              </div>
            </div>
            {/* My Team row */}
            {canManageTeam && (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ width:34, height:34, borderRadius:'50%', background:'#e0f2fe', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:18, color:'#0284c7' }}>groups</span>
                  </div>
                  <span style={{ fontWeight:600, fontSize:13 }}>My Team</span>
                </div>
                <div style={{ display:'flex', gap:24 }}>
                  <div style={{ textAlign:'center', minWidth:70 }}>
                    <div style={{ fontWeight:700, fontSize:18, color:'var(--text-primary)' }}>{loading ? '—' : teamAvgHStr}</div>
                  </div>
                  <div style={{ textAlign:'center', minWidth:70 }}>
                    <div style={{ fontWeight:700, fontSize:18, color:'var(--text-primary)' }}>{loading ? '—' : `${teamOnTime}%`}</div>
                  </div>
                </div>
              </div>
            )}
            {/* Today quick stats */}
            <div style={{ marginTop:16, display:'flex', gap:8 }}>
              {[
                { label:'Present', val:loading?'—':present, color:'#059669', bg:'#d1fae5' },
                { label:'Late',    val:loading?'—':late,    color:'#d97706', bg:'#fef3c7' },
                { label:'Leave',   val:loading?'—':onLeave, color:'#7c3aed', bg:'#ede9fe' },
              ].map(c => (
                <div key={c.label} style={{ flex:1, textAlign:'center', background:c.bg, borderRadius:8, padding:'8px 4px' }}>
                  <div style={{ fontWeight:800, fontSize:16, color:c.color }}>{c.val}</div>
                  <div style={{ fontSize:10, color:c.color, fontWeight:600, opacity:0.75 }}>{c.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* ── Col 2: Timings ── */}
          <div className="card" style={{ padding:20 }}>
            <div style={{ fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', color:'var(--text-muted)', marginBottom:14 }}>Timings</div>
            {myShift && (
              <div role="status" style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'4px 10px', borderRadius:999, marginBottom:12, fontSize:12, fontWeight:600,
                background: myShift.holiday || myShift.is_off ? 'var(--surface-3, #f1f5f9)' : `${myShift.color || '#5b58e8'}1f`,
                color: myShift.holiday || myShift.is_off ? 'var(--text-secondary)' : (myShift.color || '#5b58e8') }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>{myShift.holiday ? 'celebration' : myShift.is_off ? 'weekend' : 'schedule'}</span>
                {myShift.holiday && !myShift.shift_id ? `Holiday: ${myShift.holiday}`
                  : myShift.is_off ? 'Off today'
                  : `Your shift today: ${myShift.shift_name} · ${formatTime12(myShift.start_time)} – ${formatTime12(myShift.end_time)}${myShift.overnight ? ' (next day)' : ''}`}
              </div>
            )}
            {/* Day-of-week pills */}
            <div style={{ display:'flex', gap:6, marginBottom:16 }}>
              {DOW_LABELS.map((d, i) => (
                <div key={i} style={{ width:30, height:30, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, fontWeight: i===todayDow ? 700 : 500, background: i===todayDow ? '#0d9488' : 'transparent', color: i===todayDow ? 'white' : 'var(--text-muted)', border: i===todayDow ? 'none' : '1px solid var(--border)' }}>{d}</div>
              ))}
            </div>
            {/* Timeline bar */}
            {firstIn ? (
              <div>
                <div style={{ fontSize:12, color:'var(--text-muted)', marginBottom:8 }}>
                  Today ({formatTime12(orgOfficeStart)} – {formatTime12(orgOfficeEnd)})
                </div>
                {/* Big timeline visual */}
                <div style={{ position:'relative', height:12, borderRadius:6, background:'var(--border)', marginBottom:8, overflow:'hidden' }}>
                  {todaySessions.map((s, i) => {
                    const DAY_S=7, DAY_E=20, SPAN=DAY_E-DAY_S
                    const ph = t => { if(!t) return null; const [h,m]=t.split(':').map(Number); return h+m/60 }
                    const lp = Math.max(0, ((ph(s.in)-DAY_S)/SPAN)*100)
                    const wp = s.out ? Math.max(1, ((ph(s.out)-ph(s.in))/SPAN)*100) : 3
                    return <div key={i} style={{ position:'absolute', left:`${lp}%`, width:`${Math.min(wp,100-lp)}%`, height:'100%', background: s.out?'#0d9488':'#fbbf24', borderRadius:6 }} />
                  })}
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <span style={{ fontSize:12, color:'var(--text-muted)', fontFamily:'monospace' }}>
                    Duration: {fmtM(todayEffMins)}
                  </span>
                  {todayBreakMins > 0 && (
                    <div style={{ display:'flex', alignItems:'center', gap:4, fontSize:11, color:'var(--text-muted)' }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>coffee</span>
                      {fmtM(todayBreakMins)}
                    </div>
                  )}
                </div>
                <div style={{ marginTop:10, fontSize:11, color:'var(--text-muted)', display:'flex', gap:12 }}>
                  <span>In: <strong style={{ color:'var(--success)' }}>{formatTime12(firstIn)}</strong></span>
                  {lastOut && <span>Out: <strong style={{ color:'var(--danger)' }}>{formatTime12(lastOut)}</strong></span>}
                  {!lastOut && checkedIn && <span style={{ color:'#f59e0b', fontWeight:700 }}>● Active</span>}
                </div>
              </div>
            ) : (
              <div style={{ padding:'24px 0', textAlign:'center', color:'var(--text-muted)' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:36, display:'block', marginBottom:8, opacity:0.3 }}>schedule</span>
                <div style={{ fontSize:12 }}>No check-in today</div>
                <div style={{ fontSize:11, marginTop:4, opacity:0.7 }}>Office: {formatTime12(orgOfficeStart)} – {formatTime12(orgOfficeEnd)}</div>
              </div>
            )}
          </div>

          {/* ── Col 3: Actions ── */}
          <div className="card" style={{ padding:20, display:'flex', flexDirection:'column' }}>
            <div style={{ fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', color:'var(--text-muted)', marginBottom:14 }}>Actions</div>
            {/* Digital clock */}
            <div style={{ textAlign:'center', marginBottom:16 }}>
              <div style={{ fontSize:32, fontWeight:700, fontFamily:'monospace', color:'var(--text-primary)', letterSpacing:'0.04em', lineHeight:1.1 }}>
                {now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:true })}
              </div>
              <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:4 }}>
                {now.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'long', year:'numeric' })}
              </div>
            </div>
            {/* Check in/out button */}
            <button type="button" onClick={handleAction} disabled={acting}
              style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, padding:'10px 0', background: checkedIn?'#dc2626':'#2563eb', color:'white', border:'none', borderRadius:8, fontSize:14, fontWeight:700, cursor:acting?'wait':'pointer', marginBottom:16, transition:'all .15s' }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>{acting?'hourglass_empty':checkedIn?'logout':'login'}</span>
              {acting?'Processing…':checkedIn?'Check Out':'Check In'}
            </button>
            {actionMsg && (
              <div style={{ marginBottom:10, padding:'7px 12px', borderRadius:8, background:actionMsg.type==='success'?'#d1fae5':'#fee2e2', color:actionMsg.type==='success'?'#065f46':'#991b1b', fontSize:12, fontWeight:600, display:'flex', alignItems:'center', gap:6 }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>{actionMsg.type==='success'?'check_circle':'error'}</span>
                {actionMsg.text}
              </div>
            )}
            {/* Quick links */}
            <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
              {[
                { icon:'home_work',    label:'Work From Home',   action: () => { setActiveTab('requests'); setShowWfhForm(true) } },
                { icon:'history',      label:'Session History',  action: () => setShowHistory(true) },
                { icon:'edit_calendar',label:'Regularize Attendance', action: () => setActiveTab('requests') },
              ].map(l => (
                <button type="button" key={l.label} onClick={l.action}
                  style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 10px', background:'transparent', border:'none', borderRadius:8, cursor:'pointer', textAlign:'left', color:'#2563eb', fontSize:13, fontWeight:500, transition:'background .1s' }}
                  onMouseEnter={e => e.currentTarget.style.background='var(--surface-alt)'}
                  onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'#2563eb' }}>{l.icon}</span>
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <UnderReviewCard />

        {/* ── Logs & Requests header ── */}
        <div className="req-tabs-head">
          <h2 className="req-tabs-title">Logs &amp; requests</h2>
        </div>

        {/* ── Tabs ── */}
        <div className="people-tabs" role="tablist" aria-label="Attendance sections" style={{ marginBottom:20 }}>
          {[
            { key:'log',      label:'Attendance log', icon:'list_alt' },
            { key:'calendar', label:'Calendar',       icon:'calendar_month' },
            { key:'requests', label:'Requests',       icon:'pending_actions', badge: pendingBadge },
            ...(canManageTeam ? [{ key:'team', label:'Team', icon:'groups' }] : []),
          ].map(t => (
            <button type="button" key={t.key} role="tab" aria-selected={activeTab===t.key}
              className={`people-tab ${activeTab===t.key ? 'active' : ''}`} onClick={() => setActiveTab(t.key)}>
              <span className="material-icons" aria-hidden="true">{t.icon}</span>
              {t.label}
              {t.badge > 0 && <span className="people-tab-count is-alert" aria-label={`${t.badge} pending`}>{t.badge}</span>}
            </button>
          ))}
        </div>

        {/* ══════════════════════════ TEAM TAB ══════════════════════════ */}
        {activeTab === 'team' && (() => {
          // ── Status cell helper ─────────────────────────────────────────────
          const STATUS_CELL = {
            present: { bg:'#dcfce7', color:'#15803d', label:'P', name:'Present' },
            late:    { bg:'#fef9c3', color:'#854d0e', label:'L', name:'Late' },
            leave:   { bg:'#dbeafe', color:'#1d4ed8', label:'LV', name:'On leave' },
            wfh:     { bg:'#f3e8ff', color:'#7e22ce', label:'W', name:'Work from home' },
            absent:  { bg:'#fee2e2', color:'#991b1b', label:'A', name:'Absent' },
            half_day:   { bg:'#ffedd5', color:'#c2410c', label:'½', name:'Half day' },
            weekly_off: { bg:'#f1f5f9', color:'#64748b', label:'WO', name:'Weekly off' },
            holiday:    { bg:'#ccfbf1', color:'#0f766e', label:'H', name:'Holiday' },
          }
          const statusCell = (st, who, ds) => {
            const c = STATUS_CELL[st] || { bg:'var(--surface-3)', color:'var(--text-muted)', label:'—', name:'No record' }
            return <div role="img" aria-label={`${who ? who + ', ' : ''}${ds ? ds + ': ' : ''}${c.name}`} title={c.name} style={{ width:28, height:28, borderRadius:6, background:c.bg, color:c.color, fontSize:10, fontWeight:800, display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto' }}>{c.label}</div>
          }

          // ── Week helpers ───────────────────────────────────────────────────
          const weekDates = weekDatesFor(teamWeekOffset)
          const DOW_SHORT = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

          // ── Filter team members list ───────────────────────────────────────
          const allUsers = teamMonthData?.users || []
          const visibleUsers = teamMember ? allUsers.filter(u => String(u.id) === teamMember) : allUsers

          // ── Today's filtered list ──────────────────────────────────────────
          const todayList = teamMember
            ? attendance.filter(a => String(a.user_id) === teamMember)
            : attendance

          return (
            <>
              {/* ── Toolbar: period on the left, who on the right ─────────── */}
              <div className="team-toolbar">
                <div className="team-seg" role="group" aria-label="Period">
                  {[['today','Today','today'],['week','Week','date_range'],['month','Month','calendar_month']].map(([v,label,icon]) => (
                    <button type="button" key={v} onClick={() => setTeamView(v)} aria-pressed={teamView===v}
                      className={`team-seg-btn ${teamView===v ? 'is-active' : ''}`}>
                      <span className="material-icons" aria-hidden="true">{icon}</span>{label}
                    </button>
                  ))}
                </div>

                {teamView === 'today' ? (
                  <span className="team-period">{fmtDay(todayISO())}</span>
                ) : (
                  <div className="team-period-nav">
                    <button type="button" className="device-icon-btn" aria-label={teamView === 'week' ? 'Previous week' : 'Previous month'} onClick={() => {
                      if (teamView === 'week') { setTeamWeekOffset(w => w - 1) }
                      else { const d=new Date(teamYear,teamMonth-2,1); setTeamMonth(d.getMonth()+1); setTeamYear(d.getFullYear()) }
                    }}><span className="material-icons" aria-hidden="true">chevron_left</span></button>

                    {teamView === 'week' ? (
                      <span className="team-period">
                        {new Date(weekDates[0]+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})} – {new Date(weekDates[6]+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}
                      </span>
                    ) : (
                      <>
                        <select className="people-select" aria-label="Month" value={teamMonth} onChange={e=>setTeamMonth(Number(e.target.value))}>
                          {MONTHS.map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
                        </select>
                        <select className="people-select" aria-label="Year" value={teamYear} onChange={e=>setTeamYear(Number(e.target.value))}>
                          {yearOptions(2024).map(y=><option key={y}>{y}</option>)}
                        </select>
                      </>
                    )}

                    <button type="button" className="device-icon-btn" aria-label={teamView === 'week' ? 'Next week' : 'Next month'} onClick={() => {
                      if (teamView === 'week') { setTeamWeekOffset(w => w + 1) }
                      else { const d=new Date(teamYear,teamMonth,1); setTeamMonth(d.getMonth()+1); setTeamYear(d.getFullYear()) }
                    }}><span className="material-icons" aria-hidden="true">chevron_right</span></button>
                    {teamView === 'week' && teamWeekOffset !== 0 && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTeamWeekOffset(0)}>This week</button>
                    )}
                  </div>
                )}

                <div className="team-toolbar-right">
                  <label className="team-member-filter">
                    <span className="material-icons" aria-hidden="true">person_search</span>
                    <select className="people-select" aria-label="Filter by member" value={teamMember} onChange={e=>setTeamMember(e.target.value)}>
                      <option value=''>All members</option>
                      {(teamView === 'today' ? attendance : allUsers).map(u => (
                        <option key={u.user_id||u.id} value={String(u.user_id||u.id)}>{u.user_name||u.name}</option>
                      ))}
                    </select>
                  </label>
                  {activeFence?.enabled && teamView === 'today' && (
                    <button type="button" className={`device-icon-btn ${showTeamMap ? 'is-on' : ''}`} aria-pressed={showTeamMap}
                      title={showTeamMap ? 'Hide office geofence' : 'Show office geofence'} aria-label="Office geofence map" onClick={() => setShowTeamMap(v => !v)}>
                      <span className="material-icons" aria-hidden="true">map</span>
                    </button>
                  )}
                  <button type="button" className="device-icon-btn" title="Refresh" aria-label="Refresh" onClick={() => { if(teamView==='today') load(); else reloadTeamGrid() }}>
                    <span className="material-icons" aria-hidden="true">refresh</span>
                  </button>
                </div>
              </div>

              {activeFence?.enabled && teamView === 'today' && showTeamMap && (
                <CheckInMap fence={activeFence} userLat={myGps?.lat} userLng={myGps?.lng} onLocate={locateMe} locating={gpsLoading} gpsError={gpsError} />
              )}

              {/* ── TODAY VIEW ────────────────────────────────────────────── */}
              {teamView === 'today' && (() => {
                const tiles = [
                  { key:'',        label:'Checked in', value: present, sub:'Including late',      icon:'check_circle', tone:'success' },
                  { key:'late',    label:'Late',       value: late,    sub:'After office start',  icon:'schedule',     tone:'warning' },
                  { key:'leave',   label:'On leave',   value: onLeave, sub:'Approved leave',      icon:'event_busy',   tone:'info' },
                  { key:'absent',  label:'Absent',     value: attendance.filter(a => a.status === 'absent').length, sub:'Marked absent', icon:'person_off', tone:'danger' },
                ]
                const rows = teamStatus
                  ? todayList.filter(a => teamStatus === 'present' ? (a.status === 'present' || a.status === 'late') : a.status === teamStatus)
                  : todayList
                return (
                  <>
                    <div className="team-stats">
                      {tiles.map(t => {
                        const filterKey = t.key || 'present'
                        const on = teamStatus === filterKey
                        return (
                          <button type="button" key={t.label} className={`team-stat is-${t.tone} ${on ? 'is-active' : ''}`} aria-pressed={on}
                            onClick={() => setTeamStatus(on ? '' : filterKey)} title={on ? 'Show everyone' : `Show only: ${t.label.toLowerCase()}`}>
                            <span className="team-stat-icon"><span className="material-icons" aria-hidden="true">{t.icon}</span></span>
                            <span className="team-stat-text">
                              <span className="team-stat-value">{loading ? '—' : t.value}</span>
                              <span className="team-stat-label">{t.label}</span>
                            </span>
                          </button>
                        )
                      })}
                      <div className="team-stat is-brand is-static">
                        <span className="team-stat-icon"><span className="material-icons" aria-hidden="true">timelapse</span></span>
                        <span className="team-stat-text">
                          <span className="team-stat-value">{loading ? '—' : `${avgHrs}h`}</span>
                          <span className="team-stat-label">Avg hours</span>
                        </span>
                      </div>
                    </div>

                    <div className="team-table-card">
                      <div className="team-table-head">
                        <span className="team-table-title">
                          {teamStatus ? tiles.find(t => (t.key || 'present') === teamStatus)?.label : 'Everyone today'}
                          <span className="req-count">{rows.length}</span>
                        </span>
                        {teamStatus && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTeamStatus('')}>
                            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>close</span>Clear filter
                          </button>
                        )}
                      </div>
                      {loading ? <div className="loading-spinner" style={{ padding:24 }}><div className="spinner" /></div>
                        : error ? <LoadError message={error} onRetry={load} />
                        : rows.length === 0 ? <ReqEmpty icon="event_note" text={teamStatus ? 'Nobody matches this filter.' : `No records${teamMember ? ' for this member' : ' yet today'}.`} />
                        : (
                          <div className="team-table-scroll">
                            <table className="team-table">
                              <thead><tr>
                                {['Member','Check in','Check out','Hours','Location','Status'].map(h => <th key={h} scope="col">{h}</th>)}
                              </tr></thead>
                              <tbody>
                                {rows.map(a => {
                                  const s = STATUS_MAP[a.status] || { cls:'tag-neutral', label:a.status }
                                  const isMe = a.user_id === user?.id
                                  return (
                                    <tr key={a.id} className={isMe ? 'is-me' : ''}>
                                      <td>
                                        <div className="member-cell">
                                          <div className="member-avatar" style={{ background:hashColor(a.user_name), width:32, height:32, fontSize:11 }}>{initials(a.user_name)}</div>
                                          <div style={{ minWidth:0 }}>
                                            <div className="member-name">{a.user_name}{isMe && <span className="team-you">You</span>}</div>
                                            <div className="team-sub">{a.user_department || '—'}</div>
                                          </div>
                                        </div>
                                      </td>
                                      <td className="team-mono">{formatTime12(a.check_in_time)}</td>
                                      <td className="team-mono is-muted">{a.check_out_time ? formatTime12(a.check_out_time) : a.check_in_time ? <span className="team-live">Working</span> : '—'}</td>
                                      <td className="team-mono">{a.hours_worked > 0 ? `${a.hours_worked}h` : '—'}</td>
                                      <td className="team-sub team-loc" title={a.location || ''}>{a.location || '—'}</td>
                                      <td><span className={`tag ${s.cls}`}>{s.label}</span></td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                    </div>
                  </>
                )
              })()}

              {/* ── WEEK VIEW ────────────────────────────────────────────── */}
              {teamView === 'week' && (
                <>
                  {teamMonthLoading ? <div className="loading-spinner" style={{ padding:24 }}><div className="spinner" /></div>
                  : teamMonthError ? <LoadError message="Couldn't load team attendance." onRetry={reloadTeamGrid} />
                  : !teamMonthData ? <div className="empty-state"><span className="material-icons" aria-hidden="true">groups</span><p>No data</p></div>
                  : (() => {
                    const rec = teamMonthData.records || {}
                    const rows = visibleUsers
                    const todayStr = todayISO()

                    // per-user week stats
                    const userStats = rows.map(u => {
                      const uRec = rec[String(u.id)] || {}
                      let p=0,l=0,a=0
                      weekDates.forEach(ds => {
                        const st = uRec[ds]
                        if (st==='present') p++
                        else if (st==='late') l++
                        else if (!st && ds <= todayStr && !isWeekendISO(ds)) a++
                      })
                      return { ...u, p, l, a }
                    })

                    return (
                      <div style={{ overflowX:'auto', borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)' }}>
                        <table style={{ borderCollapse:'collapse', width:'100%', fontSize:13 }}>
                          <thead>
                            <tr style={{ background:'var(--surface-alt)' }}>
                              <th style={{ padding:'10px 14px', textAlign:'left', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em', minWidth:160 }}>MEMBER</th>
                              {weekDates.map((ds, di) => {
                                const isToday = ds === todayStr
                                return (
                                  <th key={ds} style={{ padding:'8px 6px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:isToday?'var(--accent)':'#6b7280', letterSpacing:'0.06em', minWidth:52 }}>
                                    <div>{DOW_SHORT[di]}</div>
                                    <div style={{ fontSize:11, fontWeight:600, marginTop:1 }}>{new Date(ds+'T00:00:00').getDate()}</div>
                                  </th>
                                )
                              })}
                              <th style={{ padding:'10px 8px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>P</th>
                              <th style={{ padding:'10px 8px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>L</th>
                              <th style={{ padding:'10px 8px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>A</th>
                            </tr>
                          </thead>
                          <tbody>
                            {userStats.map((u, ri) => {
                              const uRec = rec[String(u.id)] || {}
                              return (
                                <tr key={u.id} style={{ borderBottom:'1px solid var(--border)', background:ri%2===0?'var(--surface)':'var(--surface-alt)' }}>
                                  <td style={{ padding:'8px 14px' }}>
                                    <div className="member-cell">
                                      <div className="member-avatar" style={{ background:hashColor(u.name), width:28, height:28, fontSize:11 }}>{initials(u.name)}</div>
                                      <div>
                                        <div className="member-name" style={{ fontSize:13 }}>{u.name}</div>
                                        {u.department && <div style={{ fontSize:10, color:'var(--text-muted)' }}>{u.department}</div>}
                                      </div>
                                    </div>
                                  </td>
                                  {weekDates.map(ds => {
                                    const isToday = ds === todayStr
                                    const isFuture = ds > todayStr
                                    const st = uRec[ds]
                                    return (
                                      <td key={ds} style={{ padding:'6px 4px', textAlign:'center', background:isToday?'var(--accent-light)':undefined }}>
                                        {isFuture || (!st && isWeekendISO(ds)) ? <div style={{ width:28, height:28, margin:'0 auto' }} /> : statusCell(st || 'absent', u.name, ds)}
                                      </td>
                                    )
                                  })}
                                  <td style={{ padding:'6px 8px', textAlign:'center', fontWeight:700, fontSize:12, color:'#15803d' }}>{u.p}</td>
                                  <td style={{ padding:'6px 8px', textAlign:'center', fontWeight:700, fontSize:12, color:'#854d0e' }}>{u.l}</td>
                                  <td style={{ padding:'6px 8px', textAlign:'center', fontWeight:700, fontSize:12, color:'#991b1b' }}>{u.a}</td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                        {/* Legend */}
                        <div style={{ display:'flex', gap:12, padding:'10px 14px', borderTop:'1px solid var(--border)', flexWrap:'wrap' }}>
                          {Object.entries(STATUS_CELL).map(([k,v])=>(
                            <div key={k} style={{ display:'flex', alignItems:'center', gap:5 }}>
                              <div style={{ width:18, height:18, borderRadius:4, background:v.bg, color:v.color, fontSize:9, fontWeight:800, display:'flex', alignItems:'center', justifyContent:'center' }}>{v.label}</div>
                              <span style={{ fontSize:11, color:'var(--text-muted)', textTransform:'capitalize' }}>{k}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })()}
                </>
              )}

              {/* ── MONTH VIEW ────────────────────────────────────────────── */}
              {teamView === 'month' && (
                <>
                  {teamMonthLoading ? <div className="loading-spinner" style={{ padding:24 }}><div className="spinner" /></div>
                  : teamMonthError ? <LoadError message="Couldn't load team attendance." onRetry={reloadTeamGrid} />
                  : !teamMonthData ? <div className="empty-state"><span className="material-icons" aria-hidden="true">groups</span><p>No data</p></div>
                  : (() => {
                    const { days_in_month } = teamMonthData
                    const rec = teamMonthData.records || {}
                    const rows = visibleUsers
                    const todayStr = todayISO()
                    const days = Array.from({length:days_in_month}, (_,i) => {
                      const d = i + 1
                      const ds = `${teamYear}-${String(teamMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`
                      const dow = new Date(ds+'T00:00:00').getDay()
                      return { d, ds, isWknd: dow===0||dow===6 }
                    })

                    return (
                      <div style={{ overflowX:'auto', borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)' }}>
                        <table style={{ borderCollapse:'collapse', minWidth:'max-content', width:'100%', fontSize:12 }}>
                          <thead>
                            <tr style={{ background:'var(--surface-alt)' }}>
                              <th style={{ padding:'10px 14px', textAlign:'left', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em', position:'sticky', left:0, background:'var(--surface-alt)', zIndex:2, minWidth:160 }}>MEMBER</th>
                              {days.map(({d,ds,isWknd}) => (
                                <th key={ds} style={{ padding:'6px 3px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:9, color:ds===todayStr?'var(--accent)':isWknd?'#a5a8fc':'#6b7280', minWidth:28, background:'var(--surface-alt)' }}>
                                  <div>{d}</div>
                                </th>
                              ))}
                              <th style={{ padding:'10px 6px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'#15803d', minWidth:32 }}>P</th>
                              <th style={{ padding:'10px 6px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'#854d0e', minWidth:32 }}>L</th>
                              <th style={{ padding:'10px 6px', textAlign:'center', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'#991b1b', minWidth:32 }}>A</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((u, ri) => {
                              const uRec = rec[String(u.id)] || {}
                              let p=0,l=0,a=0
                              days.forEach(({ds,isWknd}) => {
                                const st=uRec[ds]
                                if(st==='present')p++
                                else if(st==='late')l++
                                else if(!st&&!isWknd&&ds<=todayStr)a++
                              })
                              return (
                                <tr key={u.id} style={{ borderBottom:'1px solid var(--border)', background:ri%2===0?'var(--surface)':'var(--surface-alt)' }}>
                                  <td style={{ padding:'7px 14px', position:'sticky', left:0, background:ri%2===0?'var(--surface)':'var(--surface-alt)', zIndex:1, borderRight:'1px solid var(--border)' }}>
                                    <div className="member-cell">
                                      <div className="member-avatar" style={{ background:hashColor(u.name), width:26, height:26, fontSize:10 }}>{initials(u.name)}</div>
                                      <div>
                                        <div className="member-name" style={{ fontSize:12 }}>{u.name}</div>
                                        {u.department && <div style={{ fontSize:10, color:'var(--text-muted)' }}>{u.department}</div>}
                                      </div>
                                    </div>
                                  </td>
                                  {days.map(({ds,isWknd,d}) => {
                                    const isFuture = ds > todayStr
                                    const isToday = ds === todayStr
                                    const st = uRec[ds]
                                    return (
                                      <td key={ds} style={{ padding:'4px 2px', textAlign:'center', background:isToday?'var(--accent-light)':isWknd?'#f5f3ff':undefined }}>
                                        {isFuture ? null : statusCell(st || (isWknd?null:'absent'), u.name, ds)}
                                      </td>
                                    )
                                  })}
                                  <td style={{ padding:'6px', textAlign:'center', fontWeight:700, color:'#15803d' }}>{p}</td>
                                  <td style={{ padding:'6px', textAlign:'center', fontWeight:700, color:'#854d0e' }}>{l}</td>
                                  <td style={{ padding:'6px', textAlign:'center', fontWeight:700, color:'#991b1b' }}>{a}</td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                        {/* Legend */}
                        <div style={{ display:'flex', gap:12, padding:'10px 14px', borderTop:'1px solid var(--border)', flexWrap:'wrap' }}>
                          {Object.entries(STATUS_CELL).map(([k,v])=>(
                            <div key={k} style={{ display:'flex', alignItems:'center', gap:5 }}>
                              <div style={{ width:18, height:18, borderRadius:4, background:v.bg, color:v.color, fontSize:9, fontWeight:800, display:'flex', alignItems:'center', justifyContent:'center' }}>{v.label}</div>
                              <span style={{ fontSize:11, color:'var(--text-muted)', textTransform:'capitalize' }}>{k}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })()}
                </>
              )}
            </>
          )
        })()}

        {/* ═══════════════════════════ ATTENDANCE LOG TAB ═══════════════════════════ */}
        {activeTab === 'log' && (
          <div>
            {/* Period selector */}
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:16, flexWrap:'wrap' }}>
              <span style={{ fontWeight:600, fontSize:13, color:'var(--text-primary)' }}>{MONTHS[attMonth-1]} {attYear}</span>
              <div style={{ display:'flex', gap:4, marginLeft:'auto', alignItems:'center' }}>
                {(() => {
                  const now2 = new Date()
                  const months = []
                  for (let i = 0; i < 6; i++) {
                    const d = new Date(now2.getFullYear(), now2.getMonth() - i, 1)
                    months.push({ m:d.getMonth()+1, y:d.getFullYear(), label:d.toLocaleString('en-US',{month:'short'}).toUpperCase() })
                  }
                  return months.map(({m,y,label}) => (
                    <button type="button" key={`${y}-${m}`} onClick={() => { setAttMonth(m); setAttYear(y) }} aria-pressed={attMonth===m&&attYear===y} aria-label={`${MONTHS[m-1]} ${y}`}
                      style={{ padding:'5px 10px', borderRadius:8, border:'1px solid var(--border)', fontSize:12, fontWeight:700, background:attMonth===m&&attYear===y?'var(--accent)':'transparent', color:attMonth===m&&attYear===y?'white':'var(--text-muted)', cursor:'pointer' }}>
                      {label}
                    </button>
                  ))
                })()}
                <select className="people-select" aria-label="Year" value={attYear} onChange={e => setAttYear(Number(e.target.value))} style={{ height:32, fontSize:12 }}>
                  {yearOptions(2024).map(y => <option key={y}>{y}</option>)}
                </select>
                <button type="button" className="icon-btn" aria-label="Refresh" onClick={() => loadMyAtt(attYear, attMonth)} style={{ width:32, height:32 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>refresh</span>
                </button>
              </div>
            </div>

            {/* Keka-style attendance table */}
            {attLoading ? (
              <div className="loading-spinner" style={{ padding:'24px 0' }}><div className="spinner" /></div>
            ) : attError ? (
              <LoadError message="Couldn't load your attendance records." onRetry={() => loadMyAtt(attYear, attMonth)} />
            ) : myAtt.length === 0 ? (
              <div className="empty-state" style={{ padding:'28px 0' }}>
                <span className="material-icons" aria-hidden="true">event_busy</span>
                <p>No attendance records for {MONTHS[attMonth-1]} {attYear}</p>
              </div>
            ) : (
              <div style={{ overflowX:'auto', borderRadius:12, border:'1px solid var(--border)', marginBottom:24, background:'var(--surface)' }}>
                <table style={{ borderCollapse:'collapse', width:'100%', fontSize:13 }}>
                  <thead>
                    <tr style={{ background:'var(--surface-alt)' }}>
                      {['DATE','ATTENDANCE VISUAL','EFFECTIVE HOURS','BREAK TAKEN','GROSS HOURS','ARRIVAL','LOG'].map(h => (
                        <th key={h} style={{ padding:'10px 14px', textAlign:'left', borderBottom:'1px solid var(--border)', fontWeight:700, fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em', whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {myAtt.map((a, i) => {
                      const ss = a.sessions?.length ? a.sessions : (a.check_in_time ? [{in:a.check_in_time, out:a.check_out_time||null}] : [])
                      const effM = effMins(ss)
                      const spanM = spanMins(ss)
                      const breakM = Math.max(0, spanM - effM)
                      const needsReg = !a.check_in_time || (!a.check_out_time && !ss.find(s=>!s.out))
                      const dateObj = new Date(a.date + 'T00:00:00')
                      const dayStr = dateObj.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' })

                      let arrivalNode = null
                      if (a.check_in_time) {
                        const ciM = toMins(a.check_in_time)
                        const startM = toMins(orgOfficeStart)
                        if (ciM > startM) {
                          const diffM = ciM - startM
                          const dH = Math.floor(diffM/60), dMin = diffM%60
                          const lateStr = `${dH}:${String(dMin).padStart(2,'0')}:00 late`
                          arrivalNode = <span style={{ fontSize:11, color:'#f59e0b', fontWeight:600 }}>{lateStr}</span>
                        } else {
                          arrivalNode = <span className="material-icons" style={{ fontSize:16, color:'#059669' }} role="img" aria-label="On time">check</span>
                        }
                      }

                      return (
                        <tr key={a.id || a.date} style={{ borderBottom:'1px solid var(--border)', background:i%2===0?'var(--surface)':'var(--surface-alt)' }}>
                          <td style={{ padding:'10px 14px', whiteSpace:'nowrap', fontWeight:600, fontSize:13 }}>{dayStr}</td>
                          <td style={{ padding:'10px 14px' }}>
                            {(() => {
                              const DAY_S=7, DAY_E=20, SPAN=DAY_E-DAY_S
                              const ph = t => { if(!t) return null; const [h,m]=t.split(':').map(Number); return h+m/60 }
                              const bars = ss.length ? ss : []
                              return (
                                <div style={{ position:'relative', width:120, height:8, borderRadius:4, background:'var(--border)', overflow:'hidden' }}>
                                  {bars.map((s,bi) => {
                                    const lp = Math.max(0,((ph(s.in)-DAY_S)/SPAN)*100)
                                    const wp = s.out ? Math.max(1,((ph(s.out)-ph(s.in))/SPAN)*100) : 3
                                    return <div key={bi} style={{ position:'absolute', left:`${lp}%`, width:`${Math.min(wp,100-lp)}%`, height:'100%', background:s.out?'#0d9488':'#fbbf24', borderRadius:4 }} />
                                  })}
                                </div>
                              )
                            })()}
                          </td>
                          <td style={{ padding:'10px 14px' }}>
                            {effM > 0 ? (
                              <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                                <div style={{ width:8, height:8, borderRadius:'50%', background:'#0d9488', flexShrink:0 }} />
                                <span style={{ fontWeight:600, fontSize:13 }}>{fmtM(effM)}</span>
                              </div>
                            ) : <span style={{ color:'var(--text-muted)', fontSize:12 }}>—</span>}
                          </td>
                          <td style={{ padding:'10px 14px', fontSize:13, color:'var(--text-muted)' }}>{breakM > 0 ? fmtM(breakM) : '—'}</td>
                          <td style={{ padding:'10px 14px', fontSize:13, color:'var(--text-secondary)' }}>
                            {spanM > 0 ? <>{fmtM(spanM)}{spanM > effM && <span style={{ fontSize:11, color:'var(--text-muted)' }}> +</span>}</> : '—'}
                          </td>
                          <td style={{ padding:'10px 14px' }}>{arrivalNode || <span style={{ color:'var(--text-muted)', fontSize:12 }}>—</span>}</td>
                          <td style={{ padding:'10px 14px' }}>
                            {needsReg ? (
                              a.reg_pending
                                ? <span className="material-icons" style={{ fontSize:18, color:'#f59e0b' }} title="Pending" role="img" aria-label="Regularization pending">hourglass_top</span>
                                : <button type="button" onClick={() => openRegModal(a)} aria-label={`Regularize attendance for ${dayStr}`} style={{ background:'none', border:'none', cursor:'pointer', display:'flex', alignItems:'center', gap:4, color:'var(--accent)', fontSize:11, fontWeight:600, padding:0 }}>
                                    <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>warning</span>Fix
                                  </button>
                            ) : (
                              <span className="material-icons" style={{ fontSize:18, color:'#059669' }} title="Complete" role="img" aria-label="Complete">check_circle</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════ CALENDAR TAB ═══════════════════════════ */}
        {activeTab === 'calendar' && (() => {
          const cyear  = attYear, cmonth = attMonth - 1
          const daysInM = new Date(cyear, cmonth+1, 0).getDate()
          const firstDow = new Date(cyear, cmonth, 1).getDay()
          const startOff = (firstDow + 6) % 7
          const todayStr = todayISO()
          const recMap = {}; myAtt.forEach(r => { recMap[r.date] = r })
          const cells = []
          for (let i = 0; i < startOff; i++) cells.push(null)
          for (let d = 1; d <= daysInM; d++) {
            const ds = `${cyear}-${String(cmonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
            cells.push({ day:d, dateStr:ds, dow:(startOff+d-1)%7 })
          }
          return (
            <div style={{ marginBottom:24 }}>
              <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:16 }}>
                <button type="button" aria-label="Previous month" onClick={() => { const d=new Date(attYear,attMonth-2,1); setAttMonth(d.getMonth()+1); setAttYear(d.getFullYear()) }} className="icon-btn"><span className="material-icons" aria-hidden="true">chevron_left</span></button>
                <span style={{ fontWeight:700, fontSize:15 }}>{MONTHS[attMonth-1]} {attYear}</span>
                <button type="button" aria-label="Next month" onClick={() => { const d=new Date(attYear,attMonth,1); setAttMonth(d.getMonth()+1); setAttYear(d.getFullYear()) }} className="icon-btn"><span className="material-icons" aria-hidden="true">chevron_right</span></button>
                <select className="people-select" aria-label="Year" value={attYear} onChange={e=>setAttYear(Number(e.target.value))} style={{ height:32,fontSize:12,marginLeft:'auto' }}>{yearOptions(2024).map(y=><option key={y}>{y}</option>)}</select>
              </div>
              {attLoading ? <div className="loading-spinner"><div className="spinner" /></div> : attError ? <LoadError message="Couldn't load your attendance records." onRetry={() => loadMyAtt(attYear, attMonth)} /> : (
                <>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:3, marginBottom:6 }}>
                    {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div key={d} style={{ textAlign:'center', fontSize:10, fontWeight:700, color:'var(--text-muted)', padding:'4px 0' }}>{d}</div>)}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:4 }}>
                    {cells.map((cell,i) => {
                      if (!cell) return <div key={`p${i}`} />
                      const rec = recMap[cell.dateStr]
                      const ss = rec?.sessions?.length ? rec.sessions : (rec?.check_in_time ? [{in:rec.check_in_time,out:rec.check_out_time}] : [])
                      const eM = effMins(ss)
                      const isWknd=cell.dow>=5, hasWork=ss.length>0, isToday=cell.dateStr===todayStr
                      let bg='var(--surface-alt)', dotClr='transparent', textClr='var(--text-muted)'
                      if (isWknd&&!hasWork){bg='#f0f0ff';textClr='#a5a8fc'}
                      else if(hasWork){
                        if(eM>=360){bg='#f0fdf4';dotClr='#22c55e';textClr='#15803d'}
                        else if(eM>=180){bg='#fffbeb';dotClr='#f59e0b';textClr='#92400e'}
                        else{bg='#fff5f5';dotClr='#ef4444';textClr='#b91c1c'}
                      }
                      return (
                        <div key={cell.dateStr} style={{ background:bg, borderRadius:10, padding:'8px 6px', textAlign:'center', border:isToday?'2px solid var(--accent)':'1px solid var(--border)', minHeight:70, display:'flex', flexDirection:'column', alignItems:'center', gap:3 }}>
                          <span style={{ fontSize:13, fontWeight:isToday?800:600, color:isToday?'var(--accent)':textClr }}>{cell.day}</span>
                          {hasWork ? (<><div style={{ width:'70%', height:16, background:'rgba(0,0,0,0.06)', borderRadius:3, overflow:'hidden', position:'relative' }}><div style={{ position:'absolute', bottom:0, left:0, right:0, height:`${Math.min(100,(eM/480)*100)}%`, background:dotClr, borderRadius:3 }} /></div><span style={{ fontSize:9, fontWeight:700, color:textClr }}>{Math.floor(eM/60)}h{eM%60>0?`${eM%60}m`:''}</span></>) : isWknd?<span style={{ fontSize:9, color:'#a5a8fc', marginTop:6 }}>OFF</span>:null}
                        </div>
                      )
                    })}
                  </div>
                  <div style={{ display:'flex', gap:14, marginTop:12, justifyContent:'center' }}>
                    {[['#22c55e','≥6h'],['#f59e0b','3–6h'],['#ef4444','<3h'],['#a5a8fc','Weekend']].map(([c,l])=>(<div key={l} style={{ display:'flex', alignItems:'center', gap:4 }}><div style={{ width:8, height:8, borderRadius:2, background:c }} /><span style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600 }}>{l}</span></div>))}
                  </div>
                </>
              )}
            </div>
          )
        })()}

        {/* ═════════════════════════════ REQUESTS TAB ═════════════════════════════ */}
        {activeTab === 'requests' && (
          <div className="req-page">
            {regsLoading ? (
              <div className="loading-spinner" style={{ padding:'24px 0' }}><div className="spinner" /></div>
            ) : (
              <>
                {/* Approvals come first: they are the only items on this page that someone is waiting on */}
                {(canManageTeam || canApproveWFH) && (
                  <section className="req-section" aria-labelledby="req-action-title">
                    <div className="req-section-head">
                      <div>
                        <h3 id="req-action-title" className="req-section-title">
                          Needs your action
                          {(pendingTeamRegs.length + teamWFHPending.length) > 0 && (
                            <span className="req-count is-alert">{pendingTeamRegs.length + teamWFHPending.length}</span>
                          )}
                        </h3>
                        <p className="req-section-sub">Requests from your team waiting for approval</p>
                      </div>
                    </div>

                    <div className="req-columns">
                      {canManageTeam && (
                        <div className="req-panel">
                          <div className="req-panel-head">
                            <span className="req-panel-icon is-brand"><span className="material-icons" aria-hidden="true">edit_calendar</span></span>
                            <span className="req-panel-title">Time corrections</span>
                            <span className="req-count">{pendingTeamRegs.length}</span>
                          </div>
                          {regsError ? (
                            <LoadError message="Couldn't load team requests." onRetry={loadRegs} />
                          ) : pendingTeamRegs.length === 0 ? (
                            <ReqEmpty icon="task_alt" text="All caught up. No corrections to review." />
                          ) : (
                            <ul className="req-list">
                              {pendingTeamRegs.map(r => (
                                <li key={r.id} className="req-card is-pending">
                                  <div className="req-person">
                                    <span className="req-avatar" style={{ background:hashColor(r.user_name) }} aria-hidden="true">{initials(r.user_name)}</span>
                                    <div className="req-person-text">
                                      <div className="req-name">{r.user_name}</div>
                                      <div className="req-meta">{fmtDay(r.date)}</div>
                                    </div>
                                    <ReqStatus status="pending" />
                                  </div>
                                  <div className="req-times">
                                    <div><span>Check-in</span><strong>{formatTime12(r.requested_in)}</strong></div>
                                    <span className="material-icons" aria-hidden="true">arrow_forward</span>
                                    <div><span>Check-out</span><strong>{formatTime12(r.requested_out)}</strong></div>
                                  </div>
                                  {r.reason && <p className="req-reason"><span>Reason</span>{r.reason}</p>}
                                  <div className="req-actions">
                                    <button type="button" className="btn btn-primary btn-sm" disabled={!!regActingId} onClick={() => handleReview(r.id, 'approved')}
                                      aria-label={`Approve correction for ${r.user_name} on ${fmtDay(r.date)}`}>
                                      <span className="material-icons" aria-hidden="true">check</span>{regActingId === r.id ? 'Working…' : 'Approve'}
                                    </button>
                                    <button type="button" className="btn btn-secondary btn-sm req-btn-reject" disabled={!!regActingId} onClick={() => handleReview(r.id, 'rejected')}
                                      aria-label={`Reject correction for ${r.user_name} on ${fmtDay(r.date)}`}>
                                      <span className="material-icons" aria-hidden="true">close</span>Reject
                                    </button>
                                    <button type="button" className="device-icon-btn" title="Edit times before approving" aria-label={`Edit times for ${r.user_name}`}
                                      onClick={() => setDirectEdit({ user_id: r.user_id, user_name: r.user_name, date: r.date, check_in_time: r.requested_in || '', check_out_time: r.requested_out || '' })}>
                                      <span className="material-icons" aria-hidden="true">edit</span>
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {canApproveWFH && (
                        <div className="req-panel">
                          <div className="req-panel-head">
                            <span className="req-panel-icon is-info"><span className="material-icons" aria-hidden="true">home_work</span></span>
                            <span className="req-panel-title">Work from home</span>
                            <span className="req-count">{teamWFHPending.length}</span>
                          </div>
                          {wfhLoading ? (
                            <div style={{ padding:'12px', textAlign:'center' }}><div className="spinner" /></div>
                          ) : wfhError ? (
                            <LoadError message="Couldn't load team WFH requests." onRetry={loadWFH} />
                          ) : teamWFHPending.length === 0 ? (
                            <ReqEmpty icon="task_alt" text="All caught up. No WFH requests to review." />
                          ) : (
                            <ul className="req-list">
                              {teamWFHPending.map(r => (
                                <li key={r.id} className="req-card is-pending">
                                  <div className="req-person">
                                    <span className="req-avatar" style={{ background:hashColor(r.user_name) }} aria-hidden="true">{initials(r.user_name)}</span>
                                    <div className="req-person-text">
                                      <div className="req-name">{r.user_name}</div>
                                      <div className="req-meta">
                                        {fmtDay(r.date)}
                                        {r.created_at && <> · requested {new Date(r.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short' })}</>}
                                      </div>
                                    </div>
                                    <ReqStatus status="pending" />
                                  </div>
                                  {r.reason && <p className="req-reason"><span>Reason</span>{r.reason}</p>}
                                  <div className="req-actions">
                                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleWFHReview(r.id, 'approved')} disabled={!!wfhActingId}
                                      aria-label={`Approve WFH for ${r.user_name} on ${fmtDay(r.date)}`}>
                                      <span className="material-icons" aria-hidden="true">check</span>{wfhActingId === r.id ? 'Working…' : 'Approve'}
                                    </button>
                                    <button type="button" className="btn btn-secondary btn-sm req-btn-reject" onClick={() => handleWFHReview(r.id, 'rejected')} disabled={!!wfhActingId}
                                      aria-label={`Reject WFH for ${r.user_name} on ${fmtDay(r.date)}`}>
                                      <span className="material-icons" aria-hidden="true">close</span>Reject
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Own requests: corrections and WFH side by side */}
                <section className="req-section" aria-labelledby="req-mine-title">
                  <div className="req-section-head">
                    <div>
                      <h3 id="req-mine-title" className="req-section-title">My requests</h3>
                      <p className="req-section-sub">Time corrections and work-from-home days you've asked for</p>
                    </div>
                    <div className="req-section-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('log')}
                      title="Pick the day in your attendance log and choose Regularize">
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>edit_calendar</span>
                      Correct a day
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      aria-expanded={showWfhForm}
                      onClick={() => { if (showWfhForm) closeWfhForm(); else { setShowWfhForm(true); setWfhMsg(null) } }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>{showWfhForm ? 'close' : 'add'}</span>
                      {showWfhForm ? 'Close form' : 'Request WFH'}
                    </button>
                    </div>
                  </div>

                  {showWfhForm && (
                    <div className="req-form">
                      <div className="req-form-title">
                        <span className="material-icons" aria-hidden="true">home_work</span>
                        New work-from-home request
                      </div>
                      <div className="req-form-grid">
                        <div className="form-group" style={{ margin:0 }}>
                          <label className="form-label" htmlFor="wfh-date">Date</label>
                          <input id="wfh-date" type="date" className="form-input" value={wfhDate}
                            min={todayISO()}
                            onChange={e => setWfhDate(e.target.value)} />
                        </div>
                        <div className="form-group" style={{ margin:0 }}>
                          <label className="form-label" htmlFor="wfh-reason">Reason (optional)</label>
                          <input id="wfh-reason" type="text" className="form-input" value={wfhReason}
                            placeholder="e.g. Personal work, health reason…"
                            onChange={e => setWfhReason(e.target.value)} />
                        </div>
                      </div>
                      {wfhMsg && (
                        <div role={wfhMsg.ok ? 'status' : 'alert'} className={`req-form-msg ${wfhMsg.ok ? 'is-ok' : 'is-err'}`}>
                          {wfhMsg.text}
                        </div>
                      )}
                      <div className="req-form-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={closeWfhForm}>
                          {wfhDone ? 'Close' : 'Cancel'}
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={handleWFHSubmit} disabled={wfhActing || wfhDone}>
                          {wfhActing ? 'Submitting…' : wfhDone ? 'Submitted' : 'Submit request'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="req-columns">
                    <div className="req-panel">
                      <div className="req-panel-head">
                        <span className="req-panel-icon is-brand"><span className="material-icons" aria-hidden="true">edit_calendar</span></span>
                        <span className="req-panel-title">Time corrections</span>
                        <span className="req-count">{myRegs.length}</span>
                      </div>
                      {regsError ? (
                        <LoadError message="Couldn't load regularization requests." onRetry={loadRegs} />
                      ) : myRegs.length === 0 ? (
                        <ReqEmpty icon="edit_calendar" text="No corrections yet. Use Regularize on a day in your log to fix a missed punch." />
                      ) : (
                        <ul className="req-list">
                          {myRegs.map(r => (
                            <li key={r.id} className={`req-row is-${r.status}`}>
                              <div className="req-row-main">
                                <div className="req-row-top">
                                  <span className="req-name">{fmtDay(r.date)}</span>
                                  <ReqStatus status={r.status} />
                                </div>
                                <div className="req-meta">
                                  {formatTime12(r.requested_in)} – {formatTime12(r.requested_out)}
                                  {r.reason && <> · {r.reason}</>}
                                </div>
                                {r.review_note && (
                                  <div className="req-note"><span>{r.status === 'rejected' ? 'Reason' : 'Note'}:</span> {r.review_note}</div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="req-panel">
                      <div className="req-panel-head">
                        <span className="req-panel-icon is-info"><span className="material-icons" aria-hidden="true">home_work</span></span>
                        <span className="req-panel-title">Work from home</span>
                        <span className="req-count">{myWFH.length}</span>
                      </div>
                      {wfhLoading ? (
                        <div style={{ padding:'12px', textAlign:'center' }}><div className="spinner" /></div>
                      ) : wfhError ? (
                        <LoadError message="Couldn't load WFH requests." onRetry={loadWFH} />
                      ) : myWFH.length === 0 ? (
                        <ReqEmpty icon="home_work" text="No WFH requests yet. Use Request WFH to ask for a remote day." />
                      ) : (
                        <ul className="req-list">
                          {myWFH.map(r => (
                            <li key={r.id} className={`req-row is-${r.status}`}>
                              <div className="req-row-main">
                                <div className="req-row-top">
                                  <span className="req-name">{fmtDay(r.date)}</span>
                                  <ReqStatus status={r.status} />
                                </div>
                                <div className="req-meta">{r.reason || 'No reason given'}</div>
                                {r.review_note && (
                                  <div className="req-note"><span>{r.status === 'rejected' ? 'Reason' : 'Note'}:</span> {r.review_note}</div>
                                )}
                              </div>
                              {r.status === 'pending' && (
                                <button type="button" className="btn btn-secondary btn-sm req-btn-reject" onClick={() => handleWFHCancel(r.id)} disabled={!!wfhActingId}
                                  aria-label={`Cancel WFH request for ${fmtDay(r.date)}`}>
                                  {wfhActingId === r.id ? 'Cancelling…' : 'Cancel'}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </section>

                {/* Decided team WFH requests, for reference */}
                {canApproveWFH && !wfhLoading && !wfhError && teamWFHAll.length > teamWFHPending.length && (
                  <section className="req-section" aria-labelledby="req-history-title">
                    <div className="req-section-head">
                      <div>
                        <h3 id="req-history-title" className="req-section-title">Team WFH history</h3>
                        <p className="req-section-sub">Requests you or other approvers have already decided</p>
                      </div>
                    </div>
                    <div className="req-panel">
                      <ul className="req-list">
                        {teamWFHAll.filter(r => r.status !== 'pending').map(r => (
                          <li key={r.id} className={`req-row is-${r.status}`}>
                            <span className="req-avatar is-sm" style={{ background:hashColor(r.user_name) }} aria-hidden="true">{initials(r.user_name)}</span>
                            <div className="req-row-main">
                              <div className="req-row-top">
                                <span className="req-name">{r.user_name}</span>
                                <ReqStatus status={r.status} />
                              </div>
                              <div className="req-meta">{fmtDay(r.date)}{r.reason && <> · {r.reason}</>}</div>
                              {r.review_note && <div className="req-note"><span>Note:</span> {r.review_note}</div>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ── Session History Modal ── */}
      {showHistory && (
        <SessionHistoryModal
          onClose={() => setShowHistory(false)}
          todaySessions={attendance.find(a => a.user_id === user?.id)?.sessions || []}
        />
      )}

      {/* ── Regularize drawer ── */}
      {regModal && (
        <div className="drawer-overlay" onClick={e => e.target === e.currentTarget && setRegModal(null)}>
          <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="reg-drawer-title">
            <div className="drawer-header">
              <div className="drawer-title-section">
                <div className="drawer-section-label">Attendance Correction</div>
                <div className="drawer-title" id="reg-drawer-title">Regularize Attendance</div>
              </div>
              <button type="button" onClick={() => setRegModal(null)} aria-label="Close" style={{ width:34, height:34, borderRadius:8, border:'none', background:'var(--surface-alt)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
              </button>
            </div>
            <div className="drawer-body">
              {/* Date context banner */}
              <div style={{ marginBottom:20, padding:'14px 16px', background:'linear-gradient(135deg,#f8f0ff,#f0f4ff)', border:'1px solid #e5d9f7', borderRadius:12 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
                  <div style={{ width:32, height:32, borderRadius:8, background:'rgba(52,49,204,0.1)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)' }}>event</span>
                  </div>
                  <span style={{ fontWeight:700, fontSize:15, color:'var(--accent)' }}>{regModal.date}</span>
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                  {[
                    { label:'Current Check-in', value:regModal.check_in_time, color:'#16a34a', icon:'login' },
                    { label:'Current Check-out', value:regModal.check_out_time, color:'#dc2626', icon:'logout' },
                  ].map(f => (
                    <div key={f.label} style={{ background:'var(--surface)', borderRadius:8, padding:'10px 12px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:4, marginBottom:3 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:12, color:f.color }}>{f.icon}</span>
                        <span style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em' }}>{f.label}</span>
                      </div>
                      <div style={{ fontFamily:'monospace', fontWeight:700, fontSize:14, color: f.value ? f.color : '#ef4444' }}>
                        {f.value ? formatTime12(f.value) : <span style={{ display:'inline-flex', alignItems:'center', gap:3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>warning</span>Missing</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ fontSize:12, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>
                Requested Times
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:16 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="reg-in" style={{ display:'flex', alignItems:'center', gap:4 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:'#16a34a' }}>login</span>Check-in Time
                  </label>
                  <TimeInput id="reg-in" value={regForm.requested_in} onChange={v => setRegForm(f => ({ ...f, requested_in: v }))} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="reg-out" style={{ display:'flex', alignItems:'center', gap:4 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:'#dc2626' }}>logout</span>Check-out Time
                  </label>
                  <TimeInput id="reg-out" value={regForm.requested_out} onChange={v => setRegForm(f => ({ ...f, requested_out: v }))} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reg-reason" style={{ display:'flex', justifyContent:'space-between' }}>
                  <span>Reason *</span>
                  <span style={{ fontSize:11, color:'var(--text-muted)', fontWeight:400 }}>{regForm.reason.length}/200</span>
                </label>
                <textarea
                  id="reg-reason"
                  className="form-input"
                  style={{ minHeight:100, resize:'vertical', fontSize:13, lineHeight:1.6 }}
                  maxLength={200}
                  placeholder="Explain why you're requesting this correction…"
                  value={regForm.reason}
                  onChange={e => setRegForm(f => ({ ...f, reason: e.target.value }))}
                />
              </div>

              {regErr && (
                <div role="alert" style={{ display:'flex', alignItems:'center', gap:6, color:'var(--danger)', fontSize:13, padding:'8px 12px', background:'var(--danger-bg)', borderRadius:8 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>error_outline</span>{regErr}
                </div>
              )}
            </div>
            <div className="drawer-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setRegModal(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleSubmitReg} disabled={regSaving}>
                {regSaving ? 'Submitting…' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Direct edit modal ── */}
      {directEdit && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setDirectEdit(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="direct-edit-title" style={{ maxWidth:380 }}>
            <div className="modal-header">
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span className="material-icons" aria-hidden="true" style={{ color:'var(--accent)' }}>manage_accounts</span>
                <h3 id="direct-edit-title" style={{ margin:0 }}>Direct Edit — {directEdit.user_name}</h3>
              </div>
              <button type="button" className="modal-close" onClick={() => setDirectEdit(null)} aria-label="Close"><span className="material-icons" aria-hidden="true">close</span></button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom:16, padding:'12px 14px', background:'linear-gradient(135deg,#f0f7ff,#eef8f2)', border:'1px solid #d0e8ff', borderRadius:10 }}>
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color:'#2563eb' }}>event</span>
                  <span style={{ fontWeight:700, fontSize:14, color:'#2563eb' }}>{directEdit.date}</span>
                  <span style={{ fontSize:12, color:'var(--text-muted)', marginLeft:4 }}>· {directEdit.user_name}</span>
                </div>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="de-in" style={{ display:'flex', alignItems:'center', gap:4 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:'#16a34a' }}>login</span>Check-in Time
                  </label>
                  <TimeInput id="de-in" value={directEdit.check_in_time} onChange={v => setDirectEdit(d => ({ ...d, check_in_time: v }))} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="de-out" style={{ display:'flex', alignItems:'center', gap:4 }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize:13, color:'#dc2626' }}>logout</span>Check-out Time
                  </label>
                  <TimeInput id="de-out" value={directEdit.check_out_time} onChange={v => setDirectEdit(d => ({ ...d, check_out_time: v }))} />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setDirectEdit(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleDirectSave} disabled={deSaving}>
                {deSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
