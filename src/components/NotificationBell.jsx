import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { client, getHeaders } from '../lib/axios'
import {
  markNotifRead, markAllNotifsRead, deleteNotif,
} from '../features/notifications/api'

// Background reads are silent: a polling failure shouldn't toast every 30s,
// and the panel renders its own inline error for a failed list load.
const fetchNotifications = () => client.get('/notifications',              { headers: getHeaders(), silent: true })
const fetchUnreadCount   = () => client.get('/notifications/unread-count', { headers: getHeaders(), silent: true })

const TYPE_CONFIG = {
  leave_request:        { icon: 'event_busy',    color: '#f59e0b' },
  leave_approved:       { icon: 'check_circle',  color: '#10b981' },
  leave_rejected:       { icon: 'cancel',        color: '#ef4444' },
  missed_clockout:      { icon: 'schedule',      color: '#f97316' },
  regularize_request:   { icon: 'edit_calendar', color: '#5b58e8' },
  regularize_approved:  { icon: 'task_alt',      color: '#10b981' },
  regularize_rejected:  { icon: 'cancel',        color: '#ef4444' },
}

function relTime(iso) {
  if (!iso) return ''
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000)
  if (diff < 60)   return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 172800) return 'Yesterday'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

const DEL_IDLE_OPACITY = 0.45

