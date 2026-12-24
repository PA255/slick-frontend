import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import {
  listBills, previewBill, createBill, getBill, approveBill, disputeBill, reopenBill, deleteBill, reconcileBill, exportBill,
} from './api'
import {
  card, td, th, addDays, inr, num, today, Chip, DateRange, Empty, ErrorBar, Field, FieldLabel, FLAG_LABELS, Kpi, Loading,
  Modal, ModalError, SectionHead, Select, fmtDay,
} from './shared'

const STATUS = { draft: { label: 'Draft', color: '#64748b' }, approved: { label: 'Approved', color: '#16a34a' }, disputed: { label: 'Disputed', color: '#dc2626' } }
const longDate = { day: 'numeric', month: 'short', year: 'numeric' }
const period = r => `${fmtDay(r.period_start, longDate)} – ${fmtDay(r.period_end, longDate)}`

export default function BillingTab({ opts, isAdmin }) {
  const [agency, setAgency] = useState('')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState(null)

  const load = useCallback(() => {
    setError('')
    listBills(agency ? { contractor_id: agency } : {}).then(r => setRows(Array.isArray(r.data) ? r.data : []))
      .catch(e => setError(friendlyError(e, "Couldn't load bills")))
  }, [agency])
  useEffect(() => { load() }, [load])

  if (openId) return <BillDetail id={openId} isAdmin={isAdmin} onBack={() => { setOpenId(null); load() }} />

  return (
    <div>
      <SectionHead title="Agency billing"
        sub="Bills are worked out per worker-day from Slick attendance: present or late = 1 day, half day = the contract's half-day factor, at the worker's own rate or the contract rate. This is separate from employee payroll — contract workers never appear on payslips.">
        <Select label="Agency" value={agency} onChange={setAgency}
          options={[{ value: '', label: 'All agencies' }, ...opts.agencies.map(a => ({ value: a.id, label: a.name }))]} />
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)} disabled={!opts.agencies.length}>
          <span className="material-icons" aria-hidden="true">add</span>New bill
        </button>
      </SectionHead>

      <ErrorBar message={error} onRetry={load} />
      {rows === null ? (!error && <Loading />) : rows.length === 0 ? (
        <Empty icon="receipt_long" title="No bills yet" sub="Create a bill for an agency and period, compare it with the agency's own muster, then approve it." />
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>Agency</th><th style={th}>Period</th><th style={{ ...th, textAlign: 'right' }}>Workers</th>
              <th style={{ ...th, textAlign: 'right' }}>Worker-days</th><th style={{ ...th, textAlign: 'right' }}>Claimed</th>
              <th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={th}>Status</th><th style={th}><span className="sr-only">Open</span></th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td style={td}><strong>{r.contractor_name}</strong></td>
                  <td style={td}>{period(r)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{r.workers}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{num(r.worker_days)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    {r.claimed_days != null ? <>{num(r.claimed_days)}{r.difference_days ? <span style={{ color: r.difference_days > 0 ? '#dc2626' : '#d97706', marginLeft: 4, fontSize: 11 }}>({r.difference_days > 0 ? '+' : ''}{num(r.difference_days)})</span> : null}</> : '—'}
                  </td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{inr(r.amount)}</td>
                  <td style={td}>
                    <Chip label={STATUS[r.status]?.label || r.status} color={STATUS[r.status]?.color} />
                    {r.open_reviews > 0 && <span style={{ marginLeft: 4 }}><Chip label={`${r.open_reviews} in review`} color="#7c3aed" /></span>}
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(r.id)}>Open</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <NewBillModal opts={opts} defaultAgency={agency} onClose={() => setCreating(false)}
          onCreated={id => { setCreating(false); setOpenId(id) }} />
      )}
    </div>
  )
}

function lastMonth() {
  const d = new Date()
  const s = new Date(d.getFullYear(), d.getMonth() - 1, 1)
  const e = new Date(d.getFullYear(), d.getMonth(), 0)
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  return { start: iso(s), end: iso(e) }
}

