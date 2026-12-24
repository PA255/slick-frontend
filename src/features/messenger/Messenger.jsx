import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useAuth } from '../../context/AuthContext'
import {
  msgGetMembers, msgGetChannels, msgCreateChannel,
  msgGetChannelMsgs, msgSendChannelMsg,
  msgGetDMs, msgGetOrCreateDM, msgGetDMMsgs, msgSendDMMsg,
  getWsUrl,
} from './api'
import { client } from '../../lib/axios'

// Mark-read is a background call (fired on every incoming message); a failure shouldn't toast
const msgMarkChannelRead = (id) => client.post(`/messenger/channels/${id}/read`, null, { silent: true })
const msgMarkDMRead      = (id) => client.post(`/messenger/dms/${id}/read`, null, { silent: true })

// ── Logo SVG ─────────────────────────────────────────────────────────────────
function SlickLogo({ size = 28 }) {
  const id = 'slm'
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={`${id}g1`} x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#c44dff" />
          <stop offset="50%" stopColor="#ff5533" />
          <stop offset="100%" stopColor="#ff9900" />
        </linearGradient>
        <linearGradient id={`${id}g2`} x1="0" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00d4ff" />
          <stop offset="50%" stopColor="#33ff99" />
          <stop offset="100%" stopColor="#aaff00" />
        </linearGradient>
      </defs>
      {/* Bottom pill */}
      <rect x="8" y="38" width="84" height="24" rx="12" fill={`url(#${id}g2)`} transform="rotate(38 50 50)" />
      {/* Top pill */}
      <rect x="8" y="38" width="84" height="24" rx="12" fill={`url(#${id}g1)`} transform="rotate(-38 50 50)" />
      {/* White gap cuts */}
      <rect x="44" y="24" width="12" height="22" rx="6" fill="white" transform="rotate(-38 50 50)" />
      <rect x="44" y="54" width="12" height="22" rx="6" fill="white" transform="rotate(38 50 50)" />
    </svg>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function initials(name) {
  if (!name) return '?'
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

const ROLE_COLORS = { admin: '#10b981', ceo: '#8b5cf6', manager: '#f59e0b', hr: '#ec4899', member: '#5b58e8' }

function Avatar({ name, avatar, size = 32, online = false, role }) {
  const color = ROLE_COLORS[role] || '#5b58e8'
  return (
    <div style={{ position: 'relative', flexShrink: 0, width: size, height: size }}>
      <div style={{
        width: size, height: size, borderRadius: '50%',
        background: avatar ? 'transparent' : color,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.36, fontWeight: 700, color: '#fff',
        overflow: 'hidden', flexShrink: 0,
      }}>
        {avatar ? <img src={avatar} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e => { e.currentTarget.style.display = 'none' }} /> : initials(name)}
      </div>
      {online !== undefined && (
        <div style={{
          position: 'absolute', bottom: 0, right: 0,
          width: size * 0.3, height: size * 0.3, borderRadius: '50%',
          background: online ? '#22c55e' : 'var(--border-strong)',
          border: '2px solid var(--surface)',
        }} />
      )}
    </div>
  )
}

function formatTime(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  if (msgDay.getTime() === today.getTime()) return timeStr
  if (today - msgDay < 86400000) return `Yesterday ${timeStr}`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + timeStr
}

function formatDateSep(dateStr) {
  const d = new Date(dateStr)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  if (msgDay.getTime() === today.getTime()) return 'Today'
  if (today - msgDay < 86400000) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

function sameDay(a, b) {
  const da = new Date(a), db = new Date(b)
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}

function groupMessages(msgs) {
  const groups = []
  for (const msg of msgs) {
    const prev = groups[groups.length - 1]
    const gap = prev && (new Date(msg.created_at) - new Date(prev.msgs[prev.msgs.length - 1].created_at)) < 5 * 60 * 1000
    if (prev && prev.sender_id === msg.sender_id && gap) {
      prev.msgs.push(msg)
    } else {
      groups.push({ sender_id: msg.sender_id, sender_name: msg.sender_name, sender_avatar: msg.sender_avatar, msgs: [msg] })
    }
  }
  return groups
}

const CHANNEL_ICONS = { public: 'tag', private: 'lock', announcement: 'campaign' }
const CHANNEL_COLORS = { public: '#5b58e8', private: '#f59e0b', announcement: '#ec4899' }

function ChannelIcon({ type, size = 14, color }) {
  return (
    <span className="material-icons" aria-hidden="true" style={{ fontSize: size, color, lineHeight: 1 }}>
      {CHANNEL_ICONS[type] || 'tag'}
    </span>
  )
}

// Shared dialog shell for the messenger modals: dialog semantics + Escape to close
function MsgDialog({ titleId, onClose, width, style, children }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 600 }} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
        background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)',
        boxShadow: '0 24px 64px rgba(0,0,0,0.24)', zIndex: 601,
        width, maxWidth: '92vw', ...style,
      }}>
        {children}
      </div>
    </>
  )
}

