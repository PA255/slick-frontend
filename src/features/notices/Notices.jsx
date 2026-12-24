import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { deleteNotice } from './api'
import { useConfirm } from '../../context/ConfirmContext'
import { useToast } from '../../context/ToastContext'
import { client, getHeaders, friendlyError } from '../../lib/axios'

// Silent variants of ./api calls: this screen shows these failures inline / with its own message
const fetchNotices = () => client.get('/notices', { headers: getHeaders(), silent: true })
const createNoticeSilent = (data) => client.post('/notices', data, { headers: getHeaders(), silent: true })
const uploadImageSilent = (id, file) => {
  const form = new FormData()
  form.append('file', file)
  return client.post(`/notices/${id}/image`, form, {
    headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' },
    silent: true,
  })
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

// ─── Constants ────────────────────────────────────────────────────────────────
const TYPE_META = {
  birthday:     { icon: 'cake',            color: '#ec4899', bg: '#ec48991a', label: 'Birthday' },
  holiday:      { icon: 'beach_access',    color: '#0891b2', bg: '#0891b21a', label: 'Holiday' },
  event:        { icon: 'event',           color: '#7c3aed', bg: '#7c3aed1a', label: 'Event' },
  leave:        { icon: 'event_busy',      color: '#d97706', bg: '#d977061a', label: 'Leave' },
  announcement: { icon: 'campaign',        color: '#059669', bg: '#0596691a', label: 'Announcement' },
}

const FILTERS = ['all', 'announcement', 'birthday', 'event', 'holiday', 'leave']

function timeAgo(dt) {
  if (!dt) return ''
  const diff = Math.floor((Date.now() - new Date(dt)) / 1000)
  if (diff < 60)   return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

function fmtDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// ─── Single notice card ───────────────────────────────────────────────────────
function NoticeCard({ notice, canDelete, onDelete }) {
  const meta = TYPE_META[notice.notice_type] || TYPE_META.announcement
  const [imgOpen, setImgOpen] = useState(false)

  useEffect(() => {
    if (!imgOpen) return
    const onKey = e => { if (e.key === 'Escape') setImgOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [imgOpen])

  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: 12,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      boxShadow: notice.is_pinned ? `0 0 0 2px ${meta.color}40` : 'none',
      position: 'relative',
    }}>
      {notice.is_pinned && (
        <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', alignItems: 'center', gap: 3, background: meta.color, color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20 }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 11 }}>push_pin</span> PINNED
        </div>
      )}

      {/* image */}
      {notice.image_url && (
        <button type="button" onClick={() => setImgOpen(true)} aria-label={`View image for "${notice.title}"`}
          style={{ cursor: 'zoom-in', padding: 0, border: 'none', background: 'none', display: 'block', width: '100%' }}>
          <img src={notice.image_url} alt=""
            style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block' }} />
        </button>
      )}

      <div style={{ padding: '16px 18px', flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* type + date row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: meta.bg, color: meta.color, fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{meta.icon}</span>
            {meta.label}
          </span>
          {notice.target_type !== 'all' && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface-alt)', padding: '2px 8px', borderRadius: 20, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>{notice.target_type === 'department' ? 'folder' : 'group'}</span>
              {notice.target_type === 'department' ? notice.target_value : 'Team'}
            </span>
          )}
          {notice.event_date && (
            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>calendar_today</span>
              {fmtDate(notice.event_date)}
            </span>
          )}
        </div>

        {/* title */}
        <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', lineHeight: 1.4 }}>
          {notice.title}
        </div>

        {/* body */}
        {notice.body && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            {notice.body}
          </div>
        )}

        {/* footer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>person</span>
            {notice.posted_by_name}
            {notice.posted_by_role && (
              <span style={{ background: 'var(--surface-alt)', padding: '1px 6px', borderRadius: 10, fontSize: 10, textTransform: 'uppercase', fontWeight: 600 }}>
                {notice.posted_by_role}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{timeAgo(notice.created_at)}</span>
            {canDelete && (
              <button type="button" onClick={() => onDelete(notice)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2, display: 'flex' }}
                title="Delete" aria-label={`Delete notice "${notice.title}"`}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete_outline</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* lightbox */}
      {imgOpen && (
        <div role="dialog" aria-modal="true" aria-label={`Image for "${notice.title}"`} onClick={() => setImgOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button type="button" autoFocus onClick={() => setImgOpen(false)} aria-label="Close image"
            style={{ position: 'absolute', top: 16, right: 16, width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.15)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-icons" aria-hidden="true">close</span>
          </button>
          <img src={notice.image_url} alt={notice.title || ''} onClick={e => e.stopPropagation()}
            style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: 8 }} />
        </div>
      )}
    </div>
  )
}

