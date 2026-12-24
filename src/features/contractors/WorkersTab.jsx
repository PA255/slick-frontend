import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import {
  listWorkers, createWorker, updateWorker, endWorker, reactivateWorker, setAppAccess, listDeployments, createDeployment,
  importWorkers, downloadWorkerTemplate,
} from './api'
import {
  card, td, th, clean, inr, labelMap, today, Chip, ComplianceChip, ContractChip, Empty, ErrorBar, Field, FieldLabel, Grid,
  Loading, Modal, ModalError, SectionHead, Select, fmtDay,
} from './shared'

const ID_PROOFS = [
  { value: '', label: '—' }, { value: 'aadhaar', label: 'Aadhaar' }, { value: 'voter_id', label: 'Voter ID' },
  { value: 'pan', label: 'PAN' }, { value: 'driving_licence', label: 'Driving licence' }, { value: 'passport', label: 'Passport' },
  { value: 'other', label: 'Other' },
]
const longDate = { day: 'numeric', month: 'short', year: 'numeric' }

export default function WorkersTab({ opts, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [filters, setFilters] = useState({ contractor_id: '', contract_id: '', status: 'active', q: '' })
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)   // {kind: 'edit'|'deploy'|'access'|'import', worker?}

  const load = useCallback(() => {
    setError('')
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
    listWorkers(params).then(r => setRows(Array.isArray(r.data) ? r.data : []))
      .catch(e => setError(friendlyError(e, "Couldn't load workers")))
  }, [filters])
  useEffect(() => { const t = setTimeout(load, filters.q ? 300 : 0); return () => clearTimeout(t) }, [load, filters.q])

  const setF = k => v => setFilters(f => ({ ...f, [k]: v, ...(k === 'contractor_id' ? { contract_id: '' } : {}) }))
  const contractsFor = id => opts.contracts.filter(c => !id || String(c.contractor_id) === String(id))
  const refresh = () => { load(); onChanged() }
  const workerLabels = labelMap(opts.docTypes?.worker)

  const end = async w => {
    const ok = await confirm({
      title: `End ${w.name}'s deployment?`,
      message: "They leave the active headcount and can't sign in. Attendance and billing history are kept, and you can reactivate them later.",
      confirmLabel: 'End deployment', danger: true,
    })
    if (!ok) return
    try { await endWorker(w.user_id, { end_date: today() }); toast.success('Deployment ended'); refresh() }
    catch (e) { toast.error(friendlyError(e, "Couldn't end the deployment")) }
  }
  const reactivate = async w => {
    try { await reactivateWorker(w.user_id, { start_date: today() }); toast.success(`${w.name} is active again`); refresh() }
    catch (e) { toast.error(friendlyError(e, "Couldn't reactivate the worker")) }
  }
  const revokeAccess = async w => {
    try { await setAppAccess(w.user_id, { app_access: false }); toast.success('App access removed'); load() }
    catch (e) { toast.error(friendlyError(e, "Couldn't change app access")) }
  }

  return (
    <div>
      <SectionHead title="Contract workers"
        sub="Agency staff are tracked by attendance only: they don't use employee seats and are never on payroll. They punch on devices or are added in Shifts → Punches.">
        <button type="button" className="btn btn-ghost" onClick={() => setModal({ kind: 'import' })} disabled={!opts.agencies.length}>
          <span className="material-icons" aria-hidden="true">upload_file</span>Import CSV
        </button>
        <button type="button" className="btn btn-primary" onClick={() => setModal({ kind: 'edit' })} disabled={!opts.agencies.length}>
          <span className="material-icons" aria-hidden="true">person_add</span>Add worker
        </button>
      </SectionHead>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <input type="search" className="form-input" style={{ width: 240 }} placeholder="Search name, ID or phone…" aria-label="Search workers"
          value={filters.q} onChange={e => setF('q')(e.target.value)} />
        <Select label="Agency" value={filters.contractor_id} onChange={setF('contractor_id')}
          options={[{ value: '', label: 'All agencies' }, ...opts.agencies.map(a => ({ value: a.id, label: a.name }))]} />
        <Select label="Contract" value={filters.contract_id} onChange={setF('contract_id')}
          options={[{ value: '', label: 'All contracts' }, ...contractsFor(filters.contractor_id).map(c => ({ value: c.id, label: c.contract_number || c.title || `#${c.id}` }))]} />
        <Select label="Status" value={filters.status} onChange={setF('status')}
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Ended' }, { value: 'all', label: 'All' }]} />
      </div>

      <ErrorBar message={error} onRetry={load} />
      {!opts.agencies.length ? (
        <Empty icon="handshake" title="Add an agency first" sub="Contract workers belong to an agency. Add one on the Agencies & contracts tab." />
      ) : rows === null ? <Loading /> : rows.length === 0 ? (
        <Empty icon="engineering" title="No workers match" sub="Add workers one by one or import the agency's list from a CSV file." />
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Worker</th><th style={th}>Agency</th><th style={th}>Contract</th><th style={th}>Trade</th>
              <th style={th}>Branch / dept</th><th style={th}>Rate / day</th><th style={th}>Papers</th><th style={th}>App</th>
              <th style={th}><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>
              {rows.map(w => (
                <tr key={w.user_id} style={{ opacity: w.status === 'active' ? 1 : 0.6 }}>
                  <td style={td}>
                    <strong>{w.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {w.employee_id}{w.worker_code ? ` · ${w.worker_code}` : ''}{w.status !== 'active' ? ` · ended ${w.end_date ? fmtDay(w.end_date, longDate) : ''}` : ''}
                    </div>
                  </td>
                  <td style={td}>{w.contractor_name || '—'}</td>
                  <td style={td}>{w.contract_label ? <>{w.contract_label} <ContractChip state={w.contract_state} /></> : <Chip label="No contract" color="#dc2626" />}</td>
                  <td style={td}>{w.trade || '—'}</td>
                  <td style={td}>{w.branch_name || '—'}{w.department && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{w.department}</div>}</td>
                  <td style={td}>{w.effective_rate != null ? inr(w.effective_rate) : '—'}{w.rate_per_day != null && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>own rate</div>}</td>
                  <td style={td}><ComplianceChip compliance={w.compliance} labels={workerLabels} /></td>
                  <td style={td}>{w.app_access ? <Chip label="Can sign in" color="#16a34a" /> : <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No</span>}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <button type="button" className="icon-btn" title="Edit" aria-label={`Edit ${w.name}`} onClick={() => setModal({ kind: 'edit', worker: w })}>
                      <span className="material-icons" aria-hidden="true">edit</span>
                    </button>
                    {w.status === 'active' ? (<>
                      <button type="button" className="icon-btn" title="Move / deploy" aria-label={`Move ${w.name}`} onClick={() => setModal({ kind: 'deploy', worker: w })}>
                        <span className="material-icons" aria-hidden="true">swap_horiz</span>
                      </button>
                      <button type="button" className="icon-btn" title={w.app_access ? 'Remove app access' : 'Allow app sign-in'}
                        aria-label={w.app_access ? `Remove app access for ${w.name}` : `Allow ${w.name} to sign in`}
                        onClick={() => (w.app_access ? revokeAccess(w) : setModal({ kind: 'access', worker: w }))}>
                        <span className="material-icons" aria-hidden="true">{w.app_access ? 'phonelink_erase' : 'phone_iphone'}</span>
                      </button>
                      <button type="button" className="icon-btn danger" title="End deployment" aria-label={`End deployment of ${w.name}`} onClick={() => end(w)}>
                        <span className="material-icons" aria-hidden="true">logout</span>
                      </button>
                    </>) : (
                      <button type="button" className="icon-btn" title="Reactivate" aria-label={`Reactivate ${w.name}`} onClick={() => reactivate(w)}>
                        <span className="material-icons" aria-hidden="true">restart_alt</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal?.kind === 'edit' && (
        <WorkerModal worker={modal.worker} opts={opts} defaultAgency={filters.contractor_id} onClose={() => setModal(null)}
          onSaved={() => { setModal(null); refresh() }} />
      )}
      {modal?.kind === 'deploy' && (
        <DeployModal worker={modal.worker} opts={opts} onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />
      )}
      {modal?.kind === 'access' && (
        <AccessModal worker={modal.worker} onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />
      )}
      {modal?.kind === 'import' && (
        <ImportModal opts={opts} defaultAgency={filters.contractor_id} onClose={() => setModal(null)} onDone={refresh} />
      )}
    </div>
  )
}

function WorkerModal({ worker, opts, defaultAgency, onClose, onSaved }) {
  const toast = useToast()
  const editing = !!worker
  const [form, setForm] = useState(() => editing ? {
    contractor_id: worker.contractor_id, contract_id: worker.contract_id ?? '', name: worker.name, phone: worker.phone || '',
    trade: worker.trade || '', worker_code: worker.worker_code || '', designation: worker.designation || '',
    id_proof_type: worker.id_proof_type || '', id_proof_number: '', rate_per_day: worker.rate_per_day ?? '',
    start_date: worker.start_date || '', end_date: worker.end_date || '',
  } : {
    contractor_id: defaultAgency || opts.agencies.find(a => a.status === 'active')?.id || '', contract_id: '', name: '', phone: '',
    trade: '', worker_code: '', employee_id: '', designation: '', id_proof_type: '', id_proof_number: '', rate_per_day: '',
    branch_id: '', department: '', start_date: today(), supervisor_id: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setForm(f => ({ ...f, [k]: v, ...(k === 'contractor_id' ? { contract_id: '' } : {}) }))

  const contracts = useMemo(() => opts.contracts.filter(c => String(c.contractor_id) === String(form.contractor_id) && c.state !== 'terminated'),
    [opts.contracts, form.contractor_id])

  const save = async e => {
    e?.preventDefault()
    if (!form.name.trim()) { setErr('Worker name is required'); return }
    if (!form.contractor_id) { setErr('Choose the agency'); return }
    setBusy(true); setErr('')
    const body = clean({
      ...form,
      contractor_id: Number(form.contractor_id),
      contract_id: form.contract_id === '' ? '' : Number(form.contract_id),
      rate_per_day: form.rate_per_day === '' ? '' : Number(form.rate_per_day),
      ...(editing ? {} : {
        branch_id: form.branch_id === '' ? '' : Number(form.branch_id),
        supervisor_id: form.supervisor_id === '' ? '' : Number(form.supervisor_id),
      }),
    })
    if (!form.id_proof_number) delete body.id_proof_number          // keep the stored last four
    if (editing) delete body.contractor_id
    try {
      if (editing) await updateWorker(worker.user_id, body)
      else await createWorker(body)
      toast.success(editing ? 'Worker updated' : 'Worker added')
      onSaved()
    } catch (e2) { setErr(friendlyError(e2, "Couldn't save the worker")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={editing ? `Edit ${worker.name}` : 'Add contract worker'} icon="engineering" onClose={onClose} busy={busy} width={640}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="worker-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <form id="worker-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Grid>
          <Field label="Agency" value={form.contractor_id} onChange={set('contractor_id')} disabled={editing} required
            options={[{ value: '', label: 'Choose…' }, ...opts.agencies.filter(a => editing || a.status === 'active').map(a => ({ value: a.id, label: a.name }))]} />
          <Field label="Contract" value={form.contract_id} onChange={set('contract_id')}
            hint={contracts.length ? 'Days are billed at this contract\'s rate.' : 'This agency has no live contract — days won\'t be billed.'}
            options={[{ value: '', label: 'No contract' }, ...contracts.map(c => ({ value: c.id, label: `${c.contract_number || c.title || `#${c.id}`} (${c.headcount}${c.max_workers ? `/${c.max_workers}` : ''})` }))]} />
          <Field label="Full name" value={form.name} onChange={set('name')} required />
          <Field label="Phone" type="tel" value={form.phone} onChange={set('phone')} />
          <Field label="Trade / skill" value={form.trade} onChange={set('trade')} placeholder="Welder, helper, operator…" />
          <Field label="Agency's worker code" value={form.worker_code} onChange={set('worker_code')} hint="Used to match the agency's muster" />
          {!editing && <Field label="Employee ID" value={form.employee_id} onChange={set('employee_id')} hint="Leave blank to generate one (CW-…)" />}
          <Field label="Designation" value={form.designation} onChange={set('designation')} />
          <Field label="ID proof" value={form.id_proof_type} onChange={set('id_proof_type')} options={ID_PROOFS} />
          <Field label="ID number" value={form.id_proof_number} onChange={set('id_proof_number')}
            placeholder={editing && worker.id_proof_last4 ? `•••• ${worker.id_proof_last4}` : ''}
            hint="Only the last 4 characters are stored." />
          <Field label="Own rate per day (₹)" type="number" min="0" step="0.01" value={form.rate_per_day} onChange={set('rate_per_day')}
            hint="Overrides the contract rate. Leave blank to use the contract's." />
          <Field label={editing ? 'Deployed from' : 'Starts'} type="date" value={form.start_date} onChange={set('start_date')} />
          {!editing && (<>
            <Field label="Branch / factory" value={form.branch_id} onChange={set('branch_id')}
              options={[{ value: '', label: 'Contract\'s branch' }, ...opts.branches.map(b => ({ value: b.id, label: b.name }))]} />
            <Field label="Department" value={form.department} onChange={set('department')} />
            <Field label="Supervisor" value={form.supervisor_id} onChange={set('supervisor_id')}
              hint="Reviews this worker's attendance exceptions"
              options={[{ value: '', label: '—' }, ...opts.users.map(u => ({ value: u.id, label: u.name }))]} />
          </>)}
        </Grid>
        {editing && (
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>To change branch or department, use <strong>Move / deploy</strong> so the history is kept.</p>
        )}
      </form>
    </Modal>
  )
}

function DeployModal({ worker, opts, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState({ branch_id: worker.branch_id ?? '', department: worker.department || '', start_date: today(), end_date: '' })
  const [history, setHistory] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    listDeployments(worker.user_id).then(r => setHistory(Array.isArray(r.data) ? r.data : [])).catch(() => setHistory([]))
  }, [worker.user_id])

  const save = async e => {
    e?.preventDefault()
    if (form.end_date && form.end_date < form.start_date) { setErr('End date must be on or after the start date'); return }
    setBusy(true); setErr('')
    try {
      await createDeployment(worker.user_id, clean({ ...form, branch_id: form.branch_id === '' ? '' : Number(form.branch_id) }))
      toast.success(form.start_date <= today() ? 'Worker moved' : 'Move scheduled')
      onSaved()
    } catch (e2) { setErr(friendlyError(e2, "Couldn't save the deployment")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={`Move ${worker.name}`} icon="swap_horiz" onClose={onClose} busy={busy} width={560}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="deploy-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <form id="deploy-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Grid>
          <Field label="Branch / factory" value={form.branch_id} onChange={set('branch_id')}
            options={[{ value: '', label: 'No branch' }, ...opts.branches.map(b => ({ value: b.id, label: b.name }))]} />
          <Field label="Department" value={form.department} onChange={set('department')} />
          <Field label="From" type="date" value={form.start_date} onChange={set('start_date')} required />
          <Field label="Until" type="date" value={form.end_date} onChange={set('end_date')} min={form.start_date} hint="Optional" />
        </Grid>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
          The current deployment ends the day before. A move dated in the future takes effect on that day.
        </p>
        <div>
          <FieldLabel>Deployment history</FieldLabel>
          {history === null ? <Loading /> : history.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No deployments recorded.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Branch</th><th style={th}>Department</th><th style={th}>From</th><th style={th}>Until</th></tr></thead>
              <tbody>
                {history.map(a => (
                  <tr key={a.id}>
                    <td style={td}>{a.branch_name || '—'}</td><td style={td}>{a.department || '—'}</td>
                    <td style={td}>{fmtDay(a.start_date, longDate)}</td><td style={td}>{a.end_date ? fmtDay(a.end_date, longDate) : 'Ongoing'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </form>
    </Modal>
  )
}

function AccessModal({ worker, onClose, onSaved }) {
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async e => {
    e?.preventDefault()
    setBusy(true); setErr('')
    try {
      await setAppAccess(worker.user_id, { app_access: true, ...(email.trim() ? { email: email.trim() } : {}) })
      toast.success(`${worker.name} can now sign in`)
      onSaved()
    } catch (e2) { setErr(friendlyError(e2, "Couldn't allow app access")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={`Let ${worker.name} sign in`} icon="phone_iphone" onClose={onClose} busy={busy}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="access-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Allow sign-in'}</button>
      </>}>
      <form id="access-form" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-primary)' }}>
          Contract workers can't use the app by default. With access, they can sign in with a one-time code sent to their email and punch in from their phone.
          They still won't see payroll.
        </p>
        <Field label="Worker's email" type="email" value={email} onChange={setEmail}
          hint="Needed to receive the sign-in code. Leave blank only if you've added it before." />
      </form>
    </Modal>
  )
}

function ImportModal({ opts, defaultAgency, onClose, onDone }) {
  const toast = useToast()
  const [agency, setAgency] = useState(defaultAgency || opts.agencies.find(a => a.status === 'active')?.id || '')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)

  const run = async e => {
    e?.preventDefault()
    if (!agency || !file) { setErr('Choose the agency and a CSV file'); return }
    setBusy(true); setErr(''); setResult(null)
    try {
      const r = await importWorkers(agency, file)
      setResult(r.data)
      if (r.data?.created) { toast.success(`${r.data.created} worker${r.data.created === 1 ? '' : 's'} added`); onDone() }
    } catch (e2) { setErr(friendlyError(e2, 'Import failed')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title="Import contract workers" icon="upload_file" onClose={onClose} busy={busy} width={560}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{result ? 'Done' : 'Cancel'}</button>
        <button type="submit" form="import-form" className="btn btn-primary" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button>
      </>}>
      <form id="import-form" onSubmit={run} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <Field label="Agency" value={agency} onChange={setAgency}
          options={[{ value: '', label: 'Choose…' }, ...opts.agencies.filter(a => a.status === 'active').map(a => ({ value: a.id, label: a.name }))]} />
        <div>
          <FieldLabel htmlFor="cw-import-file">CSV file</FieldLabel>
          <input id="cw-import-file" type="file" accept=".csv,text/csv" className="form-input" onChange={e => setFile(e.target.files?.[0] || null)} />
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            Columns: name, employee_id, worker_code, trade, phone, contract_number, branch, department, start_date, rate_per_day, id_proof_type, id_proof_number.{' '}
            <button type="button" onClick={() => downloadWorkerTemplate().catch(() => {})} style={{ background: 'none', border: 'none', padding: 0, color: '#5b58e8', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>
              Download template
            </button>
          </div>
        </div>
        {result && (
          <div role="status" style={{ fontSize: 13 }}>
            <strong>{result.created}</strong> added{result.errors?.length ? `, ${result.errors.length} skipped:` : '.'}
            {result.errors?.length > 0 && (
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, maxHeight: 180, overflowY: 'auto', color: 'var(--danger)', fontSize: 12 }}>
                {result.errors.map((x, i) => <li key={i}>Row {x.row}: {x.error}</li>)}
              </ul>
            )}
          </div>
        )}
      </form>
    </Modal>
  )
}