function NewBillModal({ opts, defaultAgency, onClose, onCreated }) {
  const toast = useToast()
  const [agency, setAgency] = useState(defaultAgency || opts.agencies[0]?.id || '')
  const [range, setRange] = useState(lastMonth)
  const [notes, setNotes] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const yesterday = addDays(today(), -1)

  useEffect(() => { setPreview(null) }, [agency, range])

  const runPreview = async () => {
    if (!agency) { setErr('Choose the agency'); return }
    if (range.end > today()) { setErr("A billing period can't end in the future"); return }
    setBusy(true); setErr('')
    try { const r = await previewBill({ contractor_id: agency, ...range }); setPreview(r.data) }
    catch (e) { setErr(friendlyError(e, "Couldn't work out the bill")) }
    finally { setBusy(false) }
  }
  const create = async () => {
    setBusy(true); setErr('')
    try {
      const r = await createBill({ contractor_id: Number(agency), ...range, notes: notes || null })
      toast.success('Bill created as a draft')
      onCreated(r.data.id)
    } catch (e) { setErr(friendlyError(e, "Couldn't create the bill")) }
    finally { setBusy(false) }
  }

  return (
    <Modal title="New agency bill" icon="receipt_long" onClose={onClose} busy={busy} width={760}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        {preview
          ? <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>{busy ? 'Creating…' : 'Create draft bill'}</button>
          : <button type="button" className="btn btn-primary" onClick={runPreview} disabled={busy}>{busy ? 'Working out…' : 'Preview'}</button>}
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ModalError message={err} />
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div>
            <FieldLabel>Agency</FieldLabel>
            <Select label="Agency" value={agency} onChange={setAgency} options={opts.agencies.map(a => ({ value: a.id, label: a.name }))} />
          </div>
          <div>
            <FieldLabel>Period (up to 93 days)</FieldLabel>
            <DateRange start={range.start} end={range.end} max={yesterday} onChange={(s, e) => setRange({ start: s, end: e })} />
          </div>
        </div>
        <Field label="Notes" value={notes} onChange={setNotes} placeholder="Optional, e.g. the agency's invoice number" />
        {preview && <BillSummary bill={preview} />}
        {preview && <Lines lines={preview.lines} />}
      </div>
    </Modal>
  )
}

function BillSummary({ bill }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 10 }}>
      <Kpi icon="engineering" label="Workers billed" value={bill.workers} />
      <Kpi icon="event_available" label="Worker-days" value={num(bill.worker_days)} tone="#16a34a" />
      <Kpi icon="schedule" label="Hours (OT)" value={`${num(bill.hours)} (${num(bill.overtime_hours)})`} tone="#0891b2" />
      <Kpi icon="currency_rupee" label="Amount" value={inr(bill.amount)} tone="#ea580c" />
      {bill.claimed_days != null && <Kpi icon="compare_arrows" label="Agency claimed" value={`${num(bill.claimed_days)} days`} tone={bill.difference_days ? '#dc2626' : '#16a34a'} />}
      {bill.open_reviews > 0 && <Kpi icon="fact_check" label="Days still in review" value={bill.open_reviews} tone="#7c3aed" />}
    </div>
  )
}

