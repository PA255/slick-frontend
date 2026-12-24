import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { usePermissions } from '../../hooks/usePermissions'
import { getUsers, listTeams } from '../users/api'
import { listBranches, listDepartments, listShifts, listRotations, reviewCounts } from './api'
import { asList } from './ui'
import TodayTab from './TodayTab'
import RosterTab from './RosterTab'
import RulesTab from './RulesTab'
import PunchesTab from './PunchesTab'
import ReportsTab from './ReportsTab'
import SetupTab from './SetupTab'
import ReviewTab from './ReviewTab'
import HistoryTab from './HistoryTab'

/** Reference data every tab needs: shifts, rotations, branches, departments, employees, teams. */
function useShiftOptions() {
  const [opts, setOpts] = useState({ shifts: [], rotations: [], branches: [], departments: [], users: [], teams: [] })
  const reload = useCallback(async () => {
    const [s, r, b, d, u, t] = await Promise.allSettled([
      listShifts(), listRotations(), listBranches(), listDepartments(), getUsers(), listTeams(),
    ])
    const val = x => (x.status === 'fulfilled' ? asList(x.value) : [])
    setOpts({
      shifts: val(s), rotations: val(r), branches: val(b), departments: val(d),
      users: val(u).filter(x => x.status !== 'inactive'),
      teams: val(t),
    })
  }, [])
  useEffect(() => { reload() }, [reload])
  return [opts, reload]
}

export default function Shifts() {
  const perms = usePermissions()
  const canManage = perms.canManageShifts
  const [params, setParams] = useSearchParams()
  const [tab, setTabState] = useState(() => params.get('tab') || 'today')
  const [opts, reloadOpts] = useShiftOptions()
  const [openReviews, setOpenReviews] = useState(0)

  // Keep ?tab= in the URL so notification links (/app/shifts?tab=review) and refreshes land on the right tab.
  const setTab = useCallback(t => {
    setTabState(t)
    setParams(p => { const n = new URLSearchParams(p); if (t === 'today') n.delete('tab'); else n.set('tab', t); return n }, { replace: true })
  }, [setParams])
  useEffect(() => {
    const t = params.get('tab') || 'today'
    setTabState(prev => (prev === t ? prev : t))
  }, [params])

  const refreshCounts = useCallback(() => {
    reviewCounts().then(r => setOpenReviews(r.data?.total || 0)).catch(() => {})
  }, [])
  useEffect(() => { refreshCounts() }, [refreshCounts])
  const onCountsChanged = useCallback(c => {
    if (c) setOpenReviews(c.total || 0)
    document.dispatchEvent(new Event('slick:review-changed'))
  }, [])

  const tabs = [
    { key: 'today',   label: 'Today',       icon: 'today' },
    { key: 'review',  label: 'Review',      icon: 'fact_check', badge: openReviews },
    { key: 'roster',  label: 'Roster',      icon: 'calendar_view_week' },
    { key: 'rules',   label: 'Shift rules', icon: 'rule' },
    { key: 'punches', label: 'Punches',     icon: 'fingerprint' },
    { key: 'reports', label: 'Reports',     icon: 'summarize' },
    { key: 'history', label: 'History',     icon: 'history' },
    ...(canManage ? [{ key: 'setup', label: 'Branches', icon: 'apartment' }] : []),
  ]

  return (
    <div style={{ padding: '20px 24px 40px', maxWidth: 1400, margin: '0 auto' }}>
      <header className="settings-header">
        <div>
          <p className="settings-eyebrow">Workforce</p>
          <h1 className="settings-title">Shifts</h1>
          <p className="settings-sub">Set shift rules, plan who works when, and let Slick match every punch to the right shift.</p>
        </div>
      </header>

      <div className="people-tabs" role="tablist" aria-label="Shift sections" style={{ marginBottom: 20 }}>
        {tabs.map(t => (
          <button type="button" key={t.key} role="tab" aria-selected={tab === t.key}
            className={`people-tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
            <span className="material-icons" aria-hidden="true">{t.icon}</span>{t.label}
            {t.badge > 0 && (
              <span aria-label={`${t.badge} open`} style={{ marginLeft: 6, minWidth: 18, height: 18, padding: '0 6px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'today'   && <TodayTab opts={opts} onGoTo={setTab} />}
        {tab === 'review'  && <ReviewTab onCountsChanged={onCountsChanged} />}
        {tab === 'roster'  && <RosterTab opts={opts} canManage={canManage} />}
        {tab === 'rules'   && <RulesTab opts={opts} canManage={canManage} onChanged={reloadOpts} />}
        {tab === 'punches' && <PunchesTab opts={opts} canManage={canManage} />}
        {tab === 'reports' && <ReportsTab opts={opts} onGoTo={setTab} />}
        {tab === 'history' && <HistoryTab />}
        {tab === 'setup' && canManage && <SetupTab opts={opts} onChanged={reloadOpts} />}
      </div>
    </div>
  )
}
