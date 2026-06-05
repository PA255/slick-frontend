import React, { useState, useEffect, useCallback } from 'react'
import { getAttendance, checkIn, checkOut } from '../api/client'
import { useAuth } from '../context/AuthContext'

function initials(name) {
  return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U'
}
function hashColor(name) {
  const colors = ['#0078d4','#107c41','#8764b8','#d13438','#835c00','#004e8c','#038387']
  let h = 0
  for (let c of (name||'')) h = (h*31 + c.charCodeAt(0)) % colors.length
  return colors[h]
}

const STATUS_MAP = {
  present: { cls:'tag-success',  label:'Present' },
  late:    { cls:'tag-warning',  label:'Late' },
  absent:  { cls:'tag-danger',   label:'Absent' },
  leave:   { cls:'tag-info',     label:'On Leave' },
}

export default function Attendance() {
  const { user } = useAuth()
  const [now,          setNow]          = useState(new Date())
  const [attendance,   setAttendance]   = useState([])
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [checkedIn,    setCheckedIn]    = useState(false)
  const [checkInTime,  setCheckInTime]  = useState(null)
  const [actionMsg,    setActionMsg]    = useState(null)  // success/error message
  const [acting,       setActing]       = useState(false)

  // Live clock
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const r = await getAttendance('today')
      const records = r.data || []
      setAttendance(records)
      const mine = records.find(a => a.user_id === user?.id)
      if (mine?.check_in_time && !mine?.check_out_time) {
        setCheckedIn(true)
        setCheckInTime(mine.check_in_time)
      } else {
        setCheckedIn(false)
        setCheckInTime(null)
      }
    } catch (e) {
      setError(e?.response?.data?.detail || 'Failed to load attendance.')
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => { load() }, [load])

  const handleAction = async () => {
    if (!user?.id || acting) return
    setActing(true); setActionMsg(null)
    try {
      if (checkedIn) {
        const r = await checkOut(user.id)
        setCheckedIn(false)
        setActionMsg({ type:'success', text:`Checked out at ${r.data.check_out_time} · ${r.data.hours_worked}h logged` })
      } else {
        const r = await checkIn(user.id, 'Office')
        setCheckedIn(true)
        setCheckInTime(r.data.check_in_time)
        setActionMsg({ type:'success', text:`Checked in at ${r.data.check_in_time}` })
      }
      await load()
    } catch (e) {
      setActionMsg({ type:'error', text: e?.response?.data?.detail || 'Action failed.' })
    } finally {
      setActing(false)
    }
  }

  const timeStr = now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', hour12:true })
  const dateStr = now.toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' })

  const present = attendance.filter(a => a.status === 'present' || a.status === 'late').length
  const late    = attendance.filter(a => a.status === 'late').length
  const onLeave = attendance.filter(a => a.status === 'leave').length
  const avgHrs  = (() => {
    const worked = attendance.filter(a => a.hours_worked > 0)
    return worked.length ? (worked.reduce((s,a) => s + a.hours_worked, 0) / worked.length).toFixed(1) : 0
  })()

  return (
    <div>
      {/* Cmd bar */}
      <div className="cmd-bar">
        <button className="cmd-btn" onClick={load}>
          <span className="material-icons">refresh</span> Refresh
        </button>
        <div className="cmd-separator" />
        <button className="cmd-btn">
          <span className="material-icons">download</span> Export
        </button>
        <span style={{ marginLeft:'auto', fontSize:12, color:'var(--text-muted)' }}>
          {loading ? 'Loading…' : `${attendance.length} records today`}
        </span>
      </div>

      <div className="page-content">

        {/* Hero */}
        <div className="attendance-hero">
          <div className="attendance-hero-left">
            <div className="attendance-hero-time">{timeStr}</div>
            <div className="attendance-hero-date">{dateStr}</div>
            <div className="attendance-hero-status">
              <div className="status-chip">
                <div className="status-dot" style={{ background: checkedIn ? '#4ade80' : '#fbbf24' }} />
                {checkedIn ? `Checked in at ${checkInTime}` : 'Not checked in yet'}
              </div>
            </div>
            {actionMsg && (
              <div style={{
                marginTop: 10, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6,
                background: actionMsg.type === 'success' ? 'rgba(74,222,128,0.2)' : 'rgba(239,68,68,0.2)',
                padding: '4px 12px', borderRadius: 20,
              }}>
                <span className="material-icons" style={{ fontSize: 13 }}>
                  {actionMsg.type === 'success' ? 'check_circle' : 'error'}
                </span>
                {actionMsg.text}
              </div>
            )}
          </div>

          <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:10 }}>
            <button
              onClick={handleAction}
              disabled={acting}
              style={{
                background: checkedIn ? 'rgba(239,68,68,0.9)' : 'white',
                color: checkedIn ? 'white' : '#0078d4',
                border: checkedIn ? 'none' : 'none',
                borderRadius: 6, padding: '12px 24px',
                fontSize: 14, fontWeight: 700,
                cursor: acting ? 'wait' : 'pointer',
                display: 'flex', alignItems: 'center', gap: 8,
                boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                transition: 'all .15s',
              }}
            >
              <span className="material-icons">{acting ? 'hourglass_empty' : checkedIn ? 'logout' : 'login'}</span>
              {acting ? 'Processing…' : checkedIn ? 'Check Out' : 'Check In'}
            </button>
            <div style={{ opacity:0.75, fontSize:12 }}>
              📍 Office · {user?.name || 'User'}
            </div>
          </div>
        </div>

        {/* Stat cards */}
        <div className="kpi-grid" style={{ marginBottom:20 }}>
          <div className="kpi-card success">
            <div className="kpi-icon success"><span className="material-icons">check_circle</span></div>
            <div className="kpi-value">{loading ? '—' : present}</div>
            <div className="kpi-label">Present Today</div>
            <div className="kpi-sub">Including late check-ins</div>
          </div>
          <div className="kpi-card warning">
            <div className="kpi-icon warning"><span className="material-icons">watch_later</span></div>
            <div className="kpi-value">{loading ? '—' : late}</div>
            <div className="kpi-label">Late Check-ins</div>
            <div className="kpi-sub">After 10:00 AM</div>
          </div>
          <div className="kpi-card accent">
            <div className="kpi-icon accent"><span className="material-icons">event_busy</span></div>
            <div className="kpi-value">{loading ? '—' : onLeave}</div>
            <div className="kpi-label">On Leave</div>
            <div className="kpi-sub">Approved leave today</div>
          </div>
          <div className="kpi-card success">
            <div className="kpi-icon success"><span className="material-icons">access_time</span></div>
            <div className="kpi-value">{loading ? '—' : `${avgHrs}h`}</div>
            <div className="kpi-label">Avg Hours</div>
            <div className="kpi-sub">Members who checked in</div>
          </div>
        </div>

        {/* Team attendance table */}
        <div className="table-container">
          <div className="table-header">
            <span className="material-icons" style={{ color:'var(--accent)' }}>groups</span>
            <h3>Team Attendance — Today</h3>
            <button className="icon-btn" style={{ marginLeft:'auto' }} onClick={load} title="Refresh">
              <span className="material-icons">refresh</span>
            </button>
          </div>

          {loading ? (
            <div className="loading-spinner"><div className="spinner" /></div>
          ) : error ? (
            <div className="empty-state">
              <span className="material-icons">error_outline</span>
              <p>{error}</p>
              <button className="btn btn-primary" style={{ marginTop:12 }} onClick={load}>Retry</button>
            </div>
          ) : attendance.length === 0 ? (
            <div className="empty-state">
              <span className="material-icons">event_note</span>
              <p>No attendance records for today</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Department</th>
                  <th>Check In</th>
                  <th>Check Out</th>
                  <th>Hours</th>
                  <th>Location</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {attendance.map(a => {
                  const s = STATUS_MAP[a.status] || { cls:'tag-neutral', label: a.status }
                  const isMe = a.user_id === user?.id
                  return (
                    <tr key={a.id} style={{ background: isMe ? '#f0f9ff' : undefined }}>
                      <td>
                        <div className="member-cell">
                          <div className="member-avatar" style={{ background: hashColor(a.user_name), width:30, height:30, fontSize:11 }}>
                            {initials(a.user_name)}
                          </div>
                          <div>
                            <div className="member-name">
                              {a.user_name}
                              {isMe && <span style={{ marginLeft:6, fontSize:10, background:'#deeeff', color:'#0078d4', padding:'1px 6px', borderRadius:10, fontWeight:600 }}>You</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ color:'var(--text-secondary)', fontSize:12 }}>{a.user_department || '—'}</td>
                      <td style={{ fontWeight:500 }}>{a.check_in_time || '—'}</td>
                      <td style={{ color:'var(--text-muted)' }}>{a.check_out_time || '—'}</td>
                      <td>{a.hours_worked > 0 ? `${a.hours_worked}h` : '—'}</td>
                      <td style={{ fontSize:12, color:'var(--text-secondary)' }}>{a.location || '—'}</td>
                      <td><span className={`tag ${s.cls}`}>{s.label}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