// ─── Post notice modal ────────────────────────────────────────────────────────
const EMPTY = { title: '', body: '', notice_type: 'announcement', target_type: 'all', target_value: '', event_date: '', is_pinned: false }

function PostModal({ canPostAll, canPin, onClose, onPosted }) {
  const toast = useToast()
  // Managers can't post org-wide (the 'all' option is hidden), so default them to a department notice
  const [form, setForm]         = useState(() => ({ ...EMPTY, target_type: canPostAll ? 'all' : 'department' }))
  const [image, setImage]       = useState(null)
  const [preview, setPreview]   = useState(null)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const [overlayShown, setOverlayShown] = useState(false)
  const fileRef                 = useRef()

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const activeMeta = TYPE_META[form.notice_type]

  // Release the preview object URL when it changes or the modal closes
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const pickFile = (e) => {
    const f = e.target.files[0]
    e.target.value = ''   // allow re-picking the same file
    if (!f) return
    if (!IMAGE_TYPES.includes(f.type)) { setError('Please choose a PNG, JPG, GIF or WebP image.'); return }
    if (f.size > MAX_IMAGE_BYTES) { setError('Image is larger than 5MB. Please choose a smaller file.'); return }
    setError('')
    setImage(f)
    setPreview(URL.createObjectURL(f))
  }

  const clearImage = () => { setImage(null); setPreview(null) }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setError('')
    if (!form.title.trim()) { setError('Title is required'); return }
    if (!canPostAll && form.target_type === 'all') { setError('Choose a department or your team as the audience'); return }
    if (form.target_type === 'department' && !form.target_value.trim()) { setError('Enter the department name'); return }
    setSaving(true)
    let res
    try {
      res = await createNoticeSilent({
        ...form,
        target_value: form.target_type === 'department' ? (form.target_value.trim() || null) : (form.target_value || null),
        event_date: form.event_date || null,
      })
    } catch (err) {
      setError(friendlyError(err, 'Failed to post notice'))
      setSaving(false)
      return
    }
    if (image) {
      try {
        await uploadImageSilent(res.data.id, image)
      } catch {
        // The notice already exists — don't let a retry create a duplicate
        toast.warning('Notice posted, but the image could not be uploaded. Delete and re-post the notice to add an image.')
      }
    }
    setSaving(false)
    onPosted()
  }


  return (
    <div className="modal-overlay" onClick={() => { if (!saving) onClose() }} style={{ alignItems: 'center' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="post-notice-title" onClick={e => e.stopPropagation()} style={{
        background: 'var(--surface)',
        borderRadius: 16,
        width: '100%',
        maxWidth: 540,
        boxShadow: '0 24px 60px rgba(0,0,0,0.18)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '90vh',
      }}>
        {/* Coloured header strip */}
        <div style={{
          background: `linear-gradient(135deg, ${activeMeta.color}18 0%, ${activeMeta.color}08 100%)`,
          borderBottom: `3px solid ${activeMeta.color}`,
          padding: '20px 24px 16px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 14,
          transition: 'background .25s, border-color .25s',
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, flexShrink: 0,
            background: activeMeta.bg,
            border: `2px solid ${activeMeta.color}30`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span className="material-icons" aria-hidden="true" style={{ color: activeMeta.color, fontSize: 22 }}>{activeMeta.icon}</span>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="post-notice-title" style={{ margin: 0, fontWeight: 700, fontSize: 17, color: 'var(--text-primary)' }}>Post a Notice</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Share updates, events, or announcements with your team
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" style={{
            background: 'var(--surface-alt)', border: 'none', borderRadius: 8,
            width: 32, height: 32, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-muted)', flexShrink: 0,
          }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ overflowY: 'auto', flex: 1, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

            {error && (
              <div role="alert" style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: 'var(--danger-bg)', color: 'var(--danger)',
                padding: '10px 14px', borderRadius: 8, fontSize: 13,
                border: '1px solid var(--danger)',
              }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>error_outline</span>
                {error}
              </div>
            )}

            {/* Notice Type */}
            <div>
              <div id="notice-type-label" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, marginBottom: 10 }}>
                Notice Type
              </div>
              <div role="group" aria-labelledby="notice-type-label" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
                {Object.entries(TYPE_META).map(([key, m]) => {
                  const active = form.notice_type === key
                  return (
                    <button key={key} type="button" aria-pressed={active} onClick={() => set('notice_type', key)} style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
                      padding: '10px 6px', borderRadius: 10,
                      border: `2px solid ${active ? m.color : 'var(--border)'}`,
                      background: active ? m.bg : 'var(--surface-alt)',
                      cursor: 'pointer', transition: 'all .15s',
                      boxShadow: active ? `0 0 0 3px ${m.color}20` : 'none',
                    }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 20, color: active ? m.color : 'var(--text-muted)' }}>{m.icon}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: active ? m.color : 'var(--text-muted)', lineHeight: 1 }}>{m.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Title */}
            <div>
              <label htmlFor="notice-title" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 6 }}>
                Title <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="notice-title"
                value={form.title} onChange={e => set('title', e.target.value)}
                placeholder="e.g. Team outing this Friday!"
                required
                style={{
                  width: '100%', padding: '10px 14px', borderRadius: 8, fontSize: 14,
                  border: '1.5px solid var(--border)', background: 'var(--surface-alt)',
                  color: 'var(--text-primary)', outline: 'none', boxSizing: 'border-box',
                  transition: 'border-color .15s',
                }}
                onFocus={e => e.target.style.borderColor = activeMeta.color}
                onBlur={e => e.target.style.borderColor = 'var(--border)'}
              />
            </div>

            {/* Description */}
            <div>
              <label htmlFor="notice-body" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 6 }}>
                Description
              </label>
              <textarea
                id="notice-body"
                rows={3} value={form.body} onChange={e => set('body', e.target.value)}
                placeholder="Add details, location, time, etc."
                style={{
                  width: '100%', padding: '10px 14px', borderRadius: 8, fontSize: 14,
                  border: '1.5px solid var(--border)', background: 'var(--surface-alt)',
                  color: 'var(--text-primary)', outline: 'none', resize: 'vertical',
                  boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: 1.6,
                  transition: 'border-color .15s', minHeight: 80,
                }}
                onFocus={e => e.target.style.borderColor = activeMeta.color}
                onBlur={e => e.target.style.borderColor = 'var(--border)'}
              />
            </div>

            {/* Audience + Event date */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label htmlFor="notice-audience" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 6 }}>
                  Audience
                </label>
                <select id="notice-audience" value={form.target_type} onChange={e => set('target_type', e.target.value)} style={{
                  width: '100%', padding: '10px 14px', borderRadius: 8, fontSize: 13,
                  border: '1.5px solid var(--border)', background: 'var(--surface-alt)',
                  color: 'var(--text-primary)', outline: 'none', cursor: 'pointer',
                  boxSizing: 'border-box',
                }}>
                  {canPostAll && <option value="all">Entire Organisation</option>}
                  <option value="department">Department</option>
                  <option value="team">My Team</option>
                </select>
              </div>
              <div>
                <label htmlFor="notice-date" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 6 }}>
                  Event Date
                </label>
                <input id="notice-date" type="date" value={form.event_date} onChange={e => set('event_date', e.target.value)} style={{
                  width: '100%', padding: '10px 14px', borderRadius: 8, fontSize: 13,
                  border: '1.5px solid var(--border)', background: 'var(--surface-alt)',
                  color: 'var(--text-primary)', outline: 'none', boxSizing: 'border-box',
                }} />
              </div>
            </div>

            {/* Department name */}
            {form.target_type === 'department' && (
              <div>
                <label htmlFor="notice-dept" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 6 }}>
                  Department Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input id="notice-dept" required value={form.target_value} onChange={e => set('target_value', e.target.value)}
                  placeholder="e.g. Engineering, HR, Sales" style={{
                    width: '100%', padding: '10px 14px', borderRadius: 8, fontSize: 14,
                    border: '1.5px solid var(--border)', background: 'var(--surface-alt)',
                    color: 'var(--text-primary)', outline: 'none', boxSizing: 'border-box',
                  }} />
              </div>
            )}

            {/* Image upload */}
            <div>
              <label htmlFor="notice-image" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .6, display: 'block', marginBottom: 8 }}>
                Attach Image <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
              </label>
              <input id="notice-image" ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} tabIndex={-1} style={{ display: 'none' }} onChange={pickFile} />
              {!preview ? (
                <button type="button" onClick={() => fileRef.current.click()} style={{
                  width: '100%', padding: '16px', borderRadius: 10,
                  border: '2px dashed var(--border)', background: 'var(--surface-alt)',
                  color: 'var(--text-muted)', cursor: 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
                  transition: 'border-color .15s, color .15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = activeMeta.color; e.currentTarget.style.color = activeMeta.color }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-muted)' }}
                >
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 28 }}>add_photo_alternate</span>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Click to upload image</span>
                  <span style={{ fontSize: 11, opacity: 0.7 }}>PNG, JPG, GIF or WebP up to 5MB</span>
                </button>
              ) : (
                <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: '1.5px solid var(--border)' }}>
                  <img src={preview} alt="Selected image preview" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', display: 'block' }} />
                  {/* Change/Remove: shown on hover and whenever a button inside has keyboard focus */}
                  <div style={{
                    position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                    opacity: overlayShown ? 1 : 0, transition: 'opacity .2s',
                  }}
                    onMouseEnter={() => setOverlayShown(true)}
                    onMouseLeave={() => setOverlayShown(false)}
                    onFocus={() => setOverlayShown(true)}
                    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOverlayShown(false) }}
                  >
                    <button type="button" onClick={() => fileRef.current.click()} style={{
                      background: '#fff', color: '#333', border: 'none', borderRadius: 8,
                      padding: '6px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                      display: 'flex', alignItems: 'center', gap: 4,
                    }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>edit</span> Change
                    </button>
                    <button type="button" onClick={clearImage} style={{
                      background: '#ef4444', color: '#fff', border: 'none', borderRadius: 8,
                      padding: '6px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                      display: 'flex', alignItems: 'center', gap: 4,
                    }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>delete</span> Remove
                    </button>
                  </div>
                  <div style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0,
                    background: 'linear-gradient(transparent, rgba(0,0,0,0.6))',
                    padding: '12px 12px 8px', fontSize: 11, color: '#fff',
                    display: 'flex', alignItems: 'center', gap: 5,
                  }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>image</span>
                    {image?.name}
                  </div>
                </div>
              )}
            </div>

            {/* Pin toggle */}
            {canPin && (
              <label style={{
                display: 'flex', alignItems: 'center', gap: 10,
                cursor: 'pointer', padding: '10px 14px', borderRadius: 8,
                background: form.is_pinned ? `${activeMeta.color}10` : 'var(--surface-alt)',
                border: `1.5px solid ${form.is_pinned ? activeMeta.color + '40' : 'var(--border)'}`,
                transition: 'all .15s',
              }}>
                <input type="checkbox" checked={form.is_pinned} onChange={e => set('is_pinned', e.target.checked)}
                  style={{ accentColor: activeMeta.color, width: 16, height: 16, cursor: 'pointer' }} />
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16, color: form.is_pinned ? activeMeta.color : 'var(--text-muted)' }}>push_pin</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Pin to top</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Pinned notices appear first for everyone</div>
                </div>
              </label>
            )}
          </div>

          {/* Footer */}
          <div style={{
            padding: '14px 24px',
            borderTop: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            background: 'var(--surface)',
          }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: activeMeta.color }}>{activeMeta.icon}</span>
              {activeMeta.label}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={onClose} disabled={saving} style={{
                padding: '8px 18px', borderRadius: 8, border: '1.5px solid var(--border)',
                background: 'var(--surface)', color: 'var(--text-secondary)',
                cursor: 'pointer', fontSize: 13, fontWeight: 600,
              }}>
                Cancel
              </button>
              <button type="submit" disabled={saving} style={{
                padding: '8px 20px', borderRadius: 8, border: 'none',
                background: saving ? 'var(--border)' : activeMeta.color,
                color: '#fff', cursor: saving ? 'not-allowed' : 'pointer',
                fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6,
                transition: 'background .2s',
              }}>
                {saving
                  ? <><span style={{ width: 14, height: 14, border: '2px solid #ffffff60', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />Posting…</>
                  : <><span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>send</span>Post Notice</>
                }
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Notice ticker card (used on Dashboard) ───────────────────────────────────
export function NoticeTicker({ notices }) {
  const [idx, setIdx]       = useState(0)
  const [visible, setVisible] = useState(true)
  const fadeTimer = useRef(null)

  const priority = notices.filter(n => n.is_pinned || n.notice_type === 'birthday' || n.notice_type === 'leave')
  const items    = priority.length ? priority : notices.slice(0, 5)

  // Pending fade timeout is cleared on unmount
  useEffect(() => () => clearTimeout(fadeTimer.current), [])

  useEffect(() => {
    if (items.length <= 1) return
    const t = setInterval(() => {
      setVisible(false)
      clearTimeout(fadeTimer.current)
      fadeTimer.current = setTimeout(() => {
        setIdx(i => (i + 1) % items.length)
        setVisible(true)
      }, 280)
    }, 5000)
    return () => { clearInterval(t); clearTimeout(fadeTimer.current) }
  }, [items.length])

  if (!items.length) return null
  // The list can shrink between renders; never index past the end
  const safeIdx    = idx < items.length ? idx : 0
  const n          = items[safeIdx]
  const meta       = TYPE_META[n.notice_type] || TYPE_META.announcement
  const isBirthday = n.notice_type === 'birthday'
  const visualSrc  = isBirthday ? (n.birthday_user_picture || n.image_url) : n.image_url

  const goTo = (i) => {
    setVisible(false)
    clearTimeout(fadeTimer.current)
    fadeTimer.current = setTimeout(() => { setIdx(i); setVisible(true) }, 220)
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 14,
      background: meta.bg,
      border: `1.5px solid ${meta.color}40`,
      borderRadius: 14,
      padding: '12px 18px',
      minHeight: 76,
      opacity: visible ? 1 : 0,
      transition: 'opacity 0.28s ease',
    }}>
      {/* Left visual: profile photo / GIF / icon */}
      {visualSrc ? (
        <img src={visualSrc} alt="" style={{
          width: 50, height: 50, flexShrink: 0,
          borderRadius: isBirthday ? '50%' : 10,
          objectFit: 'cover',
          border: `2.5px solid ${meta.color}60`,
          boxShadow: `0 0 0 3px ${meta.color}18`,
        }} />
      ) : (
        <div style={{
          width: 50, height: 50, flexShrink: 0,
          borderRadius: isBirthday ? '50%' : 12,
          background: `${meta.color}18`,
          border: `2px solid ${meta.color}30`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <span className="material-icons" aria-hidden="true" style={{ color: meta.color, fontSize: isBirthday ? 26 : 24 }}>{isBirthday ? 'cake' : meta.icon}</span>
        </div>
      )}

      {/* Text block */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <span style={{
            fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.7px',
            color: meta.color, background: `${meta.color}20`,
            padding: '2px 8px', borderRadius: 20, flexShrink: 0,
          }}>{meta.label}</span>
          {n.is_pinned && (
            <span className="material-icons" aria-label="Pinned" role="img" style={{ fontSize: 13, color: meta.color }}>push_pin</span>
          )}
        </div>
        <div style={{
          fontWeight: 700, fontSize: 14, color: 'var(--text-primary)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          lineHeight: 1.3,
        }}>{n.title}</div>
        {n.body && (
          <div style={{
            fontSize: 12, color: 'var(--text-secondary)', marginTop: 2,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{n.body}</div>
        )}
      </div>

      {/* Right: counter + dot nav */}
      {items.length > 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: meta.color }} aria-live="polite">{safeIdx + 1}/{items.length}</span>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {items.map((_, i) => (
              <button key={i} type="button" onClick={() => goTo(i)}
                aria-label={`Show notice ${i + 1} of ${items.length}`}
                aria-current={i === safeIdx ? 'true' : undefined}
                style={{
                  width: i === safeIdx ? 18 : 6, height: 6, borderRadius: 3, padding: 0, border: 'none',
                  background: i === safeIdx ? meta.color : `${meta.color}45`,
                  cursor: 'pointer',
                  transition: 'width 0.3s, background 0.3s',
                }} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main Notices page ────────────────────────────────────────────────────────
export default function Notices() {
  const { user }   = useAuth()
  const perms      = usePermissions()
  const confirm    = useConfirm()
  const toast      = useToast()
  const canPost    = perms.canAddNotice
  const canDelete  = (notice) => perms.isAdmin || perms.isCEO || notice.posted_by_id === user?.id

  const [notices,  setNotices]  = useState([])
  const [loading,  setLoading]  = useState(true)
  const [filter,   setFilter]   = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [loadErr,  setLoadErr]  = useState('')

  // background=true refreshes without swapping the grid for a spinner
  const load = useCallback(async (background = false) => {
    if (!background) { setLoading(true); setLoadErr('') }
    try {
      const r = await fetchNotices()
      setNotices(r.data || [])
      setLoadErr('')
    } catch (e) {
      const msg = friendlyError(e, "Couldn't load notices.")
      if (background) toast.error(msg)
      else setLoadErr(msg)
    } finally { if (!background) setLoading(false) }
  }, [toast])

  useEffect(() => { load() }, [load])

  const handleDelete = async (notice) => {
    const ok = await confirm({
      title: 'Remove notice?',
      message: `"${notice.title}" will be removed for everyone. This cannot be undone.`,
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    try { await deleteNotice(notice.id); toast.success('Notice removed'); load(true) }
    catch { /* the client interceptor shows the error */ }
  }

  const filtered = filter === 'all' ? notices : notices.filter(n => n.notice_type === filter)
  const counts   = FILTERS.reduce((acc, f) => {
    acc[f] = f === 'all' ? notices.length : notices.filter(n => n.notice_type === f).length
    return acc
  }, {})

  return (
    <div>
      <div className="cmd-bar">
        {canPost && (
          <button className="cmd-btn primary" onClick={() => setShowModal(true)}>
            <span className="material-icons" aria-hidden="true">add</span>Post Notice
          </button>
        )}
        <div className="cmd-separator" />
        <button className="cmd-btn" onClick={() => load()} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          {notices.length} notice{notices.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="page-content">
        {/* Filter tabs */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          {FILTERS.map(f => {
            const meta = TYPE_META[f]
            return (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 20,
                  border: `2px solid ${filter === f ? (meta?.color || 'var(--accent)') : 'var(--border)'}`,
                  background: filter === f ? (meta?.bg || 'var(--accent-light)') : 'var(--surface)',
                  color: filter === f ? (meta?.color || 'var(--accent)') : 'var(--text-muted)',
                  cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all .15s' }}>
                {meta && <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{meta.icon}</span>}
                {f === 'all' ? 'All' : meta.label}
                {counts[f] > 0 && (
                  <span style={{ background: filter === f ? (meta?.color || 'var(--accent)') : 'var(--border)', color: filter === f ? '#fff' : 'var(--text-muted)', borderRadius: '50%', width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>
                    {counts[f]}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Cards grid */}
        {loading ? (
          <div className="loading-spinner" role="status"><div className="spinner" /><span className="sr-only">Loading notices…</span></div>
        ) : loadErr ? (
          <div className="empty-state" role="alert">
            <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>cloud_off</span>
            <p>Couldn't load notices</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{loadErr}</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => load()}>
              <span className="material-icons" aria-hidden="true">refresh</span>Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <span className="material-icons" aria-hidden="true">campaign</span>
            <p>{filter === 'all' ? 'No notices yet' : `No ${filter} notices`}</p>
            {canPost && <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => setShowModal(true)}>Post First Notice</button>}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
            {filtered.map(n => (
              <NoticeCard key={n.id} notice={n}
                canDelete={canDelete(n)}
                onDelete={handleDelete} />
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <PostModal
          canPostAll={!perms.isManager}
          canPin={perms.isAdmin || perms.isCEO || perms.isHR}
          onClose={() => setShowModal(false)}
          onPosted={() => { setShowModal(false); load(true) }}
        />
      )}
    </div>
  )
}
