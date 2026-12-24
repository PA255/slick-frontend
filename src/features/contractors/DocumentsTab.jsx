import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { getCompliance, listDocuments, listWorkers, uploadDocument, updateDocument, deleteDocument, downloadDocumentFile } from './api'
import {
  card, td, th, labelMap, Chip, COMPLIANCE, Empty, ErrorBar, Field, FieldLabel, Grid, Loading, Modal, ModalError,
  SectionHead, Select, fmtDay,
} from './shared'

const DOC_STATE = { valid: { label: 'Valid', color: '#16a34a' }, expiring: { label: 'Expiring', color: '#d97706' }, expired: { label: 'Expired', color: '#dc2626' } }
const longDate = { day: 'numeric', month: 'short', year: 'numeric' }

export default function DocumentsTab({ opts }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [comp, setComp] = useState(null)
  const [docs, setDocs] = useState(null)
  const [workers, setWorkers] = useState([])
  const [filter, setFilter] = useState({ contractor_id: '', user_id: '' })
  const [error, setError] = useState('')
  const [upload, setUpload] = useState(null)

  const agencyLabels = labelMap(opts.docTypes?.agency)
  const workerLabels = labelMap(opts.docTypes?.worker)

  const load = useCallback(() => {
    setError('')
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== ''))
    Promise.all([getCompliance(), listDocuments(params)])
      .then(([c, d]) => { setComp(c.data); setDocs(Array.isArray(d.data) ? d.data : []) })
      .catch(e => setError(friendlyError(e, "Couldn't load documents")))
  }, [filter])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    listWorkers({ status: 'all' }).then(r => setWorkers(Array.isArray(r.data) ? r.data : [])).catch(() => {})
  }, [])

  const shownWorkers = workers.filter(w => !filter.contractor_id || String(w.contractor_id) === String(filter.contractor_id))

  const toggleVerified = async d => {
    try { await updateDocument(d.id, { verified: !d.verified }); load() }
    catch (e) { toast.error(friendlyError(e, "Couldn't update the document")) }
  }
  const remove = async d => {
    const ok = await confirm({ title: `Delete ${d.doc_label}?`, message: 'The record and its file are removed.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try { await deleteDocument(d.id); toast.success('Document deleted'); load() }
    catch (e) { toast.error(friendlyError(e, "Couldn't delete the document")) }
  }
  const download = d => downloadDocumentFile(d).catch(e => toast.error(friendlyError(e, "Couldn't download the file")))

  const issueRow = (key, who, sub, c, labels, onFix) => (
    <tr key={key}>
      <td style={td}><strong>{who}</strong>{sub && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sub}</div>}</td>
      <td style={td}><Chip label={COMPLIANCE[c.status]?.label || c.status} color={COMPLIANCE[c.status]?.color} /></td>
      <td style={{ ...td, whiteSpace: 'normal', fontSize: 12 }}>
        {[['Missing', c.missing], ['Expired', c.expired], ['Expiring', c.expiring]].filter(([, l]) => l?.length)
          .map(([t, l]) => `${t}: ${l.map(k => labels[k] || k).join(', ')}`).join(' · ')}
      </td>
      <td style={{ ...td, textAlign: 'right' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onFix}><span className="material-icons" aria-hidden="true">upload</span>Upload</button>
      </td>
    </tr>
  )

  if (error) return <ErrorBar message={error} onRetry={load} />
  if (!comp || !docs) return <Loading />

  const issues = comp.agencies.length + comp.workers.length
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section style={{ ...card, padding: 18 }}>
        <SectionHead title="Compliance"
          sub={`Required for each agency: ${(opts.docTypes?.agency || []).filter(t => t.required).map(t => t.label).join(', ') || '—'}. For each worker: ${(opts.docTypes?.worker || []).filter(t => t.required).map(t => t.label).join(', ') || '—'}. Documents ending within ${opts.docTypes?.expiring_days || 30} days are flagged.`} />
        {issues === 0 ? (
          <div style={{ fontSize: 13, color: '#16a34a', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 18 }}>verified</span>All agencies and active workers have their required documents.
          </div>
        ) : (
          <div style={{ overflowX: 'auto', maxHeight: 360, overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Agency / worker</th><th style={th}>Status</th><th style={th}>Details</th><th style={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {comp.agencies.map(a => issueRow(`a${a.contractor_id}`, a.name, 'Agency', a, agencyLabels,
                  () => setUpload({ owner: 'agency', contractor_id: a.contractor_id, doc_type: a.missing?.[0] || a.expired?.[0] || a.expiring?.[0] || '' })))}
                {comp.workers.map(w => issueRow(`w${w.user_id}`, w.name, `${w.employee_id} · ${w.contractor_name || ''}`, w, workerLabels,
                  () => setUpload({ owner: 'worker', contractor_id: w.contractor_id, user_id: w.user_id, doc_type: w.missing?.[0] || w.expired?.[0] || w.expiring?.[0] || '' })))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <SectionHead title="Documents" sub="Licences, registrations and insurance for agencies; ID and checks for workers.">
          <Select label="Agency" value={filter.contractor_id} onChange={v => setFilter({ contractor_id: v, user_id: '' })}
            options={[{ value: '', label: 'All agencies' }, ...opts.agencies.map(a => ({ value: a.id, label: a.name }))]} />
          <Select label="Worker" value={filter.user_id} onChange={v => setFilter(f => ({ ...f, user_id: v }))}
            options={[{ value: '', label: 'Agencies & all workers' }, ...shownWorkers.map(w => ({ value: w.user_id, label: w.name }))]} />
          <button type="button" className="btn btn-primary" disabled={!opts.agencies.length}
            onClick={() => setUpload({ owner: filter.user_id ? 'worker' : 'agency', contractor_id: filter.contractor_id || opts.agencies[0]?.id, user_id: filter.user_id, doc_type: '' })}>
            <span className="material-icons" aria-hidden="true">upload</span>Add document
          </button>
        </SectionHead>
        {docs.length === 0 ? (
          <Empty icon="folder_open" title="No documents" sub="Upload the agency's licence, PF/ESIC registrations and insurance, and each worker's ID proof." />
        ) : (
          <div style={{ ...card, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>Document</th><th style={th}>For</th><th style={th}>Number</th><th style={th}>Valid until</th>
                <th style={th}>State</th><th style={th}>Verified</th><th style={th}><span className="sr-only">Actions</span></th>
              </tr></thead>
              <tbody>
                {docs.map(d => (
                  <tr key={d.id}>
                    <td style={td}><strong>{d.doc_label}</strong>{d.file_name && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.file_name}</div>}</td>
                    <td style={td}>{d.user_id ? (d.worker_name || 'Worker') : (opts.agencies.find(a => a.id === d.contractor_id)?.name || 'Agency')}
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.user_id ? 'Worker' : 'Agency'}</div></td>
                    <td style={td}>{d.doc_number || '—'}</td>
                    <td style={td}>{d.valid_until ? fmtDay(d.valid_until, longDate) : 'No expiry'}</td>
                    <td style={td}><Chip label={DOC_STATE[d.state]?.label || d.state} color={DOC_STATE[d.state]?.color} /></td>
                    <td style={td}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12 }}>
                        <input type="checkbox" checked={d.verified} onChange={() => toggleVerified(d)} />{d.verified ? 'Verified' : 'Not checked'}
                      </label>
                    </td>
                    <td style={{ ...td, textAlign: 'right' }}>
                      {d.has_file && (
                        <button type="button" className="icon-btn" title="Download" aria-label={`Download ${d.doc_label}`} onClick={() => download(d)}>
                          <span className="material-icons" aria-hidden="true">download</span>
                        </button>
                      )}
                      <button type="button" className="icon-btn danger" title="Delete" aria-label={`Delete ${d.doc_label}`} onClick={() => remove(d)}>
                        <span className="material-icons" aria-hidden="true">delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {upload && (
        <UploadModal init={upload} opts={opts} workers={workers} onClose={() => setUpload(null)} onSaved={() => { setUpload(null); load() }} />
      )}
    </div>
  )
}

function UploadModal({ init, opts, workers, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState({
    owner: init.owner, contractor_id: init.contractor_id || '', user_id: init.user_id || '', doc_type: init.doc_type || '',
    doc_number: '', valid_from: '', valid_until: '', verified: false,
  })
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setForm(f => ({ ...f, [k]: v }))

  const types = (form.owner === 'worker' ? opts.docTypes?.worker : opts.docTypes?.agency) || []
  const agencyWorkers = workers.filter(w => String(w.contractor_id) === String(form.contractor_id))

  const save = async e => {
    e?.preventDefault()
    if (!form.doc_type) { setErr('Choose the document type'); return }
    if (form.owner === 'agency' && !form.contractor_id) { setErr('Choose the agency'); return }
    if (form.owner === 'worker' && !form.user_id) { setErr('Choose the worker'); return }
    if (file && file.size > 10 * 1024 * 1024) { setErr('Files can be at most 10 MB'); return }
    setBusy(true); setErr('')
    try {
      await uploadDocument({
        doc_type: form.doc_type,
        ...(form.owner === 'worker' ? { user_id: form.user_id } : { contractor_id: form.contractor_id }),
        doc_number: form.doc_number, valid_from: form.valid_from, valid_until: form.valid_until,
        verified: form.verified ? 'true' : '',
      }, file)
      toast.success('Document saved')
      onSaved()
    } catch (e2) { setErr(friendlyError(e2, "Couldn't save the document")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title="Add document" icon="upload_file" onClose={onClose} busy={busy} width={560}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="doc-form" className="btn btn-primary" disabled={busy}>{busy ? 'Uploading…' : 'Save'}</button>
      </>}>
      <form id="doc-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Grid>
          <Field label="Belongs to" value={form.owner} onChange={v => setForm(f => ({ ...f, owner: v, doc_type: '', user_id: '' }))}
            options={[{ value: 'agency', label: 'The agency' }, { value: 'worker', label: 'A worker' }]} />
          <Field label="Agency" value={form.contractor_id} onChange={v => setForm(f => ({ ...f, contractor_id: v, user_id: '' }))}
            options={[{ value: '', label: 'Choose…' }, ...opts.agencies.map(a => ({ value: a.id, label: a.name }))]} />
          {form.owner === 'worker' && (
            <Field label="Worker" value={form.user_id} onChange={set('user_id')}
              options={[{ value: '', label: agencyWorkers.length ? 'Choose…' : 'No workers in this agency' }, ...agencyWorkers.map(w => ({ value: w.user_id, label: `${w.name} (${w.employee_id})` }))]} />
          )}
          <Field label="Document type" value={form.doc_type} onChange={set('doc_type')} required
            options={[{ value: '', label: 'Choose…' }, ...types.map(t => ({ value: t.key, label: t.label + (t.required ? ' (required)' : '') }))]} />
          <Field label="Document number" value={form.doc_number} onChange={set('doc_number')} />
          <Field label="Valid from" type="date" value={form.valid_from} onChange={set('valid_from')} />
          <Field label="Valid until" type="date" value={form.valid_until} onChange={set('valid_until')} min={form.valid_from} hint="Leave blank if it doesn't expire" />
        </Grid>
        <div>
          <FieldLabel htmlFor="cdoc-file">File</FieldLabel>
          <input id="cdoc-file" type="file" className="form-input" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" onChange={e => setFile(e.target.files?.[0] || null)} />
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>PDF, image or Word, up to 10 MB. Optional — you can record the details without a scan.</div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={form.verified} onChange={e => set('verified')(e.target.checked)} />I have checked the original
        </label>
      </form>
    </Modal>
  )
}
