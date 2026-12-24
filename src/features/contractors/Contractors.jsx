import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { usePermissions } from '../../hooks/usePermissions'
import { friendlyError } from '../../lib/axios'
import { getUsers } from '../users/api'
import { listBranches } from '../shifts/api'
import { listAgencies, listContracts, getDocumentTypes } from './api'
import { asList, Empty, ErrorBar, Loading } from './shared'
import OverviewTab from './OverviewTab'
import AgenciesTab from './AgenciesTab'
import WorkersTab from './WorkersTab'
import AttendanceTab from './AttendanceTab'
import DocumentsTab from './DocumentsTab'
import BillingTab from './BillingTab'

/** Reference data the tabs share: agencies, contracts, branches, supervisors, document types. */
function useOptions() {
  const [state, setState] = useState({ loading: true, denied: null, error: '', agencies: [], contracts: [], branches: [], users: [], docTypes: null })
  const reload = useCallback(async () => {
    const [a, c, b, u, d] = await Promise.allSettled([listAgencies(), listContracts(), listBranches(), getUsers(), getDocumentTypes()])
    const val = x => (x.status === 'fulfilled' ? asList(x.value) : [])
    if (a.status === 'rejected') {
      const st = a.reason?.response?.status
      setState(s => ({
        ...s, loading: false,
        denied: st === 403 ? friendlyError(a.reason, "You don't have access to contractor management") : null,
        error: st === 403 ? '' : friendlyError(a.reason, "Couldn't load contractors"),
      }))
      return
    }
    setState({
      loading: false, denied: null, error: '',
      agencies: val(a), contracts: val(c), branches: val(b),
      users: val(u).filter(x => x.status !== 'inactive' && x.worker_type !== 'contract'),
      docTypes: d.status === 'fulfilled' ? d.value.data : null,
    })
  }, [])
  useEffect(() => { reload() }, [reload])
  return [state, reload]
}

const TABS = [
  { key: 'overview',   label: 'Overview',            icon: 'insights' },
  { key: 'agencies',   label: 'Agencies & contracts', icon: 'handshake' },
  { key: 'workers',    label: 'Workers',             icon: 'engineering' },
  { key: 'attendance', label: 'Attendance',          icon: 'fact_check' },
  { key: 'documents',  label: 'Documents',           icon: 'folder_shared' },
  { key: 'billing',    label: 'Billing',             icon: 'receipt_long' },
]

export default function Contractors() {
  const perms = usePermissions()
  const [params, setParams] = useSearchParams()
  const [tab, setTabState] = useState(() => params.get('tab') || 'overview')
  const [opts, reload] = useOptions()

  const setTab = useCallback(t => {
    setTabState(t)
    setParams(p => { const n = new URLSearchParams(p); if (t === 'overview') n.delete('tab'); else n.set('tab', t); return n }, { replace: true })
  }, [setParams])
  useEffect(() => {
    const t = params.get('tab') || 'overview'
    setTabState(prev => (prev === t ? prev : t))
  }, [params])

  let body
  if (opts.loading) body = <Loading />
  else if (opts.denied) body = (
    <Empty icon="lock" title="Contractor management isn't available"
      sub={`${opts.denied}. Ask your admin for the "Manage Contractors" permission, or check that your plan includes the contractor workforce module.`} />
  )
  else if (opts.error) body = <ErrorBar message={opts.error} onRetry={reload} />
  else body = (
    <div role="tabpanel">
      {tab === 'overview'   && <OverviewTab opts={opts} onGoTo={setTab} />}
      {tab === 'agencies'   && <AgenciesTab opts={opts} onChanged={reload} />}
      {tab === 'workers'    && <WorkersTab opts={opts} onChanged={reload} />}
      {tab === 'attendance' && <AttendanceTab opts={opts} />}
      {tab === 'documents'  && <DocumentsTab opts={opts} />}
      {tab === 'billing'    && <BillingTab opts={opts} isAdmin={perms.isAdmin || perms.isCEO} />}
    </div>
  )

  return (
    <div style={{ padding: '20px 24px 40px', maxWidth: 1400, margin: '0 auto' }}>
      <header className="settings-header">
        <div>
          <p className="settings-eyebrow">Workforce</p>
          <h1 className="settings-title">Contractors</h1>
          <p className="settings-sub">Labour agencies, their contracts and workers, paperwork, attendance and per-day billing — kept separate from employee payroll.</p>
        </div>
      </header>

      {!opts.loading && !opts.denied && (
        <div className="people-tabs" role="tablist" aria-label="Contractor sections" style={{ marginBottom: 20 }}>
          {TABS.map(t => (
            <button type="button" key={t.key} role="tab" aria-selected={tab === t.key}
              className={`people-tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
              <span className="material-icons" aria-hidden="true">{t.icon}</span>{t.label}
            </button>
          ))}
        </div>
      )}
      {body}
    </div>
  )
}
