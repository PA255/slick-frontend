import React, { useEffect, useState, useCallback } from 'react'
import { pmListClients, pmCreateClient, pmDeleteClient, pmCreateGuestUser } from './api'
import { friendlyError } from '../../lib/axios'
import { useConfirm } from '../../context/ConfirmContext'

const fieldLabel = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }

function Modal({ id, title, subtitle, onClose, children }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} style={{ background: 'var(--surface)', borderRadius: 18, border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-lg)', width: '100%', maxWidth: 440, padding: '26px 26px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <h2 id={`${id}-title`} style={{ margin: 0, fontWeight: 800, fontSize: 17, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{title}</h2>
            {subtitle && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 20 }}>close</span></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export default function PMClients() {
  const [clients, setClients]   = useState([])
  const [loading, setLoading]   = useState(true)
  const [showCreate, setCreate] = useState(false)
  const [guestTarget, setGuest] = useState(null)
  const [search, setSearch]     = useState('')

  const [cForm, setCForm] = useState({ name: '', email: '', phone: '', company: '', notes: '' })
  const [gForm, setGForm] = useState({ name: '', email: '', phone: '' })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const confirm = useConfirm()

  // Load the full list once and filter locally (covers name + email, no per-keystroke requests)
  const load = useCallback(async () => {
    setLoadError(false)
    try { setClients((await pmListClients(undefined, { silent: true })).data || []) }
    catch { setLoadError(true) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const closeCreate = useCallback(() => { if (!saving) { setCreate(false); setFormError('') } }, [saving])
  const closeGuest  = useCallback(() => { if (!saving) { setGuest(null); setFormError('') } }, [saving])

  const createClient = async () => {
    if (saving || !cForm.name.trim()) return
    setSaving(true); setFormError('')
    try { await pmCreateClient(cForm, { silent: true }); setCForm({ name: '', email: '', phone: '', company: '', notes: '' }); setCreate(false); load() }
    catch (e) { setFormError(friendlyError(e, 'Could not add the client.')) }
    finally { setSaving(false) }
  }

  const addGuest = async () => {
    if (saving || !gForm.name.trim() || !gForm.email.trim()) return
    setSaving(true); setFormError('')
    try { await pmCreateGuestUser(guestTarget, gForm, { silent: true }); setGForm({ name: '', email: '', phone: '' }); setGuest(null); load() }
    catch (e) { setFormError(friendlyError(e, 'Could not add the guest.')) }
    finally { setSaving(false) }
  }

  const removeClient = async (c) => {
    if (removingId) return
    if (!(await confirm({ title: 'Remove client?', message: `Remove "${c.name}" and their guest access?`, confirmLabel: 'Remove', danger: true }))) return
    setRemovingId(c.id)
    try { await pmDeleteClient(c.id); await load() }
    catch { /* interceptor toasts */ }
    finally { setRemovingId(null) }
  }

  const q = search.trim().toLowerCase()
  const filtered = clients.filter(c =>
    !q || c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q)
  )
  const onEnter = fn => e => { if (e.key === 'Enter' && !saving) fn() }

  return (
    <div style={{ padding: '28px 28px 40px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>Clients</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{filtered.length} client{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreate(true)}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>add</span> Add Client
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 300, marginBottom: 22 }}>
        <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
        <input className="form-input" type="search" aria-label="Search clients" style={{ paddingLeft: 32 }} placeholder="Search clients…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" style={{ width: 28, height: 28, borderWidth: 3 }} /></div>
      ) : loadError ? (
        <div role="alert" style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize: 30, color: 'var(--danger)' }}>error_outline</span>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', margin: '8px 0 4px' }}>Couldn't load clients</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>Check your connection and try again.</div>
          <button className="btn btn-primary btn-sm" onClick={() => { setLoading(true); load() }}>Retry</button>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 24px', background: 'var(--surface)', borderRadius: 16, border: '1px dashed var(--border-strong)' }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 26, color: 'var(--accent)' }}>groups</span>
          </div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>{q ? 'No clients match your search' : 'No clients yet'}</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{q ? 'Try a different name or email' : 'Add your clients and their contact details'}</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map(c => (
            <div key={c.id} style={{ background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--border)', padding: '16px 20px', boxShadow: 'var(--shadow)', transition: 'border-color .12s' }}
              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-strong)'}
              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                      {c.name?.[0]?.toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{c.name}</div>
                      {c.company && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.company}</div>}
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    {c.email && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>email</span>{c.email}</span>}
                    {c.phone && <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span className="material-icons" aria-hidden="true" style={{ fontSize: 12 }}>phone</span>{c.phone}</span>}
                  </div>
                  {c.notes && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>{c.notes}</div>}
                  {c.guests?.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {c.guests.map(g => (
                        <span key={g.id} style={{ fontSize: 11, padding: '2px 9px', borderRadius: 20, background: 'var(--surface-2)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
                          {g.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button onClick={() => { setFormError(''); setGuest(c.id) }} aria-label={`Add guest for ${c.name}`} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--surface-2)', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 12, verticalAlign: 'middle' }}>add</span> Guest
                  </button>
                  <button onClick={() => removeClient(c)} disabled={removingId === c.id} aria-label={`Remove client ${c.name}`} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--danger)', background: 'var(--danger-bg)', cursor: 'pointer', color: 'var(--danger)' }}>
                    {removingId === c.id ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <Modal id="pm-add-client" title="Add Client" subtitle="Enter client contact details" onClose={closeCreate}>
          {formError && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>{formError}</div>}
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="pm-client-name" style={fieldLabel}>Name *</label>
            <input id="pm-client-name" className="form-input" placeholder="Name *" value={cForm.name} onChange={e => setCForm(f => ({ ...f, name: e.target.value }))} onKeyDown={onEnter(createClient)} autoFocus />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <div>
              <label htmlFor="pm-client-email" style={fieldLabel}>Email</label>
              <input id="pm-client-email" className="form-input" type="email" placeholder="Email" value={cForm.email} onChange={e => setCForm(f => ({ ...f, email: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="pm-client-phone" style={fieldLabel}>Phone</label>
              <input id="pm-client-phone" className="form-input" placeholder="Phone" value={cForm.phone} onChange={e => setCForm(f => ({ ...f, phone: e.target.value }))} />
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="pm-client-company" style={fieldLabel}>Company</label>
            <input id="pm-client-company" className="form-input" placeholder="Company" value={cForm.company} onChange={e => setCForm(f => ({ ...f, company: e.target.value }))} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label htmlFor="pm-client-notes" style={fieldLabel}>Notes</label>
            <textarea id="pm-client-notes" className="form-input" style={{ resize: 'vertical' }} rows={2} placeholder="Notes" value={cForm.notes} onChange={e => setCForm(f => ({ ...f, notes: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <button className="btn btn-ghost" onClick={closeCreate} disabled={saving}>Cancel</button>
            <button className="btn btn-primary" onClick={createClient} disabled={saving || !cForm.name.trim()}>{saving ? 'Saving…' : 'Add Client'}</button>
          </div>
        </Modal>
      )}

      {guestTarget !== null && (
        <Modal id="pm-add-guest" title="Add Guest User" subtitle="Guest access for this client" onClose={closeGuest}>
          {formError && <div role="alert" style={{ padding: '8px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>{formError}</div>}
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="pm-guest-name" style={fieldLabel}>Name *</label>
            <input id="pm-guest-name" className="form-input" placeholder="Name *" value={gForm.name} onChange={e => setGForm(f => ({ ...f, name: e.target.value }))} onKeyDown={onEnter(addGuest)} autoFocus />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="pm-guest-email" style={fieldLabel}>Email *</label>
            <input id="pm-guest-email" className="form-input" type="email" placeholder="Email *" value={gForm.email} onChange={e => setGForm(f => ({ ...f, email: e.target.value }))} onKeyDown={onEnter(addGuest)} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label htmlFor="pm-guest-phone" style={fieldLabel}>Phone</label>
            <input id="pm-guest-phone" className="form-input" placeholder="Phone" value={gForm.phone} onChange={e => setGForm(f => ({ ...f, phone: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <button className="btn btn-ghost" onClick={closeGuest} disabled={saving}>Cancel</button>
            <button className="btn btn-primary" onClick={addGuest} disabled={saving || !gForm.name.trim() || !gForm.email.trim()}>{saving ? 'Saving…' : 'Add Guest'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
