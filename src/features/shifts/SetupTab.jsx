import React, { useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { createBranch, updateBranch, deleteBranch, setBranchMembers } from './api'
import { card, Empty, Field, Modal, ModalError, PeoplePicker } from './ui'

const TIMEZONES = [
  'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Dhaka', 'Asia/Kathmandu', 'Asia/Colombo', 'Asia/Tokyo',
  'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'Australia/Sydney', 'Africa/Nairobi', 'UTC',
]

const EMPTY = { name: '', code: '', address: '', timezone: '' }

export default function SetupTab({ opts, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(null)        // null | {id?, form}
  const [members, setMembers] = useState(null)  // branch

  const remove = async b => {
    const ok = await confirm({
      title: `Delete ${b.name}?`,
      message: `${b.employee_count} employee${b.employee_count === 1 ? '' : 's'} will have no branch, and shift assignments made to this branch are removed.`,
      confirmLabel: 'Delete', danger: true,
    })
    if (!ok) return
    try { await deleteBranch(b.id); toast.success('Branch deleted'); onChanged() }
    catch (e) { toast.error(friendlyError(e, 'Could not delete the branch')) }
  }

  const unassigned = opts.users.filter(u => !u.branch_id).length

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Branches</h2>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
            Sites or offices. A branch can have its own timezone, and you can assign a shift to everyone in a branch.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEdit({ form: { ...EMPTY } })}>
          <span className="material-icons" aria-hidden="true">add</span>New branch
        </button>
      </div>

      {opts.branches.length === 0 ? (
        <Empty icon="apartment" title="No branches yet" sub="Add your offices, factories or sites to plan shifts per location." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 14 }}>
          {opts.branches.map(b => (
            <article key={b.id} style={{ ...card, padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                <span className="material-icons" aria-hidden="true" style={{ color: '#5b58e8' }}>apartment</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {b.name}{b.code && <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>{b.code}</span>}
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{b.address || 'No address'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12 }}>
                <span><strong>{b.employee_count}</strong> employees</span>
                <span>{b.timezone || 'Organisation timezone'}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMembers(b)}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>group_add</span>Employees
                </button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${b.name}`}
                  onClick={() => setEdit({ id: b.id, form: { name: b.name, code: b.code || '', address: b.address || '', timezone: b.timezone || '' } })}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>edit</span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Delete ${b.name}`} onClick={() => remove(b)}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>delete</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {opts.branches.length > 0 && unassigned > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12 }}>{unassigned} employee{unassigned === 1 ? '' : 's'} not in any branch.</div>
      )}

      {edit && <BranchModal initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onChanged() }} />}
      {members && <MembersModal branch={members} users={opts.users} onClose={() => setMembers(null)} onSaved={() => { setMembers(null); onChanged() }} />}
    </div>
  )
}

function BranchModal({ initial, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState(initial.form)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => v => setF(p => ({ ...p, [k]: v }))

  const save = async () => {
    if (!f.name.trim()) { setErr('Name is required'); return }
    setBusy(true); setErr('')
    try {
      if (initial.id) await updateBranch(initial.id, f); else await createBranch(f)
      toast.success(initial.id ? 'Branch updated' : 'Branch created')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not save the branch')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={initial.id ? 'Edit branch' : 'New branch'} icon="apartment" onClose={onClose} busy={busy}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <ModalError message={err} />
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <Field label="Name" value={f.name} onChange={set('name')} required placeholder="e.g. Pune Plant" />
          <Field label="Code" value={f.code} onChange={set('code')} placeholder="PNQ" />
        </div>
        <Field label="Address" value={f.address} onChange={set('address')} />
        <Field label="Timezone" value={f.timezone} onChange={set('timezone')} list="branch-tz-list" placeholder="Same as organisation"
          hint="Punch times for this branch's employees are read in this timezone" />
        <datalist id="branch-tz-list">{TIMEZONES.map(z => <option key={z} value={z} />)}</datalist>
      </div>
    </Modal>
  )
}

function MembersModal({ branch, users, onClose, onSaved }) {
  const toast = useToast()
  const [selected, setSelected] = useState(users.filter(u => u.branch_id === branch.id).map(u => u.id))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const initial = new Set(users.filter(u => u.branch_id === branch.id).map(u => u.id))

  const save = async () => {
    setBusy(true); setErr('')
    try {
      const sel = new Set(selected)
      const removed = [...initial].filter(id => !sel.has(id))
      if (selected.length) await setBranchMembers(branch.id, selected)
      if (removed.length) await setBranchMembers(0, removed)
      toast.success('Branch employees updated')
      onSaved()
    } catch (e) { setErr(friendlyError(e, 'Could not update employees')) }
    finally { setBusy(false) }
  }

  const elsewhere = selected.filter(id => { const u = users.find(x => x.id === id); return u?.branch_id && u.branch_id !== branch.id }).length

  return (
    <Modal title={`Employees in ${branch.name}`} icon="group_add" onClose={onClose} busy={busy} width={520}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <ModalError message={err} />
      <PeoplePicker users={users} selected={selected} onChange={setSelected} height={300} />
      {elsewhere > 0 && <div style={{ fontSize: 12, color: 'var(--warning)', marginTop: 8 }}>{elsewhere} selected employee{elsewhere === 1 ? ' is' : 's are'} in another branch and will move here.</div>}
    </Modal>
  )
}
