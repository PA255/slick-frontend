import React, { useCallback, useEffect, useId, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { addReviewNote, myReviewItems } from '../shifts/api'

const RESOLUTION = {
  assign: 'Assigned to your shift', accept: 'Accepted', ignore: 'Punch not counted', set_times: 'Times corrected',
  approve: 'Approved', reject: 'Not approved', excuse: 'Excused',
}

function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** The employee's own attendance items in the supervisor / HR review queue. Renders nothing when empty. */
export default function UnderReviewCard() {
  const toast = useToast()
  const headingId = useId()
  const [items, setItems] = useState([])
  const [drafts, setDrafts] = useState({})
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(null)

  const load = useCallback(() => {
    myReviewItems().then(r => setItems(Array.isArray(r.data) ? r.data : [])).catch(() => setItems([]))
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    document.addEventListener('slick:attendance-changed', load)
    return () => document.removeEventListener('slick:attendance-changed', load)
  }, [load])

  if (!items.length) return null
  const open = items.filter(i => i.status === 'open')
  const done = items.filter(i => i.status !== 'open').slice(0, 5)

  const save = async it => {
    const note = (drafts[it.id] || '').trim()
    if (!note) return
    setSaving(it.id)
    try {
      await addReviewNote(it.id, note)
      toast.success('Reason sent to your reviewer')
      setEditing(null)
      load()
    } catch (e) { toast.error(friendlyError(e, 'Could not send the reason')) }
    finally { setSaving(null) }
  }

  const row = it => (
    <li key={it.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border)', listStyle: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{it.label}</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{fmtDate(it.shift_date)}</span>
        <span style={{ flex: 1 }} />
        {it.status === 'open'
          ? <span className="tag tag-warning" style={{ fontSize: 11 }}>Waiting for {it.assigned_to_name || 'HR'}</span>
          : <span className={`tag ${it.resolution === 'reject' || it.resolution === 'ignore' ? 'tag-danger' : 'tag-success'}`} style={{ fontSize: 11 }}>
              {RESOLUTION[it.resolution] || it.resolution}
            </span>}
      </div>
      {it.resolution_note && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, fontStyle: 'italic' }}>“{it.resolution_note}”{it.resolved_by_name ? ` — ${it.resolved_by_name}` : ''}</div>}
      {it.status === 'open' && (
        it.employee_note && editing !== it.id ? (
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Your reason: “{it.employee_note}”{' '}
            <button type="button" onClick={() => { setEditing(it.id); setDrafts(d => ({ ...d, [it.id]: it.employee_note })) }}
              style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', fontSize: 12, padding: 0 }}>Edit</button>
          </div>
        ) : editing === it.id || !it.employee_note ? (
          editing === it.id ? (
            <form onSubmit={e => { e.preventDefault(); save(it) }} style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <input className="form-input" style={{ flex: 1, padding: '6px 10px', fontSize: 12 }} maxLength={500} autoFocus
                aria-label={`Reason for ${it.label} on ${fmtDate(it.shift_date)}`} placeholder="e.g. Biometric machine was down"
                value={drafts[it.id] || ''} onChange={e => setDrafts(d => ({ ...d, [it.id]: e.target.value }))} />
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving === it.id || !(drafts[it.id] || '').trim()}>
                {saving === it.id ? 'Sending…' : 'Send'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)} disabled={saving === it.id}>Cancel</button>
            </form>
          ) : (
            <button type="button" onClick={() => setEditing(it.id)}
              style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', fontSize: 12, padding: 0, marginTop: 4 }}>
              + Add reason
            </button>
          )
        ) : null
      )}
    </li>
  )

  return (
    <section className="card" aria-labelledby={headingId} style={{ padding: '16px 20px', marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: '#d97706' }}>fact_check</span>
        <h2 id={headingId} style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Under review</h2>
        {open.length > 0 && <span className="people-tab-count is-alert">{open.length}</span>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
        These days didn't match your schedule cleanly, so your manager or HR will confirm them. Adding a reason helps.
      </div>
      <ul style={{ margin: 0, padding: 0 }}>
        {open.map(row)}
        {done.map(row)}
      </ul>
    </section>
  )
}