// ── Main Messenger ────────────────────────────────────────────────────────────
export default function Messenger() {
  const { user } = useAuth()

  // Sidebar data
  const [channels, setChannels]     = useState([])
  const [dms, setDMs]               = useState([])
  const [members, setMembers]       = useState([])
  const [onlineUsers, setOnlineUsers] = useState(new Set())

  // Selected conversation
  const [sel, setSel]               = useState(null)  // { type: 'channel'|'dm', id, name, ... }

  // Inline load errors (the client interceptor also toasts)
  const [sidebarErr, setSidebarErr] = useState(false)
  const [msgsErr, setMsgsErr]       = useState(false)

  // Messages
  const [messages, setMessages]     = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [hasMore, setHasMore]       = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  // Input
  const [input, setInput]           = useState('')
  const [sending, setSending]       = useState(false)

  // Typing
  const [typingMap, setTypingMap]   = useState({})  // key -> [{ user_id, user_name }]
  const typingTimers                = useRef({})

  // Unread
  const [unread, setUnread]         = useState({})   // 'channel_1' | 'dm_2' -> count

  // Modals
  const [newChannelOpen, setNewChannelOpen] = useState(false)
  const [dmPickerOpen, setDMPickerOpen]     = useState(false)
  const [newChName, setNewChName]           = useState('')
  const [newChDesc, setNewChDesc]           = useState('')
  const [newChType, setNewChType]           = useState('public')
  const [creatingCh, setCreatingCh]         = useState(false)
  const [dmSearch, setDMSearch]             = useState('')

  // Refs
  const wsRef          = useRef(null)
  const bottomRef      = useRef(null)
  const msgListRef     = useRef(null)
  const inputRef       = useRef(null)
  const selRef         = useRef(null)
  const handleEventRef = useRef(null)
  const wsConnected    = useRef(false)

  selRef.current = sel

  // ── Load sidebar data ──
  const loadChannels = useCallback(async () => {
    try {
      const r = await msgGetChannels()
      setChannels(r.data || [])
      const u = {}
      for (const ch of r.data || []) {
        if (ch.unread > 0) u[`channel_${ch.id}`] = ch.unread
      }
      setUnread(prev => ({ ...prev, ...u }))
      return true
    } catch (_) { return false }
  }, [])

  const loadDMs = useCallback(async () => {
    try {
      const r = await msgGetDMs()
      setDMs(r.data || [])
      const u = {}
      for (const dm of r.data || []) {
        if (dm.unread > 0) u[`dm_${dm.id}`] = dm.unread
      }
      setUnread(prev => ({ ...prev, ...u }))
      return true
    } catch (_) { return false }
  }, [])

  const loadMembers = useCallback(async () => {
    try {
      const r = await msgGetMembers()
      setMembers(r.data || [])
      const online = new Set((r.data || []).filter(m => m.online).map(m => m.id))
      setOnlineUsers(online)
      return true
    } catch (_) { return false }
  }, [])

  const loadSidebar = useCallback(async () => {
    const results = await Promise.all([loadChannels(), loadDMs(), loadMembers()])
    setSidebarErr(results.some(ok => !ok))
  }, [loadChannels, loadDMs, loadMembers])

  useEffect(() => { loadSidebar() }, [loadSidebar])

  // ── Load messages ──
  const loadMessages = useCallback(async (s, beforeId = null) => {
    if (!s) return
    if (beforeId) setLoadingMore(true)
    else { setLoadingMsgs(true); setMsgsErr(false) }
    try {
      const fn = s.type === 'channel' ? msgGetChannelMsgs : msgGetDMMsgs
      const r = await fn(s.id, beforeId)
      // Ignore a slow response for a conversation the user has already left
      const cur = selRef.current
      if (cur && (cur.type !== s.type || cur.id !== s.id)) return
      const newMsgs = r.data.data || []
      if (beforeId) {
        setMessages(prev => [...newMsgs, ...prev])
      } else {
        setMessages(newMsgs)
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'instant' }), 50)
      }
      setHasMore(r.data.has_more || false)
    } catch (_) {
      // Initial load failure gets an inline error + Retry instead of the "start a conversation" empty state
      if (!beforeId) setMsgsErr(true)
    } finally {
      setLoadingMsgs(false)
      setLoadingMore(false)
    }
  }, [])

  const selectConv = useCallback(async (s) => {
    selRef.current = s
    setSel(s)
    setMessages([])
    setHasMore(false)
    setUnread(prev => { const n = { ...prev }; delete n[`${s.type}_${s.id}`]; return n })
    await loadMessages(s)
    // Mark read
    try {
      if (s.type === 'channel') await msgMarkChannelRead(s.id)
      else await msgMarkDMRead(s.id)
    } catch (_) {}
    inputRef.current?.focus()
  }, [loadMessages])

  // ── WebSocket ──
  const handleWsEvent = useCallback((event) => {
    const { type } = event
    if (type === 'online_users') {
      setOnlineUsers(new Set(event.user_ids))
      return
    }
    if (type === 'presence') {
      setOnlineUsers(prev => {
        const n = new Set(prev)
        if (event.online) n.add(event.user_id)
        else n.delete(event.user_id)
        return n
      })
      setMembers(prev => prev.map(m => m.id === event.user_id ? { ...m, online: event.online } : m))
      return
    }
    if (type === 'channel_message') {
      const current = selRef.current
      if (current?.type === 'channel' && current.id === event.channel_id) {
        setMessages(prev => [...prev, event.message])
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30)
        msgMarkChannelRead(event.channel_id).catch(() => {})
      } else {
        setUnread(prev => ({ ...prev, [`channel_${event.channel_id}`]: (prev[`channel_${event.channel_id}`] || 0) + 1 }))
      }
      setChannels(prev => prev.map(ch => ch.id === event.channel_id
        ? { ...ch, last_message_at: event.message.created_at }
        : ch
      ))
      return
    }
    if (type === 'dm_message') {
      const current = selRef.current
      if (current?.type === 'dm' && current.id === event.dm_id) {
        setMessages(prev => [...prev, event.message])
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30)
        msgMarkDMRead(event.dm_id).catch(() => {})
      } else {
        setUnread(prev => ({ ...prev, [`dm_${event.dm_id}`]: (prev[`dm_${event.dm_id}`] || 0) + 1 }))
      }
      setDMs(prev => {
        const exists = prev.find(d => d.id === event.dm_id)
        if (exists) return prev.map(d => d.id === event.dm_id ? { ...d, last_message_at: event.message.created_at } : d)
        loadDMs()
        return prev
      })
      return
    }
    if (type === 'typing') {
      const key = event.channel_id ? `channel_${event.channel_id}` : `dm_${event.dm_id}`
      setTypingMap(prev => {
        const list = (prev[key] || []).filter(u => u.user_id !== event.user_id)
        if (event.typing) list.push({ user_id: event.user_id, user_name: event.user_name })
        return { ...prev, [key]: list }
      })
      const timer = typingTimers.current[`${key}_${event.user_id}`]
      if (timer) clearTimeout(timer)
      if (event.typing) {
        typingTimers.current[`${key}_${event.user_id}`] = setTimeout(() => {
          setTypingMap(prev => {
            const list = (prev[key] || []).filter(u => u.user_id !== event.user_id)
            return { ...prev, [key]: list }
          })
        }, 4000)
      }
    }
  }, [loadDMs])

  handleEventRef.current = handleWsEvent

  const unmountedRef   = useRef(false)
  const reconnectTimer = useRef(null)
  const reconnectDelay = useRef(1000)

  const connectWS = useCallback(() => {
    if (unmountedRef.current) return
    if (wsRef.current?.readyState === WebSocket.OPEN) return
    const ws = new WebSocket(getWsUrl())
    wsRef.current = ws
    ws.onopen = () => { wsConnected.current = true; reconnectDelay.current = 1000 }
    ws.onclose = () => {
      wsConnected.current = false
      if (unmountedRef.current) return
      // Back off up to 30s so a dead server isn't hammered
      reconnectTimer.current = setTimeout(connectWS, reconnectDelay.current)
      reconnectDelay.current = Math.min(reconnectDelay.current * 2, 30000)
    }
    ws.onerror = () => ws.close()
    ws.onmessage = (e) => {
      try { handleEventRef.current(JSON.parse(e.data)) } catch (_) {}
    }
  }, [])

  useEffect(() => {
    unmountedRef.current = false
    connectWS()
    return () => {
      unmountedRef.current = true
      clearTimeout(reconnectTimer.current)
      clearTimeout(typingStopTimer.current)
      Object.values(typingTimers.current).forEach(clearTimeout)
      wsRef.current?.close()
    }
  }, [connectWS])

  // ── Send message ──
  const sendMessage = useCallback(async () => {
    const content = input.trim()
    if (!content || !sel || sending) return
    setInput('')
    setSending(true)
    try {
      if (sel.type === 'channel') await msgSendChannelMsg(sel.id, content)
      else await msgSendDMMsg(sel.id, content)
    } catch (_) {
      setInput(content)
    } finally {
      setSending(false)
    }
  }, [input, sel, sending])

  // ── Typing indicator send ──
  const typingSentRef = useRef(false)
  const typingStopTimer = useRef(null)
  const sendTyping = useCallback((typing) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !sel) return
    try {
      wsRef.current.send(JSON.stringify({
        type: 'typing',
        channel_id: sel.type === 'channel' ? sel.id : undefined,
        dm_id: sel.type === 'dm' ? sel.id : undefined,
        typing,
      }))
    } catch (_) {}
  }, [sel])

  const handleInputChange = useCallback((v) => {
    setInput(v)
    if (v && !typingSentRef.current) {
      typingSentRef.current = true
      sendTyping(true)
    }
    clearTimeout(typingStopTimer.current)
    typingStopTimer.current = setTimeout(() => {
      typingSentRef.current = false
      sendTyping(false)
    }, 3000)
  }, [sendTyping])

  // ── Create channel ──
  const createChannel = async () => {
    if (!newChName.trim() || creatingCh) return
    setCreatingCh(true)
    try {
      const r = await msgCreateChannel({ name: newChName.trim(), description: newChDesc.trim(), channel_type: newChType })
      setNewChannelOpen(false); setNewChName(''); setNewChDesc(''); setNewChType('public')
      await loadChannels()
      selectConv({ type: 'channel', id: r.data.id, name: r.data.name, channel_type: r.data.channel_type })
    } catch (_) { /* interceptor toasts; modal stays open with the input intact */ } finally { setCreatingCh(false) }
  }

  // ── Open DM ──
  const openDM = async (memberId) => {
    setDMPickerOpen(false)
    try {
      const r = await msgGetOrCreateDM(memberId)
      const dmId = r.data.id
      const member = members.find(m => m.id === memberId)
      await loadDMs()
      selectConv({ type: 'dm', id: dmId, name: member?.name || 'DM', other_user: member })
    } catch (_) { /* interceptor toasts the failure */ }
  }

  // ── Load more ──
  const loadMore = () => {
    if (!hasMore || loadingMore || !messages.length) return
    const scrollEl = msgListRef.current
    const prevScrollHeight = scrollEl?.scrollHeight || 0
    loadMessages(sel, messages[0].id).then(() => {
      if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight - prevScrollHeight
    })
  }

  // ── Grouped messages (computed once per change, not per group) ──
  const groups = useMemo(() => groupMessages(messages), [messages])

  const closeNewChannel = useCallback(() => setNewChannelOpen(false), [])
  const closeDMPicker   = useCallback(() => setDMPickerOpen(false), [])

  // ── Typing status for current conversation ──
  const selKey = sel ? `${sel.type}_${sel.id}` : null
  const typingList = (selKey && typingMap[selKey]) || []

  // ── Total unread badge ──
  const totalUnread = Object.values(unread).reduce((a, b) => a + b, 0)

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', fontFamily: 'inherit' }}>

      {/* ── Sidebar ── */}
      <aside style={{
        width: 260, flexShrink: 0, display: 'flex', flexDirection: 'column',
        background: '#1a1d2e', color: '#c8ccd8', borderRight: '1px solid rgba(255,255,255,0.06)',
        overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 2 }}>
            <SlickLogo size={28} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, color: '#fff', letterSpacing: '-0.02em' }}>Slick Messenger</div>
              <div style={{ fontSize: 11, color: '#6b7280' }}>{user?.org_name || 'Workspace'}</div>
            </div>
          </div>
        </div>

        {/* Channels section */}
        <div style={{ padding: '16px 0 4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Channels</span>
            <button onClick={() => setNewChannelOpen(true)} title="New channel" aria-label="Create channel"
              style={{ width: 20, height: 20, borderRadius: 5, background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, lineHeight: 1 }}
              onMouseEnter={e => e.currentTarget.style.color = '#fff'}
              onMouseLeave={e => e.currentTarget.style.color = '#6b7280'}
            ><span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span></button>
          </div>

          {sidebarErr && (
            <div role="alert" style={{ margin: '4px 16px 8px', padding: '8px 10px', borderRadius: 8, background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1 }}>Couldn't load conversations.</span>
              <button onClick={loadSidebar} style={{ background: 'none', border: 'none', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', padding: 0 }}>Retry</button>
            </div>
          )}

          {channels.map(ch => {
            const active = sel?.type === 'channel' && sel.id === ch.id
            const uKey = `channel_${ch.id}`
            const uc = unread[uKey] || 0
            return (
              <button key={ch.id} onClick={() => selectConv({ type: 'channel', id: ch.id, name: ch.name, channel_type: ch.channel_type, description: ch.description })}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                  padding: '6px 16px', background: active ? 'rgba(91,88,232,0.18)' : 'none',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                  color: active ? '#fff' : uc > 0 ? '#fff' : '#9ca3af',
                  fontWeight: active || uc > 0 ? 600 : 400, fontSize: 13,
                  borderRadius: active ? '4px' : 0,
                  transition: 'background .1s',
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.05)' }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'none' }}
              >
                <span style={{ opacity: .8, flexShrink: 0, display: 'flex' }}>
                  <ChannelIcon type={ch.channel_type} size={15} color={active ? CHANNEL_COLORS[ch.channel_type] : undefined} />
                </span>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.name}</span>
                {uc > 0 && (
                  <span style={{ background: '#5b58e8', color: '#fff', borderRadius: 10, fontSize: 10, fontWeight: 700, padding: '1px 6px', flexShrink: 0 }}>{uc > 99 ? '99+' : uc}<span className="sr-only"> unread</span></span>
                )}
              </button>
            )
          })}
        </div>

        {/* DMs section */}
        <div style={{ padding: '16px 0 4px', flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Direct Messages</span>
            <button onClick={() => setDMPickerOpen(true)} title="New message" aria-label="New direct message"
              style={{ width: 20, height: 20, borderRadius: 5, background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, lineHeight: 1 }}
              onMouseEnter={e => e.currentTarget.style.color = '#fff'}
              onMouseLeave={e => e.currentTarget.style.color = '#6b7280'}
            ><span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span></button>
          </div>

          {dms.map(dm => {
            const active = sel?.type === 'dm' && sel.id === dm.id
            const uKey = `dm_${dm.id}`
            const uc = unread[uKey] || 0
            const other = dm.other_user || {}
            const isOnline = onlineUsers.has(other.id)
            return (
              <button key={dm.id} onClick={() => selectConv({ type: 'dm', id: dm.id, name: other.name, other_user: { ...other, online: isOnline } })}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                  padding: '6px 16px', background: active ? 'rgba(91,88,232,0.18)' : 'none',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                  color: active ? '#fff' : uc > 0 ? '#fff' : '#9ca3af',
                  fontWeight: active || uc > 0 ? 600 : 400, fontSize: 13,
                  transition: 'background .1s',
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.05)' }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'none' }}
              >
                <Avatar name={other.name} avatar={other.avatar} size={24} online={isOnline} role={other.role} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{other.name}</span>
                {uc > 0 && (
                  <span style={{ background: '#5b58e8', color: '#fff', borderRadius: 10, fontSize: 10, fontWeight: 700, padding: '1px 6px', flexShrink: 0 }}>{uc > 99 ? '99+' : uc}<span className="sr-only"> unread</span></span>
                )}
              </button>
            )
          })}

          {/* All org members who don't have DMs yet */}
          {members.filter(m => m.id !== user?.id && !dms.find(d => d.other_user?.id === m.id)).slice(0, 6).map(m => {
            const isOnline = onlineUsers.has(m.id)
            return (
              <button key={`m_${m.id}`} onClick={() => openDM(m.id)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                  padding: '6px 16px', background: 'none', border: 'none', cursor: 'pointer',
                  textAlign: 'left', color: '#6b7280', fontSize: 13, transition: 'background .1s',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                onMouseLeave={e => e.currentTarget.style.background = 'none'}
              >
                <Avatar name={m.name} avatar={m.avatar} size={24} online={isOnline} role={m.role} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
              </button>
            )
          })}
        </div>

        {/* Footer */}
        <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar name={user?.name} size={32} online={true} role={user?.role} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name}</div>
            <div style={{ fontSize: 10, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 3 }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e' }} />
              Active
            </div>
          </div>
        </div>
      </aside>

      {/* ── Main Chat Area ── */}
      {sel ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg)' }}>

          {/* Chat header */}
          <div style={{
            padding: '0 20px', height: 56, display: 'flex', alignItems: 'center', gap: 12,
            borderBottom: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0,
          }}>
            {sel.type === 'channel' ? (
              <>
                <span style={{ display: 'flex' }}>
                  <ChannelIcon type={sel.channel_type} size={22} color={CHANNEL_COLORS[sel.channel_type] || '#5b58e8'} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>{sel.name}</div>
                  {sel.description && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sel.description}</div>}
                </div>
              </>
            ) : (
              <>
                <Avatar name={sel.other_user?.name || sel.name} avatar={sel.other_user?.avatar} size={32} online={onlineUsers.has(sel.other_user?.id)} role={sel.other_user?.role} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>{sel.other_user?.name || sel.name}</div>
                  <div style={{ fontSize: 11, color: onlineUsers.has(sel.other_user?.id) ? '#22c55e' : 'var(--text-muted)' }}>
                    {onlineUsers.has(sel.other_user?.id) ? 'Online' : 'Offline'}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Messages list */}
          <div ref={msgListRef} role="log" aria-label="Messages" style={{ flex: 1, overflowY: 'auto', padding: '12px 20px' }}>
            {/* Load more */}
            {hasMore && (
              <div style={{ textAlign: 'center', marginBottom: 12 }}>
                <button onClick={loadMore} disabled={loadingMore}
                  style={{ fontSize: 12, color: 'var(--accent)', background: 'none', border: '1px solid var(--accent)', borderRadius: 8, padding: '4px 14px', cursor: 'pointer', opacity: loadingMore ? .5 : 1 }}>
                  {loadingMore ? 'Loading…' : 'Load older messages'}
                </button>
              </div>
            )}

            {loadingMsgs ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
                <div className="spinner" />
              </div>
            ) : msgsErr && messages.length === 0 ? (
              <div role="alert" style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 40, color: 'var(--danger)' }}>cloud_off</span>
                <div style={{ marginTop: 10, fontWeight: 700, fontSize: 16, color: 'var(--text-secondary)' }}>Couldn't load messages</div>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 14 }} onClick={() => loadMessages(sel)}>Retry</button>
              </div>
            ) : messages.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                <SlickLogo size={48} />
                <div style={{ marginTop: 16, fontWeight: 700, fontSize: 18, color: 'var(--text-secondary)' }}>
                  {sel.type === 'channel' ? `Welcome to #${sel.name}!` : `Start a conversation with ${sel.other_user?.name || sel.name}`}
                </div>
                <div style={{ fontSize: 13, marginTop: 6 }}>This is the beginning of the {sel.type === 'channel' ? 'channel' : 'conversation'}.</div>
              </div>
            ) : (
              groups.map((group, gi) => {
                const firstMsg = group.msgs[0]
                const prevGroup = groups[gi - 1]
                const showDateSep = !prevGroup || !sameDay(firstMsg.created_at, prevGroup.msgs[prevGroup.msgs.length - 1].created_at)
                return (
                  <React.Fragment key={firstMsg.id}>
                    {showDateSep && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0 14px' }}>
                        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap', padding: '0 8px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20 }}>
                          {formatDateSep(firstMsg.created_at)}
                        </span>
                        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 10, marginBottom: 2, padding: '3px 0' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-raised)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{ width: 36, flexShrink: 0, paddingTop: 2 }}>
                        <Avatar name={group.sender_name} avatar={group.sender_avatar} size={36} online={undefined} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 3 }}>
                          <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{group.sender_name}</span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(firstMsg.created_at)}</span>
                        </div>
                        {group.msgs.map(msg => (
                          <div key={msg.id} style={{ fontSize: 14, color: msg.is_deleted ? 'var(--text-muted)' : 'var(--text-primary)', lineHeight: 1.55, marginBottom: 1 }}>
                            {msg.is_deleted ? <em style={{ fontSize: 12 }}>This message was deleted</em> : msg.content}
                          </div>
                        ))}
                      </div>
                    </div>
                  </React.Fragment>
                )
              })
            )}

            {/* Typing indicator */}
            {typingList.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', color: 'var(--text-muted)', fontSize: 12 }}>
                <div style={{ display: 'flex', gap: 3 }}>
                  {[0,1,2].map(i => (
                    <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-muted)', animation: `typing-bounce 1.2s ease infinite`, animationDelay: `${i * 0.2}s` }} />
                  ))}
                </div>
                <span>
                  {typingList.map(u => u.user_name).join(', ')} {typingList.length === 1 ? 'is' : 'are'} typing…
                </span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Message input */}
          <div style={{ padding: '12px 20px 16px', flexShrink: 0, background: 'var(--surface)', borderTop: '1px solid var(--border)' }}>
            <div style={{
              display: 'flex', alignItems: 'flex-end', gap: 10,
              background: 'var(--bg)', border: '1px solid var(--border-strong)',
              borderRadius: 12, padding: '8px 12px',
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            }}>
              <textarea
                ref={inputRef}
                aria-label={`Message ${sel.type === 'channel' ? '#' + sel.name : sel.other_user?.name || sel.name}`}
                value={input}
                onChange={e => handleInputChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
                }}
                placeholder={`Message ${sel.type === 'channel' ? '#' + sel.name : sel.other_user?.name || sel.name}`}
                rows={1}
                style={{
                  flex: 1, resize: 'none', background: 'none', border: 'none', outline: 'none',
                  fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.5,
                  maxHeight: 160, overflowY: 'auto', fontFamily: 'inherit',
                }}
                onInput={e => {
                  e.target.style.height = 'auto'
                  e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'
                }}
              />
              <button onClick={sendMessage} disabled={!input.trim() || sending} aria-label="Send message" title="Send"
                style={{
                  width: 34, height: 34, borderRadius: 8, border: 'none', flexShrink: 0,
                  background: input.trim() ? 'linear-gradient(135deg, #5b58e8, #8b5cf6)' : 'var(--border-strong)',
                  cursor: input.trim() ? 'pointer' : 'default',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background .15s', color: '#fff',
                }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>send</span>
              </button>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 5, paddingLeft: 4 }}>
              Press <kbd style={{ background: 'var(--border-strong)', padding: '0 4px', borderRadius: 3, fontSize: 10 }}>Enter</kbd> to send · <kbd style={{ background: 'var(--border-strong)', padding: '0 4px', borderRadius: 3, fontSize: 10 }}>Shift+Enter</kbd> for new line
            </div>
          </div>
        </div>
      ) : (
        /* Welcome screen */
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 16 }}>
          <SlickLogo size={64} />
          <div style={{ fontWeight: 800, fontSize: 24, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Slick Messenger</div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 320 }}>
            Real-time messaging for {user?.org_name || 'your team'}.<br />
            Select a channel or start a direct message.
          </div>
          {totalUnread > 0 && (
            <div style={{ background: '#5b58e8', color: '#fff', borderRadius: 20, padding: '6px 16px', fontSize: 13, fontWeight: 600 }}>
              {totalUnread} unread message{totalUnread !== 1 ? 's' : ''}
            </div>
          )}
        </div>
      )}

      {/* ── New Channel Modal ── */}
      {newChannelOpen && (
        <MsgDialog titleId="new-channel-title" onClose={closeNewChannel} width={420} style={{ padding: 24 }}>
            <h3 id="new-channel-title" style={{ margin: '0 0 18px', fontSize: 17, fontWeight: 800, color: 'var(--text-primary)' }}>Create a channel</h3>
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="new-channel-name" style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.05em' }}>Name</label>
              <input id="new-channel-name" className="form-input" placeholder="e.g. design-team" value={newChName}
                onChange={e => setNewChName(e.target.value.toLowerCase().replace(/\s/g, '-'))}
                onKeyDown={e => e.key === 'Enter' && createChannel()}
                autoFocus style={{ width: '100%' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="new-channel-desc" style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.05em' }}>Description (optional)</label>
              <input id="new-channel-desc" className="form-input" placeholder="What's this channel about?" value={newChDesc}
                onChange={e => setNewChDesc(e.target.value)} style={{ width: '100%' }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <div id="new-channel-type" style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.05em' }}>Type</div>
              <div role="radiogroup" aria-labelledby="new-channel-type" style={{ display: 'flex', gap: 8 }}>
                {['public', 'private', 'announcement'].map(t => (
                  <button key={t} type="button" role="radio" aria-checked={newChType === t} onClick={() => setNewChType(t)}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                      flex: 1, padding: '8px', borderRadius: 8, border: `1.5px solid ${newChType === t ? '#5b58e8' : 'var(--border)'}`,
                      background: newChType === t ? 'rgba(91,88,232,0.1)' : 'none', cursor: 'pointer',
                      fontSize: 12, fontWeight: newChType === t ? 700 : 400, color: newChType === t ? '#5b58e8' : 'var(--text-secondary)',
                    }}>
                    <ChannelIcon type={t} size={14} /> {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setNewChannelOpen(false)} style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid var(--border)', background: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)' }}>Cancel</button>
              <button className="btn btn-primary" onClick={createChannel} disabled={!newChName.trim() || creatingCh} style={{ padding: '8px 20px' }}>
                {creatingCh ? 'Creating…' : 'Create Channel'}
              </button>
            </div>
        </MsgDialog>
      )}

      {/* ── DM Picker Modal ── */}
      {dmPickerOpen && (
        <MsgDialog titleId="dm-picker-title" onClose={closeDMPicker} width={380} style={{ padding: 20, maxHeight: '70vh', display: 'flex', flexDirection: 'column' }}>
            <h3 id="dm-picker-title" style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>New Direct Message</h3>
            <label htmlFor="dm-search" className="sr-only">Search people by name</label>
            <input id="dm-search" type="search" className="form-input" placeholder="Search by name…" value={dmSearch}
              onChange={e => setDMSearch(e.target.value)} autoFocus style={{ marginBottom: 12 }} />
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {members.filter(m => m.id !== user?.id && (!dmSearch || (m.name || '').toLowerCase().includes(dmSearch.toLowerCase()))).map(m => (
                <button key={m.id} onClick={() => openDM(m.id)}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 8px', background: 'none', border: 'none', cursor: 'pointer',
                    borderRadius: 8, textAlign: 'left', transition: 'background .1s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-raised)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'none'}
                >
                  <Avatar name={m.name} avatar={m.avatar} size={36} online={onlineUsers.has(m.id)} role={m.role} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{m.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.role} {m.department ? `· ${m.department}` : ''}</div>
                  </div>
                  {onlineUsers.has(m.id) && <div aria-label="Online" role="img" style={{ marginLeft: 'auto', width: 8, height: 8, borderRadius: '50%', background: '#22c55e', flexShrink: 0 }} />}
                </button>
              ))}
            </div>
        </MsgDialog>
      )}

      <style>{`
        @keyframes typing-bounce {
          0%, 60%, 100% { transform: translateY(0); opacity: .4; }
          30% { transform: translateY(-4px); opacity: 1; }
        }
      `}</style>
    </div>
  )
}
