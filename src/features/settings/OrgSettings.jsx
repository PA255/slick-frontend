import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../context/ToastContext'
import { updateOrgSettings } from './api'
import { client, getHeaders, friendlyError } from '../../lib/axios'
import { formatTime12 } from '../../lib/dates'

// Same endpoint as ./api getOrgSettings, but silent: this screen renders its own error state
const fetchOrgSettings = () => client.get('/org/settings', { headers: getHeaders(), silent: true })

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)/
function toMinutes(t) {
  const m = TIME_RE.exec(t || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
function fromMinutes(total) {
  const t = ((total % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

// Curated list of IANA timezones grouped by region
const TIMEZONE_GROUPS = [
  {
    label: 'Asia',
    zones: [
      { value: 'Asia/Kolkata',      label: 'India Standard Time (IST) — UTC+5:30' },
      { value: 'Asia/Colombo',      label: 'Sri Lanka Time — UTC+5:30' },
      { value: 'Asia/Dhaka',        label: 'Bangladesh Standard Time — UTC+6' },
      { value: 'Asia/Karachi',      label: 'Pakistan Standard Time — UTC+5' },
      { value: 'Asia/Kathmandu',    label: 'Nepal Time — UTC+5:45' },
      { value: 'Asia/Dubai',        label: 'Gulf Standard Time — UTC+4' },
      { value: 'Asia/Singapore',    label: 'Singapore Time — UTC+8' },
      { value: 'Asia/Bangkok',      label: 'Indochina Time — UTC+7' },
      { value: 'Asia/Jakarta',      label: 'Western Indonesia Time — UTC+7' },
      { value: 'Asia/Tokyo',        label: 'Japan Standard Time — UTC+9' },
      { value: 'Asia/Seoul',        label: 'Korea Standard Time — UTC+9' },
      { value: 'Asia/Shanghai',     label: 'China Standard Time — UTC+8' },
      { value: 'Asia/Riyadh',       label: 'Arabia Standard Time — UTC+3' },
      { value: 'Asia/Beirut',       label: 'Eastern European Time — UTC+2' },
      { value: 'Asia/Almaty',       label: 'Alma-Ata Time — UTC+6' },
      { value: 'Asia/Tashkent',     label: 'Uzbekistan Time — UTC+5' },
    ],
  },
  {
    label: 'Europe',
    zones: [
      { value: 'Europe/London',     label: 'Greenwich Mean Time — UTC+0' },
      { value: 'Europe/Paris',      label: 'Central European Time — UTC+1' },
      { value: 'Europe/Berlin',     label: 'Central European Time — UTC+1' },
      { value: 'Europe/Moscow',     label: 'Moscow Time — UTC+3' },
      { value: 'Europe/Istanbul',   label: 'Turkey Time — UTC+3' },
      { value: 'Europe/Zurich',     label: 'Central European Time — UTC+1' },
      { value: 'Europe/Amsterdam',  label: 'Central European Time — UTC+1' },
      { value: 'Europe/Warsaw',     label: 'Central European Time — UTC+1' },
    ],
  },
  {
    label: 'Americas',
    zones: [
      { value: 'America/New_York',      label: 'Eastern Time — UTC-5/-4' },
      { value: 'America/Chicago',       label: 'Central Time — UTC-6/-5' },
      { value: 'America/Denver',        label: 'Mountain Time — UTC-7/-6' },
      { value: 'America/Los_Angeles',   label: 'Pacific Time — UTC-8/-7' },
      { value: 'America/Anchorage',     label: 'Alaska Time — UTC-9/-8' },
      { value: 'America/Sao_Paulo',     label: 'Brasilia Time — UTC-3' },
      { value: 'America/Mexico_City',   label: 'Central Time Mexico — UTC-6/-5' },
      { value: 'America/Toronto',       label: 'Eastern Time Canada — UTC-5/-4' },
      { value: 'America/Vancouver',     label: 'Pacific Time Canada — UTC-8/-7' },
    ],
  },
  {
    label: 'Africa & Middle East',
    zones: [
      { value: 'Africa/Lagos',         label: 'West Africa Time — UTC+1' },
      { value: 'Africa/Nairobi',       label: 'East Africa Time — UTC+3' },
      { value: 'Africa/Cairo',         label: 'Eastern European Time — UTC+2' },
      { value: 'Africa/Johannesburg',  label: 'South Africa Standard Time — UTC+2' },
    ],
  },
  {
    label: 'Pacific & Australia',
    zones: [
      { value: 'Australia/Sydney',      label: 'Australian Eastern Time — UTC+10/+11' },
      { value: 'Australia/Melbourne',   label: 'Australian Eastern Time — UTC+10/+11' },
      { value: 'Australia/Brisbane',    label: 'Australian Eastern Standard Time — UTC+10' },
      { value: 'Australia/Perth',       label: 'Australian Western Time — UTC+8' },
      { value: 'Pacific/Auckland',      label: 'New Zealand Time — UTC+12/+13' },
      { value: 'UTC',                   label: 'UTC — UTC+0' },
    ],
  },
]

const ALL_ZONES = TIMEZONE_GROUPS.flatMap(g => g.zones)

function tzLabel(value) {
  return ALL_ZONES.find(z => z.value === value)?.label || value
}

export default function OrgSettings() {
  const { updateUser } = useAuth()
  const perms = usePermissions()
  const toast = useToast()
  const canEdit = perms.isAdmin || perms.isCEO

  const [settings,    setSettings]    = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [saving,      setSaving]      = useState(false)
  const [tz,          setTz]          = useState('Asia/Kolkata')
  const [search,      setSearch]      = useState('')
  const [officeStart, setOfficeStart] = useState('09:00')
  const [officeEnd,   setOfficeEnd]   = useState('18:00')
  const [graceMin,    setGraceMin]    = useState(0)
  const [savingHours, setSavingHours] = useState(false)
  const [loadErr,     setLoadErr]     = useState('')
  const [now,         setNow]         = useState(() => new Date())
  const hasSettings = useRef(false)
  const zoneRefs = useRef({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchOrgSettings()
      const data = res.data || {}
      setSettings(data)
      hasSettings.current = true
      setLoadErr('')
      setTz(data.timezone || 'Asia/Kolkata')
      setOfficeStart(data.office_start_time || '09:00')
      setOfficeEnd(data.office_end_time     || '18:00')
      setGraceMin(data.late_grace_minutes   ?? 0)
    } catch (err) {
      const msg = friendlyError(err, "Couldn't load organisation settings.")
      // Keep showing the last good settings on a failed refresh; block editing only if we never loaded
      if (hasSettings.current) toast.error(msg)
      else setLoadErr(msg)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { load() }, [load])

  // Keep "Local Time Now" current
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  const startMin = toMinutes(officeStart)
  const endMin   = toMinutes(officeEnd)
  const graceNum = Number(graceMin)
  const hoursErr =
    startMin === null ? 'Enter a valid office start time.'
    : endMin === null ? 'Enter a valid office end time.'
    : endMin <= startMin ? 'Office end time must be after the start time.'
    : (graceMin === '' || !Number.isInteger(graceNum) || graceNum < 0 || graceNum > 120) ? 'Late grace must be a whole number between 0 and 120 minutes.'
    : ''

  const handleSave = async () => {
    if (!canEdit || saving) return
    setSaving(true)
    try {
      const res = await updateOrgSettings({ timezone: tz })
      setSettings(res.data)
      updateUser({ org_timezone: tz })
      toast.success(`Timezone updated to ${tzLabel(tz)}`)
    } catch {
      // error toast from interceptor
    } finally {
      setSaving(false)
    }
  }

  const handleSaveHours = async () => {
    if (!canEdit || savingHours || hoursErr) return
    setSavingHours(true)
    try {
      const res = await updateOrgSettings({
        office_start_time:  officeStart,
        office_end_time:    officeEnd,
        late_grace_minutes: Number(graceMin),
      })
      setSettings(res.data)
      toast.success('Office hours updated')
    } catch {
      // error toast from interceptor
    } finally {
      setSavingHours(false)
    }
  }

  const filteredGroups = TIMEZONE_GROUPS.map(g => ({
    ...g,
    zones: search
      ? g.zones.filter(z => z.label.toLowerCase().includes(search.toLowerCase()) || z.value.toLowerCase().includes(search.toLowerCase()))
      : g.zones,
  })).filter(g => g.zones.length > 0)

  const isDirty = settings && tz !== settings.timezone
  const isHoursDirty = settings && (
    officeStart !== (settings.office_start_time || '09:00') ||
    officeEnd   !== (settings.office_end_time   || '18:00') ||
    Number(graceMin) !== (settings.late_grace_minutes ?? 0)
  )

  const visibleZones = filteredGroups.flatMap(g => g.zones)
  // Roving tabindex: the selected zone (or the first visible one) is the single tab stop
  const tabStop = visibleZones.some(z => z.value === tz) ? tz : visibleZones[0]?.value

  const handleZoneKey = (e, value) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (canEdit) setTz(value)
      return
    }
    const dir = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const idx = visibleZones.findIndex(z => z.value === value)
    const next = visibleZones[(idx + dir + visibleZones.length) % visibleZones.length]
    if (!next) return
    if (canEdit) setTz(next.value)
    zoneRefs.current[next.value]?.focus()
  }

  if (loading && !settings) return <div className="loading-spinner"><div className="spinner" /><p>Loading settings…</p></div>

  if (!settings) {
    return (
      <div className="page-content">
        <div className="card empty-state" role="alert" style={{ maxWidth: 720, padding: 32, textAlign: 'center' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 40, color: 'var(--danger)' }}>cloud_off</span>
          <div style={{ fontWeight: 700, fontSize: 16, margin: '8px 0 4px' }}>Couldn't load organisation settings</div>
          <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>{loadErr || 'Please try again.'}</div>
          <button className="btn btn-primary" onClick={load}>
            <span className="material-icons" aria-hidden="true">refresh</span>Retry
          </button>
        </div>
      </div>
    )
  }

  const inputStyle = { width: '100%', boxSizing: 'border-box' }

  return (
    <div className="settings-page">
      {/* ── Page header ── */}
      <header className="settings-header">
        <div>
          <p className="settings-eyebrow">Workspace</p>
          <h1 className="settings-title">Organization settings</h1>
          <p className="settings-sub">Timezone and working hours used for attendance across {settings?.name || 'your workspace'}.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>
          <span className="material-icons" aria-hidden="true">refresh</span>{loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {/* ── Organization summary ── */}
      <section className="card settings-summary" aria-label="Organization summary">
        <div className="settings-org">
          <div className="settings-org-badge" aria-hidden="true">
            <span className="material-icons">apartment</span>
          </div>
          <div>
            <div className="settings-org-name">{settings?.name || '—'}</div>
            <div className="settings-org-domain">{settings?.domain || 'No domain configured'}</div>
          </div>
        </div>
        <dl className="settings-tiles">
          <div className="settings-tile">
            <dt>Timezone</dt>
            <dd>{tzLabel(settings?.timezone || 'Asia/Kolkata')}</dd>
            <dd className="mono">{settings?.timezone || 'Asia/Kolkata'}</dd>
          </div>
          <div className="settings-tile">
            <dt>Local time now</dt>
            <dd>{now.toLocaleTimeString('en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}</dd>
            <dd className="muted">{now.toLocaleDateString('en-IN', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' })}</dd>
          </div>
          <div className="settings-tile">
            <dt>Office hours</dt>
            <dd>{formatTime12(officeStart)} – {formatTime12(officeEnd)}</dd>
            <dd className="muted">{Number.isFinite(graceNum) && graceNum > 0 ? `${graceNum} min grace before “Late”` : 'No grace period'}</dd>
          </div>
        </dl>
      </section>

      <div className="settings-grid">
        {/* ── Timezone picker ── */}
        <section className="card settings-card" aria-labelledby="tz-heading">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true"><span className="material-icons">public</span></span>
            <div>
              <h2 id="tz-heading" className="settings-card-title">Organization timezone</h2>
              <p className="settings-card-sub">Clock-in and clock-out times are recorded in this timezone. Changes apply to new records immediately.</p>
            </div>
          </div>

          {!canEdit && (
            <div className="settings-readonly" role="note">
              <span className="material-icons" aria-hidden="true">lock</span>Only Admins and CEOs can change the timezone.
            </div>
          )}

          <div className="settings-search">
            <label htmlFor="tz-search" className="sr-only">Search timezones</label>
            <span className="material-icons" aria-hidden="true">search</span>
            <input
              id="tz-search"
              type="search"
              className="form-input"
              placeholder="Search by country, city or UTC offset…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div role="radiogroup" aria-labelledby="tz-heading" aria-disabled={!canEdit || undefined} className="tz-list">
            {filteredGroups.map(group => (
              <div key={group.label} role="group" aria-label={group.label}>
                <div aria-hidden="true" className="tz-group-label">{group.label}</div>
                {group.zones.map(zone => {
                  const selected = tz === zone.value
                  return (
                    <div
                      key={zone.value}
                      ref={el => { zoneRefs.current[zone.value] = el }}
                      role="radio"
                      aria-checked={selected}
                      aria-disabled={!canEdit || undefined}
                      tabIndex={zone.value === tabStop ? 0 : -1}
                      onKeyDown={e => handleZoneKey(e, zone.value)}
                      onClick={() => canEdit && setTz(zone.value)}
                      className={`tz-option${selected ? ' is-selected' : ''}${canEdit ? '' : ' is-readonly'}`}
                    >
                      <span className="material-icons tz-radio" aria-hidden="true">
                        {selected ? 'radio_button_checked' : 'radio_button_unchecked'}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="tz-name">{zone.label}</div>
                        <div className="tz-id">{zone.value}</div>
                      </div>
                      {selected && isDirty && <span className="tag tag-info">Unsaved</span>}
                    </div>
                  )
                })}
              </div>
            ))}
            {filteredGroups.length === 0 && (
              <div className="tz-empty">No timezones match “{search}”</div>
            )}
          </div>

          <div className="settings-savebar">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="settings-savebar-label">Selected timezone</div>
              <div className="settings-savebar-value">{tzLabel(tz)}</div>
            </div>
            {canEdit ? (
              <button className="btn btn-primary" onClick={handleSave} disabled={saving || !isDirty}>
                <span className="material-icons" aria-hidden="true">{saving ? 'hourglass_top' : isDirty ? 'save' : 'check_circle'}</span>
                {saving ? 'Saving…' : isDirty ? 'Save timezone' : 'Saved'}
              </button>
            ) : (
              <span className="tag tag-neutral">Read-only</span>
            )}
          </div>
        </section>

        {/* ── Office hours ── */}
        <section className="card settings-card settings-card--sticky" aria-labelledby="hours-heading">
          <div className="settings-card-head">
            <span className="settings-card-icon" aria-hidden="true"><span className="material-icons">schedule</span></span>
            <div>
              <h2 id="hours-heading" className="settings-card-title">Office hours</h2>
              <p className="settings-card-sub">Clock-ins after the start time plus the grace period are marked <strong>Late</strong>.</p>
            </div>
          </div>

          {!canEdit && (
            <div className="settings-readonly" role="note">
              <span className="material-icons" aria-hidden="true">lock</span>Only Admins and CEOs can change office hours.
            </div>
          )}

          <div className="settings-fields">
            <div className="form-group">
              <label htmlFor="office-start" className="form-label">Start time</label>
              <input id="office-start" type="time" className="form-input" style={inputStyle}
                value={officeStart} onChange={e => setOfficeStart(e.target.value)} disabled={!canEdit} />
            </div>
            <div className="form-group">
              <label htmlFor="office-end" className="form-label">End time</label>
              <input id="office-end" type="time" className="form-input" style={inputStyle}
                aria-invalid={!!hoursErr && (endMin === null || (startMin !== null && endMin <= startMin))}
                value={officeEnd} onChange={e => setOfficeEnd(e.target.value)} disabled={!canEdit} />
            </div>
            <div className="form-group">
              <label htmlFor="office-grace" className="form-label">Late grace (minutes)</label>
              <input id="office-grace" type="number" step={1} min={0} max={120} className="form-input" style={inputStyle}
                value={graceMin} onChange={e => setGraceMin(e.target.value)}
                onBlur={() => { if (graceMin !== '' && Number.isFinite(graceNum)) setGraceMin(Math.min(120, Math.max(0, Math.round(graceNum)))) }}
                disabled={!canEdit} />
            </div>
          </div>

          {canEdit && hoursErr && (
            <div className="field-error" role="alert" style={{ marginBottom: 14 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>error_outline</span>
              {hoursErr}
            </div>
          )}

          {startMin !== null && (
            <div className="settings-rule">
              <span className="material-icons" aria-hidden="true">info</span>
              <span>
                Clock-ins after <strong>{formatTime12(officeStart)}</strong>
                {Number.isFinite(graceNum) && graceNum > 0 ? <> + {graceNum} min grace (<strong>{formatTime12(fromMinutes(startMin + Math.round(graceNum)))}</strong>)</> : ''}
                {' '}are marked <strong className="settings-late">Late</strong>.
              </span>
            </div>
          )}

          {canEdit && (
            <button
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleSaveHours}
              disabled={savingHours || !isHoursDirty || !!hoursErr}
            >
              <span className="material-icons" aria-hidden="true">{savingHours ? 'hourglass_top' : isHoursDirty ? 'save' : 'check_circle'}</span>
              {savingHours ? 'Saving…' : isHoursDirty ? 'Save office hours' : 'Saved'}
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
