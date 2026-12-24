import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import {
  createAgency, updateAgency, deleteAgency, getAgency, createContract, updateContract, deleteContract,
} from './api'
import {
  card, td, th, clean, inr, labelMap, today, ComplianceChip, ContractChip, Empty, ErrorBar, Field, Grid, Loading,
  Modal, ModalError, SectionHead, fmtDay, addDays,
} from './shared'

const EMPTY_AGENCY = {
  name: '', code: '', contact_name: '', phone: '', email: '', gstin: '', pan: '', labour_licence_no: '',
  address: '', status: 'active', notes: '',
}
const longDate = { day: 'numeric', month: 'short', year: 'numeric' }

export default function AgenciesTab({ opts, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [editAgency, setEditAgency] = useState(null)
  const [selected, setSelected] = useState(opts.agencies[0]?.id || null)

  const remove = async a => {
    const ok = await confirm({
      title: `Delete ${a.name}?`,
      message: 'Only agencies without workers or billing history can be deleted. Their contracts and documents are removed too.',
      confirmLabel: 'Delete', danger: true,
    })
    if (!ok) return
    try {
      await deleteAgency(a.id)
      toast.success('Agency deleted')
      if (selected === a.id) setSelected(null)
      onChanged()
    } catch (e) { toast.error(friendlyError(e, "Couldn't delete the agency")) }
  }

  return (
    <div>
      <SectionHead title="Agencies" sub="Labour contractors that supply workers. Select one to see its contracts and paperwork.">
        <button type="button" className="btn btn-primary" onClick={() => setEditAgency({ form: { ...EMPTY_AGENCY } })}>
          <span className="material-icons" aria-hidden="true">add</span>New agency
        </button>
      </SectionHead>

      {opts.agencies.length === 0 ? (
        <Empty icon="handshake" title="No agencies yet" sub="Add an agency, then its contract (dates, headcount and rate per day), then its workers." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 12, marginBottom: 22 }}>
          {opts.agencies.map(a => (
            <article key={a.id} style={{ ...card, padding: 14, borderColor: selected === a.id ? '#5b58e8' : 'var(--border)', boxShadow: selected === a.id ? '0 0 0 2px #5b58e822' : 'none' }}>
              <button type="button" onClick={() => setSelected(a.id)} aria-pressed={selected === a.id}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'block', width: '100%', textAlign: 'left' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span className="material-icons" aria-hidden="true" style={{ color: '#0891b2' }}>handshake</span>
                  <strong style={{ flex: 1, fontSize: 14, color: 'var(--text-primary)' }}>{a.name}</strong>
                  {a.status !== 'active' && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Inactive</span>}
                </div>
                <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                  <span><strong style={{ color: 'var(--text-primary)' }}>{a.active_workers}</strong> workers</span>
                  <span><strong style={{ color: 'var(--text-primary)' }}>{a.present_today}</strong> present</span>
                  <span><strong style={{ color: 'var(--text-primary)' }}>{a.active_contracts}</strong> live contracts</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <ComplianceChip compliance={a.compliance} labels={labelMap(opts.docTypes?.agency)} />
                  {a.expiring_contracts > 0 && <ContractChip state="expiring" />}
                </div>
              </button>
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditAgency({ id: a.id, form: pick(a) })}>
                  <span className="material-icons" aria-hidden="true">edit</span>Edit
                </button>
                {a.active_workers === 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => remove(a)}>
                    <span className="material-icons" aria-hidden="true">delete</span>Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && opts.agencies.some(a => a.id === selected) && (
        <AgencyDetail key={selected} id={selected} opts={opts} onChanged={onChanged} />
      )}

      {editAgency && (
        <AgencyModal edit={editAgency} onClose={() => setEditAgency(null)}
          onSaved={a => { setEditAgency(null); if (a?.id) setSelected(a.id); onChanged() }} />
      )}
    </div>
  )
}

const pick = a => Object.fromEntries(Object.keys(EMPTY_AGENCY).map(k => [k, a[k] ?? '']))

function AgencyModal({ edit, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState(edit.form)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setForm(f => ({ ...f, [k]: v }))

  const save = async e => {
    e?.preventDefault()
    if (!form.name.trim()) { setErr('Agency name is required'); return }
    setBusy(true); setErr('')
    try {
      const r = edit.id ? await updateAgency(edit.id, clean(form)) : await createAgency(clean(form))
      toast.success(edit.id ? 'Agency updated' : 'Agency added')
      onSaved(r.data)
    } catch (e2) { setErr(friendlyError(e2, "Couldn't save the agency")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={edit.id ? 'Edit agency' : 'New agency'} icon="handshake" onClose={onClose} busy={busy} width={620}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="agency-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <form id="agency-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Grid>
          <Field label="Agency name" value={form.name} onChange={set('name')} required />
          <Field label="Code" value={form.code} onChange={set('code')} placeholder="e.g. SHAKTI" />
          <Field label="Contact person" value={form.contact_name} onChange={set('contact_name')} />
          <Field label="Phone" value={form.phone} onChange={set('phone')} type="tel" />
          <Field label="Email" value={form.email} onChange={set('email')} type="email" />
          <Field label="GSTIN" value={form.gstin} onChange={set('gstin')} />
          <Field label="PAN" value={form.pan} onChange={set('pan')} />
          <Field label="Labour licence no." value={form.labour_licence_no} onChange={set('labour_licence_no')} hint="Contract Labour (R&A) Act licence" />
        </Grid>
        <Field label="Address" value={form.address} onChange={set('address')} />
        <Grid>
          <Field label="Status" value={form.status} onChange={set('status')}
            options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive — no new workers' }]} />
          <Field label="Notes" value={form.notes} onChange={set('notes')} />
        </Grid>
      </form>
    </Modal>
  )
}

function AgencyDetail({ id, opts, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [editContract, setEditContract] = useState(null)

  const load = useCallback(() => {
    setError('')
    getAgency(id).then(r => setData(r.data)).catch(e => setError(friendlyError(e, "Couldn't load the agency")))
  }, [id])
  useEffect(() => { load() }, [load])

  const deleteOne = async c => {
    const ok = await confirm({ title: 'Delete this contract?', message: 'Contracts with workers linked to them can only be terminated.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    try { await deleteContract(c.id); toast.success('Contract deleted'); load(); onChanged() }
    catch (e) { toast.error(friendlyError(e, "Couldn't delete the contract")) }
  }

  if (error) return <ErrorBar message={error} onRetry={load} />
  if (!data) return <Loading />

  const agencyLabels = labelMap(opts.docTypes?.agency)
  return (
    <section style={{ ...card, padding: 18 }}>
      <SectionHead title={`${data.name} — contracts`}
        sub="Each contract sets the validity period, agreed headcount and billing rate per worker-day.">
        <button type="button" className="btn btn-primary" onClick={() => setEditContract({
          form: { contractor_id: id, contract_number: '', title: '', start_date: today(), end_date: addDays(today(), 364),
                  max_workers: '', rate_per_day: '', half_day_factor: '0.5', branch_id: '', status: 'active', notes: '' },
        })}>
          <span className="material-icons" aria-hidden="true">add</span>New contract
        </button>
      </SectionHead>

      {data.contracts.length === 0 ? (
        <Empty icon="description" title="No contracts" sub="Workers can only be billed for days covered by a valid contract." />
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Contract</th><th style={th}>Period</th><th style={th}>Branch</th><th style={th}>Workers</th>
              <th style={th}>Rate / day</th><th style={th}>Half day</th><th style={th}>State</th><th style={th}><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>
              {data.contracts.map(c => (
                <tr key={c.id}>
                  <td style={td}><strong>{c.contract_number || `#${c.id}`}</strong>{c.title && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.title}</div>}</td>
                  <td style={td}>{fmtDay(c.start_date, longDate)} – {fmtDay(c.end_date, longDate)}</td>
                  <td style={td}>{c.branch_name || 'Any'}</td>
                  <td style={td}>{c.headcount}{c.max_workers ? ` / ${c.max_workers}` : ''}</td>
                  <td style={td}>{inr(c.rate_per_day)}</td>
                  <td style={td}>× {c.half_day_factor}</td>
                  <td style={td}><ContractChip state={c.state} daysLeft={c.days_left} /></td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <button type="button" className="icon-btn" aria-label="Edit contract" title="Edit" onClick={() => setEditContract({ id: c.id, form: {
                      contract_number: c.contract_number || '', title: c.title || '', start_date: c.start_date, end_date: c.end_date,
                      max_workers: c.max_workers ?? '', rate_per_day: c.rate_per_day ?? '', half_day_factor: String(c.half_day_factor ?? 0.5),
                      branch_id: c.branch_id ?? '', status: c.status, notes: c.notes || '',
                    } })}><span className="material-icons" aria-hidden="true">edit</span></button>
                    {c.headcount === 0 && (
                      <button type="button" className="icon-btn danger" aria-label="Delete contract" title="Delete" onClick={() => deleteOne(c)}>
                        <span className="material-icons" aria-hidden="true">delete</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
        <strong style={{ color: 'var(--text-primary)' }}>Agency paperwork:</strong>
        <ComplianceChip compliance={data.compliance} labels={agencyLabels} />
        {data.compliance?.missing?.length > 0 && (
          <span style={{ color: 'var(--text-muted)' }}>Missing {data.compliance.missing.map(k => agencyLabels[k] || k).join(', ')} — upload on the Documents tab.</span>
        )}
      </div>

      {editContract && (
        <ContractModal edit={editContract} branches={opts.branches} onClose={() => setEditContract(null)}
          onSaved={() => { setEditContract(null); load(); onChanged() }} />
      )}
    </section>
  )
}

function ContractModal({ edit, branches, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState(edit.form)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setForm(f => ({ ...f, [k]: v }))

  const save = async e => {
    e?.preventDefault()
    if (!form.start_date || !form.end_date) { setErr('Start and end dates are required'); return }
    if (form.end_date < form.start_date) { setErr('The contract must end on or after its start date'); return }
    if (form.rate_per_day === '' || Number(form.rate_per_day) < 0) { setErr('Enter the rate per worker-day'); return }
    setBusy(true); setErr('')
    const body = clean({
      ...form,
      max_workers: form.max_workers === '' ? '' : Number(form.max_workers),
      rate_per_day: Number(form.rate_per_day),
      half_day_factor: Number(form.half_day_factor),
      branch_id: form.branch_id === '' ? '' : Number(form.branch_id),
    })
    try {
      if (edit.id) await updateContract(edit.id, body)
      else await createContract(body)
      toast.success(edit.id ? 'Contract updated' : 'Contract added')
      onSaved()
    } catch (e2) { setErr(friendlyError(e2, "Couldn't save the contract")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={edit.id ? 'Edit contract' : 'New contract'} icon="description" onClose={onClose} busy={busy} width={600}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="contract-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <form id="contract-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Grid>
          <Field label="Contract number" value={form.contract_number} onChange={set('contract_number')} placeholder="e.g. SH-2026-01" />
          <Field label="Title" value={form.title} onChange={set('title')} placeholder="e.g. Fabrication helpers" />
          <Field label="Starts" type="date" value={form.start_date} onChange={set('start_date')} required />
          <Field label="Ends" type="date" value={form.end_date} onChange={set('end_date')} min={form.start_date} required />
          <Field label="Rate per worker-day (₹)" type="number" min="0" step="0.01" value={form.rate_per_day} onChange={set('rate_per_day')} required />
          <Field label="Half day counts as" value={form.half_day_factor} onChange={set('half_day_factor')}
            options={[{ value: '0.5', label: '½ day (0.5)' }, { value: '0', label: 'Not billed (0)' }, { value: '1', label: 'Full day (1)' }]} />
          <Field label="Max workers" type="number" min="1" value={form.max_workers} onChange={set('max_workers')} hint="Agreed headcount. Leave blank for no cap." />
          <Field label="Branch / factory" value={form.branch_id} onChange={set('branch_id')}
            options={[{ value: '', label: 'Any branch' }, ...branches.map(b => ({ value: b.id, label: b.name }))]} />
          {edit.id && (
            <Field label="Status" value={form.status} onChange={set('status')}
              options={[{ value: 'active', label: 'Active' }, { value: 'terminated', label: 'Terminated' }]} />
          )}
        </Grid>
        <Field label="Notes" value={form.notes} onChange={set('notes')} />
      </form>
    </Modal>
  )
}