export default function NotificationBell() {
  const navigate       = useNavigate()
  const containerRef   = useRef(null)
  const bellRef        = useRef(null)
  const [open, setOpen]           = useState(false)
  const [notifications, setNotifs] = useState([])
  const [unread, setUnread]       = useState(0)
  const [loading, setLoading]     = useState(false)
  const [loadErr, setLoadErr]     = useState(false)
  const [busy, setBusy]           = useState(false)

  // Poll unread count every 30s while the tab is visible
  const refreshCount = useCallback(() => {
    if (document.hidden) return
    fetchUnreadCount().then(r => setUnread(r.data ?? 0)).catch(() => {})
  }, [])

  useEffect(() => {
    refreshCount()
    const id = setInterval(refreshCount, 30_000)
    const onVisible = () => { if (!document.hidden) refreshCount() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshCount])

  const loadList = useCallback(() => {
    setLoading(true)
    setLoadErr(false)
    fetchNotifications()
      .then(r => setNotifs(r.data || []))
      .catch(() => setLoadErr(true))
      .finally(() => setLoading(false))
  }, [])

  // Fetch full list when panel opens
  useEffect(() => {
    if (open) loadList()
  }, [open, loadList])

  // Close on outside click / Escape
  useEffect(() => {
    function onDoc(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
    }
    function onKey(e) {
      if (e.key === 'Escape' && open) { setOpen(false); bellRef.current?.focus() }
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleOpen = () => setOpen(v => !v)

  const handleClick = async (n) => {
    if (!n.is_read) {
      try {
        await markNotifRead(n.id)
        setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x))
        setUnread(prev => Math.max(0, prev - 1))
      } catch { /* interceptor shows the error; still follow the link */ }
    }
    setOpen(false)
    if (n.link) navigate(n.link)
  }

  const handleDelete = async (id) => {
    try {
      await deleteNotif(id)
    } catch {
      return // interceptor shows the error; keep the row
    }
    setNotifs(prev => {
      const removed = prev.find(x => x.id === id)
      if (removed && !removed.is_read) setUnread(c => Math.max(0, c - 1))
      return prev.filter(x => x.id !== id)
    })
  }

  const handleMarkAll = async () => {
    if (busy) return
    setBusy(true)
    try {
      await markAllNotifsRead()
      setNotifs(prev => prev.map(x => ({ ...x, is_read: true })))
      setUnread(0)
    } catch { /* interceptor shows the error */ }
    finally { setBusy(false) }
  }

  const bellLabel = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      {/* Bell button */}
      <button
        ref={bellRef}
        type="button"
        className="top-nav-action"
        onClick={handleOpen}
        title="Notifications"
        aria-label={bellLabel}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? 'notif-panel' : undefined}
        style={{ position: 'relative' }}
      >
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 20 }}>
          {unread > 0 ? 'notifications' : 'notifications_none'}
        </span>
        {unread > 0 && (
          <span aria-hidden="true" style={{
            position: 'absolute', top: 2, right: 2,
            minWidth: 16, height: 16, borderRadius: 8,
            background: '#ef4444', color: '#fff',
            fontSize: 10, fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '0 4px', lineHeight: 1,
            boxShadow: '0 0 0 2px var(--nav-bg, #0c0c14)',
          }}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {unread > 0 ? `${unread} unread notification${unread === 1 ? '' : 's'}` : ''}
      </span>

      {/* Dropdown panel */}
      {open && (
        <div id="notif-panel" role="region" aria-label="Notifications" style={{
          position: 'absolute', top: 'calc(100% + 10px)', right: 0,
          width: 360, maxWidth: 'calc(100vw - 24px)', maxHeight: 480,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 14,
          boxShadow: '0 12px 40px rgba(0,0,0,0.18)',
          zIndex: 2000,
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {/* Header */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '14px 16px 12px',
            borderBottom: '1px solid var(--border)',
          }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
              Notifications
              {unread > 0 && (
                <span style={{
                  marginLeft: 8, background: '#ef4444', color: '#fff',
                  borderRadius: 10, padding: '1px 7px', fontSize: 11, fontWeight: 600,
                }}>
                  {unread}<span className="sr-only"> unread</span>
                </span>
              )}
            </span>
            {unread > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                disabled={busy}
                style={{
                  fontSize: 12, color: 'var(--accent)', fontWeight: 500,
                  background: 'none', border: 'none', cursor: busy ? 'default' : 'pointer', padding: 0,
                  opacity: busy ? 0.6 : 1,
                }}
              >
                {busy ? 'Marking…' : 'Mark all read'}
              </button>
            )}
          </div>

          {/* List */}
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {loading ? (
              <div role="status" style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                Loading…
              </div>
            ) : loadErr ? (
              <div role="alert" style={{ padding: '32px 16px', textAlign: 'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 32, color: 'var(--danger)', display: 'block', marginBottom: 8 }}>
                  cloud_off
                </span>
                <div style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 12 }}>Couldn't load notifications.</div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadList}>Retry</button>
              </div>
            ) : notifications.length === 0 ? (
              <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 36, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                  notifications_none
                </span>
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No notifications yet</div>
              </div>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {notifications.map(n => {
                  const cfg = TYPE_CONFIG[n.type] || { icon: 'info', color: '#5b58e8' }
                  const restBg = n.is_read ? 'transparent' : 'rgba(91,88,232,0.06)'
                  return (
                    <li
                      key={n.id}
                      style={{
                        display: 'flex', alignItems: 'flex-start',
                        background: restBg,
                        borderBottom: '1px solid var(--border)',
                        transition: 'background .15s',
                        position: 'relative',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-2)'}
                      onMouseLeave={e => e.currentTarget.style.background = restBg}
                    >
                      <button
                        type="button"
                        onClick={() => handleClick(n)}
                        style={{
                          flex: 1, minWidth: 0, display: 'flex', gap: 12, padding: '12px 4px 12px 16px',
                          background: 'none', border: 'none', textAlign: 'left', font: 'inherit', color: 'inherit',
                          cursor: 'pointer', position: 'relative',
                        }}
                      >
                        {/* unread dot */}
                        {!n.is_read && (
                          <span aria-hidden="true" style={{
                            position: 'absolute', left: 6, top: '50%', transform: 'translateY(-50%)',
                            width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)',
                          }} />
                        )}
                        {!n.is_read && <span className="sr-only">Unread: </span>}

                        {/* icon */}
                        <span aria-hidden="true" style={{
                          width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                          background: cfg.color + '18',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <span className="material-icons" style={{ fontSize: 18, color: cfg.color }}>
                            {cfg.icon}
                          </span>
                        </span>

                        {/* text */}
                        <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
                          <span style={{
                            display: 'block',
                            fontSize: 13, fontWeight: n.is_read ? 400 : 600,
                            color: 'var(--text-primary)', lineHeight: 1.35,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                          }}>
                            {n.title}
                          </span>
                          {n.body && (
                            <span style={{
                              fontSize: 12, color: 'var(--text-muted)',
                              lineHeight: 1.4, marginTop: 2,
                              display: '-webkit-box', WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical', overflow: 'hidden',
                            }}>
                              {n.body}
                            </span>
                          )}
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                            {relTime(n.created_at)}
                          </span>
                        </span>
                      </button>

                      {/* delete — always visible at low opacity; full on hover/focus */}
                      <button
                        type="button"
                        onClick={() => handleDelete(n.id)}
                        aria-label={`Dismiss notification: ${n.title || 'notification'}`}
                        title="Dismiss"
                        style={{
                          flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer',
                          padding: 6, margin: '8px 8px 0 0', borderRadius: 6,
                          opacity: DEL_IDLE_OPACITY, transition: 'opacity .15s, color .15s',
                          color: 'var(--text-muted)',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.opacity = 1; e.currentTarget.style.color = 'var(--danger)' }}
                        onMouseLeave={e => { if (document.activeElement !== e.currentTarget) { e.currentTarget.style.opacity = DEL_IDLE_OPACITY; e.currentTarget.style.color = 'var(--text-muted)' } }}
                        onFocus={e => { e.currentTarget.style.opacity = 1; e.currentTarget.style.color = 'var(--danger)' }}
                        onBlur={e => { e.currentTarget.style.opacity = DEL_IDLE_OPACITY; e.currentTarget.style.color = 'var(--text-muted)' }}
                      >
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 15 }}>close</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