function Lines({ lines }) {
  const claimed = lines.some(l => l.claimed_days !== undefined)
  if (!lines.length) return <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No workers from this agency were deployed in the period.</div>
  return (
    <div style={{ ...card, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>
          <th style={th}>Worker</th><th style={{ ...th, textAlign: 'right' }}>Full</th><th style={{ ...th, textAlign: 'right' }}>Half</th>
          <th style={{ ...th, textAlign: 'right' }}>Worker-days</th><th style={{ ...th, textAlign: 'right' }}>Rate</th>
          <th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={{ ...th, textAlign: 'right' }}>Hours</th><th style={{ ...th, textAlign: 'right' }}>OT h</th>
          {claimed && <><th style={{ ...th, textAlign: 'right' }}>Claimed</th><th style={{ ...th, textAlign: 'right' }}>Diff</th></>}
          <th style={th}>Flags</th>
        </tr></thead>
        <tbody>
          {lines.map(l => (
            <tr key={l.user_id}>
              <td style={td}><strong>{l.name}</strong><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l.employee_id}{l.worker_code ? ` · ${l.worker_code}` : ''}{l.trade ? ` · ${l.trade}` : ''}</div></td>
              <td style={{ ...td, textAlign: 'right' }}>{l.full_days}</td>
              <td style={{ ...td, textAlign: 'right' }}>{l.half_days}</td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{num(l.worker_days)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{inr(l.rate_per_day)}</td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{inr(l.amount)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{num(l.hours)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{num(l.overtime_hours)}</td>
              {claimed && <>
                <td style={{ ...td, textAlign: 'right' }}>{l.claimed_days !== undefined ? num(l.claimed_days) : '—'}</td>
                <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: !l.difference_days ? '#16a34a' : l.difference_days > 0 ? '#dc2626' : '#d97706' }}>
                  {l.difference_days === undefined ? '—' : l.difference_days > 0 ? `+${num(l.difference_days)}` : num(l.difference_days)}
                </td>
              </>}
              <td style={{ ...td, whiteSpace: 'normal' }}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {(l.flags || []).map(f => {
                    const meta = FLAG_LABELS[f] || { label: f, color: '#64748b' }
                    const extra = f === 'outside_contract' ? ` (${l.unbilled_days?.length || 0} days)` : f === 'open_review' ? ` (${l.review_days?.length || 0} days)` : ''
                    return <Chip key={f} label={meta.label + extra} color={meta.color} title={meta.tip} />
                  })}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function BillDetail({ id, isAdmin, onBack }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [bill, setBill] = useState(null)
  const [error, setError] = useState('')
  const [recon, setRecon] = useState(null)     // unknown_claims / mismatched_workers from the last upload
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError('')
    getBill(id).then(r => setBill(r.data)).catch(e => setError(friendlyError(e, "Couldn't load the bill")))
  }, [id])
  useEffect(() => { load() }, [load])

  const act = async (fn, msg, opts) => {
    if (opts) { const ok = await confirm(opts); if (!ok) return false }
    setBusy(true)
    try { await fn(); toast.success(msg); return true }
    catch (e) { toast.error(friendlyError(e, 'That didn\'t work')); return false }
    finally { setBusy(false) }
  }
  const approve = () => act(() => approveBill(id), 'Bill approved', {
    title: 'Approve this bill?',
    message: bill.open_reviews > 0
      ? `${bill.open_reviews} billed days still have open attendance reviews. Approving locks the period so it can't be billed again.`
      : 'Approving locks the period so the same days can\'t be billed again.',
    confirmLabel: 'Approve',
  }).then(ok => ok && load())
  const dispute = () => act(() => disputeBill(id), 'Marked as disputed').then(ok => ok && load())
  const reopen = () => act(() => reopenBill(id), 'Bill reopened as a draft', { title: 'Reopen this approved bill?', message: 'It goes back to draft and its days can be billed again.', confirmLabel: 'Reopen' }).then(ok => ok && load())
  const remove = () => act(() => deleteBill(id), 'Bill deleted', { title: 'Delete this draft bill?', message: 'You can create it again later.', confirmLabel: 'Delete', danger: true }).then(ok => ok && onBack())
  const exportCsv = () => exportBill(id).catch(e => toast.error(friendlyError(e, "Couldn't export the bill")))

  const upload = async file => {
    if (!file) return
    setBusy(true)
    try {
      const r = await reconcileBill(id, file)
      setRecon({ unknown: r.data.unknown_claims || [], mismatched: r.data.mismatched_workers || 0 })
      setBill(b => ({ ...b, ...r.data }))
      toast.success("Compared with the agency's muster")
    } catch (e) { toast.error(friendlyError(e, "Couldn't read the agency's muster")) }
    finally { setBusy(false) }
  }

  if (error) return <ErrorBar message={error} onRetry={load} />
  if (!bill) return <Loading />
  const approved = bill.status === 'approved'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}><span className="material-icons" aria-hidden="true">arrow_back</span>All bills</button>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', flex: 1 }}>
          {bill.contractor_name} · {period(bill)} <Chip label={STATUS[bill.status]?.label || bill.status} color={STATUS[bill.status]?.color} />
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv}><span className="material-icons" aria-hidden="true">download</span>Export CSV</button>
        {!approved && (
          <label className="btn btn-ghost btn-sm" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            <span className="material-icons" aria-hidden="true">compare_arrows</span>Compare agency muster
            <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} disabled={busy}
              onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        )}
        {!approved && bill.status !== 'disputed' && <button type="button" className="btn btn-ghost btn-sm" onClick={dispute} disabled={busy}>Dispute</button>}
        {!approved && <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={remove} disabled={busy}>Delete</button>}
        {!approved && <button type="button" className="btn btn-primary btn-sm" onClick={approve} disabled={busy}>Approve</button>}
        {approved && isAdmin && <button type="button" className="btn btn-ghost btn-sm" onClick={reopen} disabled={busy}>Reopen</button>}
      </div>

      {approved && bill.approved_at && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Approved on {new Date(bill.approved_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. {isAdmin ? '' : 'Only an admin can reopen it.'}</div>
      )}
      {bill.notes && <div style={{ fontSize: 13, color: 'var(--text-primary)' }}><strong>Notes:</strong> {bill.notes}</div>}

      <BillSummary bill={bill} />

      {!approved && bill.claimed_days == null && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          To check the agency's invoice, upload their muster as a CSV with columns <code>employee_id</code> (or <code>worker_code</code>) and <code>days</code>.
        </div>
      )}
      {recon && (recon.mismatched > 0 || recon.unknown.length > 0) && (
        <div role="status" style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--warning-bg)', border: '1px solid var(--warning)', fontSize: 13 }}>
          {recon.mismatched > 0 && <div>{recon.mismatched} worker{recon.mismatched === 1 ? '' : 's'} differ from the agency's claim — see the Diff column.</div>}
          {recon.unknown.length > 0 && (
            <div>Not found in Slick: {recon.unknown.map(u => `${u.identifier} (${num(u.claimed_days)} days)`).join(', ')}</div>
          )}
        </div>
      )}
      {recon && recon.mismatched === 0 && recon.unknown.length === 0 && (
        <div role="status" style={{ fontSize: 13, color: '#16a34a' }}>The agency's muster matches Slick's attendance.</div>
      )}

      <Lines lines={bill.lines || []} />
    </div>
  )
}
