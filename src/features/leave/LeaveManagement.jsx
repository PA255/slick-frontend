import React, { useState, useEffect, useCallback, useRef } from 'react'
import { getLeave, approveLeave, rejectLeave, getLeaveBalance, createLeave, getAllBalances, exportLeaveBalancesPdf, getActivePolicy } from './api'
import { useAuth } from '../../context/AuthContext'
import { useConfirm } from '../../context/ConfirmContext'
import { financialYearLabel, todayISO, toLocalISO } from '../../lib/dates'
import { friendlyError } from '../../lib/axios'
import { usePermissions } from '../../hooks/usePermissions'
import LeavePolicy from './LeavePolicy'
import HolidayCalendar from './HolidayCalendar'

function initials(name) { return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U' }
function hashColor(str='') {
  let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff
  const PALETTE = ['#3431cc','#7c3aed','#0891b2','#059669','#d97706','#db2777','#dc2626','#0284c7']
  return PALETTE[Math.abs(h) % PALETTE.length]
}

// Approval chain: the org's leave policy decides how many of these levels a request passes (1–3)
const FLOW_STEPS = [
  { label: 'Request submitted', sub: 'Employee applies for leave' },
  { label: 'Manager review',    sub: 'Reporting manager approves (HR, if there is no manager)' },
  { label: 'HR verification',   sub: 'HR checks dates and balance' },
  { label: 'Final approval',    sub: 'Admin or CEO signs off' },
]

/** Dots for submitted + each approval level, filled up to where the request is now. */
function StageProgress({ lr }) {
  const levels = lr.levels || 1
  const total = levels + 1
  const filled = lr.status === 'approved' ? total : Math.min(lr.stage || 1, total)
  const done = Math.max(0, filled - 1)
  return (
    <div className="leave-stage" title={(lr.steps || []).map(s => `${s.label}: ${s.action} by ${s.name}`).join('\n') || undefined}>
      <div className="leave-stage-dots" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <span key={i} className={i < filled ? 'is-done' : ''} />)}
      </div>
      <div className="leave-stage-text">
        {lr.status === 'pending' ? `${lr.current_step || 'Waiting'} · ${done}/${levels} approved` : `${levels} level${levels !== 1 ? 's' : ''}`}
      </div>
    </div>
  )
}

function LeaveTypeBadge({ type }) {
  const map = { casual: 'tag-info', sick: 'tag-success', earned: 'tag-warning', unpaid: 'tag-danger' }
  return <span className={`tag ${map[type] || 'tag-neutral'}`}>{type}</span>
}

function StatusTag({ status }) {
  const map = { pending: 'tag-warning', approved: 'tag-success', rejected: 'tag-danger' }
  return <span className={`tag ${map[status] || 'tag-neutral'}`}>{status}</span>
}

/** Status plus where a pending request sits and who has signed off so far. */
function RequestStatus({ lr }) {
  const approvedBy = (lr.steps || []).filter(s => s.action === 'approved').map(s => s.name)
  return (
    <div>
      <StatusTag status={lr.status} />
      {lr.status === 'pending' && lr.current_step && <div className="leave-status-note">With {lr.current_step.toLowerCase()}</div>}
      {approvedBy.length > 0 && lr.status !== 'rejected' && <div className="leave-status-note">Approved by {approvedBy.join(' → ')}</div>}
    </div>
  )
}

const EMPTY_APPLY = { leave_type: 'casual', start_date: '', end_date: '', reason: '' }

// Fallback entitlements (match the backend's system-default policy) until the active policy loads
const DEFAULT_MAX = { casual: 12, sick: 12, earned: 15 }
const HISTORY_PREVIEW = 20

function LoadError({ message, onRetry }) {
  return (
    <div className="empty-state" role="alert">
      <span className="material-icons" aria-hidden="true" style={{ color: 'var(--danger)' }}>cloud_off</span>
      <p>{message}</p>
      <button type="button" className="btn btn-secondary" style={{ marginTop: 12 }} onClick={onRetry}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>Retry
      </button>
    </div>
  )
}

const TYPE_CONFIG = {
  casual: { label: 'Casual',  color: '#3431cc', bg: 'rgba(52,49,204,0.1)',   icon: 'beach_access'   },
  sick:   { label: 'Sick',    color: '#059669', bg: 'rgba(5,150,105,0.1)',   icon: 'medical_services' },
  earned: { label: 'Earned',  color: '#d97706', bg: 'rgba(217,119,6,0.1)',  icon: 'savings'         },
  unpaid: { label: 'Unpaid',  color: '#dc2626', bg: 'rgba(220,38,38,0.1)',  icon: 'money_off'       },
}

function BalanceBar({ value, max = 15, color, showValue = true }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0
  const bg = pct > 60 ? 'var(--success)' : pct > 30 ? 'var(--warning)' : 'var(--danger)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}
        aria-label={`${value} of ${max} days left`}
        style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--surface-3)', overflow: 'hidden' }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: bg, borderRadius: 3, transition: 'width 0.3s' }} />
      </div>
      {showValue && (
        <span style={{ fontSize: 12, fontWeight: 700, color, minWidth: 18, textAlign: 'right' }} title={`${value} of ${max} days`}>{value}</span>
      )}
    </div>
  )
}

export default function LeaveManagement() {
  const { user } = useAuth()
  const perms = usePermissions()
  const confirm = useConfirm()

  const [pending,          setPending]          = useState([])
  const [allLeave,         setAllLeave]         = useState([])
  const [balance,          setBalance]          = useState(null)
  const [loading,          setLoading]          = useState(true)
  const [loadErr,          setLoadErr]          = useState(false)
  const [maxDays,          setMaxDays]          = useState(DEFAULT_MAX)
  const [approvalLevels,   setApprovalLevels]   = useState(2)
  const [showAllHistory,   setShowAllHistory]   = useState(false)
  const [actionId,         setActionId]         = useState(null)
  const [activeTab,        setActiveTab]        = useState(perms.canApproveLeave ? 'approvals' : 'my-requests')
  const [showApply,        setShowApply]        = useState(false)
  const [applyForm,        setApplyForm]        = useState(EMPTY_APPLY)
  const [applying,         setApplying]         = useState(false)
  const [applyErr,         setApplyErr]         = useState('')

  // Leave balances tab state
  const [balances,         setBalances]         = useState([])
  const [balancesLoading,  setBalancesLoading]  = useState(false)
  const [balancesErr,      setBalancesErr]      = useState(false)
  const [balSearch,        setBalSearch]        = useState('')
  const [balDept,          setBalDept]          = useState('all')
  const [exportingPdf,     setExportingPdf]     = useState(false)
  const tableRef = useRef(null)

  // Working days (Mon–Fri). The server makes the final count and also removes public holidays.
  const calcDays = (start, end) => {
    if (!start || !end || end < start) return 0
    let n = 0
    for (let d = new Date(start + 'T00:00:00'); toLocalISO(d) <= end; d.setDate(d.getDate() + 1)) {
      const dow = d.getDay()
      if (dow !== 0 && dow !== 6) n++
    }
    return n
  }

  const load = useCallback(() => {
    setLoading(true); setLoadErr(false)
    const uid = user?.id
    Promise.all([
      getLeave('pending'),
      getLeave(),
      uid ? getLeaveBalance(uid) : Promise.resolve({ data: null }),
    ])
      .then(([p, all, b]) => { setPending(p.data || []); setAllLeave(all.data || []); setBalance(b.data) })
      .catch(() => setLoadErr(true)) // interceptor already toasts; inline error replaces the misleading empty state
      .finally(() => setLoading(false))
    // Entitlement maxima for the balance bars come from the active policy (non-fatal if it fails)
    getActivePolicy()
      .then(r => {
        const pol = r.data
        if (pol?.approval_levels) setApprovalLevels(Math.min(3, Math.max(1, Number(pol.approval_levels))))
        if (pol) setMaxDays({
          casual: Number(pol.casual_days) || DEFAULT_MAX.casual,
          sick:   Number(pol.sick_days)   || DEFAULT_MAX.sick,
          earned: Number(pol.earned_days) || DEFAULT_MAX.earned,
        })
      })
      .catch(() => {})
  }, [user?.id])

  const loadBalances = useCallback(async () => {
    setBalancesLoading(true); setBalancesErr(false)
    try { const r = await getAllBalances(); setBalances(r.data || []) }
    catch { setBalancesErr(true) }
    finally { setBalancesLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (activeTab === 'balances' && perms.canViewLeaveBalances) {
      loadBalances()
    }
  }, [activeTab, perms.canViewLeaveBalances, loadBalances])

  const handleApprove = async (id) => {
    setActionId(id)
    try { await approveLeave(id); load() }
    catch { /* interceptor shows the error toast */ }
    finally { setActionId(null) }
  }

  const handleReject = async (lr) => {
    const ok = await confirm({
      title: 'Reject leave request?',
      message: `${lr.user_name || 'This employee'}'s ${lr.leave_type} leave request (${lr.days} day${lr.days !== 1 ? 's' : ''}) will be rejected. This cannot be undone.`,
      confirmLabel: 'Reject',
      danger: true,
    })
    if (!ok) return
    setActionId(lr.id)
    try { await rejectLeave(lr.id); load() }
    catch { /* interceptor shows the error toast */ }
    finally { setActionId(null) }
  }

  const handleApplyLeave = async () => {
    if (applying) return
    if (!applyForm.start_date || !applyForm.end_date) { setApplyErr('Please select start and end dates'); return }
    if (new Date(applyForm.end_date) < new Date(applyForm.start_date)) { setApplyErr('End date cannot be before start date'); return }
    setApplying(true); setApplyErr('')
    try {
      const days = calcDays(applyForm.start_date, applyForm.end_date)
      await createLeave({ user_id: user?.id, leave_type: applyForm.leave_type, start_date: applyForm.start_date, end_date: applyForm.end_date, days, reason: applyForm.reason || undefined })
      setShowApply(false); setApplyForm(EMPTY_APPLY); load()
    } catch (err) { setApplyErr(friendlyError(err, 'Failed to apply for leave')) }
    finally { setApplying(false) }
  }

  const myRequests = allLeave.filter(lr => lr.user_id === user?.id)
  const needsAction = pending.filter(lr => lr.can_act)          // waiting on *my* step
  const waitingOnOthers = pending.filter(lr => !lr.can_act && lr.user_id !== user?.id)
  const history    = allLeave.filter(lr => lr.status !== 'pending')

  // Filtered balances — must be defined before exportPdf
  const uniqueDepts = ['all', ...new Set(balances.map(b => b.department).filter(d => d && d !== '—'))]
  const filteredBalances = balances.filter(b => {
    const matchName = !balSearch || b.name?.toLowerCase().includes(balSearch.toLowerCase()) || b.employee_id?.toLowerCase().includes(balSearch.toLowerCase())
    const matchDept = balDept === 'all' || b.department === balDept
    return matchName && matchDept
  })

  // PDF export for leave balances
  const exportPdf = useCallback(async () => {
    if (exportingPdf || filteredBalances.length === 0) return
    setExportingPdf(true)
    try {
      const generated = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
      const res = await exportLeaveBalancesPdf({
        members:   filteredBalances,
        org_name:  user?.org_name || 'Organisation',
        generated,
      })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `leave-balances-${todayISO()}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      // axios interceptor shows error toast
    } finally {
      setExportingPdf(false)
    }
  }, [exportingPdf, filteredBalances, user])

  // Summary stats
  const totalMembers  = filteredBalances.length
  const avgCasual     = totalMembers ? Math.round(filteredBalances.reduce((s,b) => s + (b.casual || 0), 0) / totalMembers) : 0
  const avgSick       = totalMembers ? Math.round(filteredBalances.reduce((s,b) => s + (b.sick || 0),   0) / totalMembers) : 0
  const avgEarned     = totalMembers ? Math.round(filteredBalances.reduce((s,b) => s + (b.earned || 0), 0) / totalMembers) : 0
  const lowBalanceCount = filteredBalances.filter(b => b.total < 10).length

  const tabs = []
  if (perms.canApproveLeave) tabs.push({ key: 'approvals',   label: 'Pending Approvals', count: needsAction.length })
  tabs.push(                            { key: 'my-requests', label: 'My Requests',       count: myRequests.length })
  if (perms.canViewAllLeave)       tabs.push( { key: 'all-history', label: 'All History',    count: history.length })
  if (perms.canViewLeaveBalances)  tabs.push( { key: 'balances',    label: 'Leave Balances', count: 0 })
  if (perms.canManagePolicy) tabs.push( { key: 'policy',      label: 'Leave Policy',      count: 0 })
  tabs.push(                            { key: 'holidays',    label: 'Holiday Calendar',  count: 0 })

  useEffect(() => {
    if (!showApply) return
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.confirm-overlay')) setShowApply(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showApply])

  const isBalancesTab = activeTab === 'balances'
  const fyLabel = balance?.fy_year ? `FY ${balance.fy_year}` : financialYearLabel()
  const visibleHistory = showAllHistory ? history : history.slice(0, HISTORY_PREVIEW)
  const hideGrid = activeTab === 'policy' || activeTab === 'holidays' || isBalancesTab

  return (
    <div>
      <div className="page-content">
        {/* ── Page header ── */}
        <header className="settings-header">
          <div>
            <p className="settings-eyebrow">Time off · {fyLabel}</p>
            <h1 className="settings-title">Leave</h1>
            <p className="settings-sub">Your balances, requests and team approvals in one place.</p>
          </div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {isBalancesTab && perms.canViewLeaveBalances ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={exportPdf} disabled={exportingPdf || balancesLoading}>
                  <span className="material-icons" aria-hidden="true">picture_as_pdf</span>{exportingPdf ? 'Exporting…' : 'Export PDF'}
                </button>
                <button type="button" className="icon-btn" onClick={loadBalances} disabled={balancesLoading} aria-label="Refresh leave balances" title="Refresh">
                  <span className="material-icons" aria-hidden="true">refresh</span>
                </button>
              </>
            ) : (
              <button type="button" className="icon-btn" onClick={load} disabled={loading} aria-label="Refresh leave data" title="Refresh">
                <span className="material-icons" aria-hidden="true">refresh</span>
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => { setApplyForm(EMPTY_APPLY); setApplyErr(''); setShowApply(true) }}>
              <span className="material-icons" aria-hidden="true">add</span>Apply for leave
            </button>
          </div>
        </header>

        {/* ── My balance at a glance (all tabs) ── */}
        <section className="leave-summary" aria-label="My leave balance">
          {[
            { type:'casual', max:maxDays.casual },
            { type:'sick',   max:maxDays.sick },
            { type:'earned', max:maxDays.earned },
            { type:'unpaid', max:0 },
          ].map(({ type, max }) => {
            const cfg = TYPE_CONFIG[type]
            const val = balance ? (balance[type] ?? 0) : null
            return (
              <div key={type} className="leave-summary-tile">
                <div className="leave-summary-head">
                  <span className="leave-summary-icon" style={{ background: cfg.bg, color: cfg.color }} aria-hidden="true">
                    <span className="material-icons">{cfg.icon}</span>
                  </span>
                  {cfg.label} leave
                </div>
                <div className="leave-summary-value">
                  {val !== null ? val : '—'}
                  <span>{max > 0 ? `of ${max} days left` : 'days taken'}</span>
                </div>
                {val !== null && max > 0 && <BalanceBar value={val} max={max} color={cfg.color} showValue={false} />}
              </div>
            )
          })}
          {perms.canApproveLeave && (
            <button
              type="button"
              className={`leave-summary-tile leave-summary-action${needsAction.length > 0 ? ' has-items' : ''}`}
              onClick={() => setActiveTab('approvals')}
            >
              <div className="leave-summary-head">
                <span className="leave-summary-icon" aria-hidden="true"><span className="material-icons">pending_actions</span></span>
                Awaiting your approval
              </div>
              <div className="leave-summary-value">
                {loading ? '…' : needsAction.length}
                <span>{needsAction.length === 1 ? 'request' : 'requests'}</span>
              </div>
              <span className="leave-summary-cta">{needsAction.length > 0 ? 'Review now' : 'All caught up'}<span className="material-icons" aria-hidden="true">arrow_forward</span></span>
            </button>
          )}
        </section>

        {/* Tab bar */}
        <div role="tablist" aria-label="Leave sections" className="people-tabs" style={{ marginBottom: 18 }}>
          {tabs.map(tab => (
            <button key={tab.key} type="button" role="tab" aria-selected={activeTab === tab.key} onClick={() => setActiveTab(tab.key)} className={`people-tab${activeTab === tab.key ? ' active' : ''}`}>
              {tab.label}
              {tab.count > 0 && <span className="people-tab-count">{tab.count}</span>}
            </button>
          ))}
        </div>

        {/* Policy tab */}
        {activeTab === 'policy' && <div><LeavePolicy canManage={perms.canManagePolicy} /></div>}

        {/* Holidays tab */}
        {activeTab === 'holidays' && <div><HolidayCalendar canManage={perms.canManageHolidays} /></div>}

        {/* ── Leave Balances tab ── */}
        {isBalancesTab && (
          <div style={{ paddingBottom: 32 }}>

            {/* Summary cards */}
            {!balancesLoading && filteredBalances.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
                {[
                  { label: 'Avg Casual', value: avgCasual, ...TYPE_CONFIG.casual },
                  { label: 'Avg Sick',   value: avgSick,   ...TYPE_CONFIG.sick   },
                  { label: 'Avg Earned', value: avgEarned, ...TYPE_CONFIG.earned  },
                  { label: 'Low Balance (<10 days)', value: lowBalanceCount, color: 'var(--danger)', bg: 'var(--danger-bg)', icon: 'warning' },
                ].map(item => (
                  <div key={item.label} style={{ background: item.bg, border: '1px solid var(--border)', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="material-icons" aria-hidden="true" style={{ color: item.color, fontSize: 22 }}>{item.icon}</span>
                    <div>
                      <div style={{ fontSize: 24, fontWeight: 800, color: item.color, lineHeight: 1 }}>{item.value}</div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginTop: 3, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{item.label}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Filters */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                <span className="material-icons" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 17, color: 'var(--text-muted)', pointerEvents: 'none' }} aria-hidden="true">search</span>
                <input
                  className="form-input"
                  aria-label="Search members by name or employee ID"
                  style={{ paddingLeft: 38, height: 38 }}
                  placeholder="Search by name or employee ID…"
                  value={balSearch}
                  onChange={e => setBalSearch(e.target.value)}
                />
              </div>
              <select
                className="form-select"
                aria-label="Filter by department"
                style={{ width: 200, height: 38 }}
                value={balDept}
                onChange={e => setBalDept(e.target.value)}
              >
                {uniqueDepts.map(d => <option key={d} value={d}>{d === 'all' ? 'All Departments' : d}</option>)}
              </select>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {filteredBalances.length} member{filteredBalances.length !== 1 ? 's' : ''}
              </div>
            </div>

            {/* Table */}
            {balancesLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, gap: 12, color: 'var(--text-muted)' }}>
                <div className="spinner" style={{ width: 20, height: 20 }} />Loading balances…
              </div>
            ) : balancesErr ? (
              <LoadError message="Couldn't load leave balances." onRetry={loadBalances} />
            ) : filteredBalances.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 60, gap: 12, color: 'var(--text-muted)' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 48, opacity: 0.3 }}>account_balance_wallet</span>
                <div style={{ fontWeight: 600 }}>{balSearch || balDept !== 'all' ? 'No matching members' : 'No leave balance data'}</div>
              </div>
            ) : (
              <div ref={tableRef} style={{ background: 'var(--surface)', borderRadius: 14, border: '1px solid var(--border)', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-alt)' }}>
                      <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border)' }}>Member</th>
                      <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border)' }}>Department</th>
                      {['casual', 'sick', 'earned', 'unpaid'].map(t => (
                        <th key={t} style={{ padding: '12px 16px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: TYPE_CONFIG[t].color, textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border)', minWidth: 90 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                            <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>{TYPE_CONFIG[t].icon}</span>
                            {TYPE_CONFIG[t].label}
                          </div>
                        </th>
                      ))}
                      <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border)', minWidth: 80 }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBalances.map((b, idx) => {
                      const total      = b.total
                      const totalColor = total >= 30 ? '#10b981' : total >= 15 ? '#f59e0b' : '#ef4444'
                      return (
                        <tr key={b.user_id} style={{ background: idx % 2 === 0 ? 'var(--surface)' : 'var(--surface-alt)', borderBottom: '1px solid var(--border)' }}>
                          {/* Member */}
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div style={{ width: 34, height: 34, borderRadius: '50%', background: hashColor(b.name), color: 'white', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                {initials(b.name)}
                              </div>
                              <div>
                                <div style={{ fontWeight: 600, fontSize: 13 }}>{b.name}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{b.employee_id}</div>
                              </div>
                            </div>
                          </td>
                          {/* Department */}
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{b.department}</div>
                          </td>
                          {/* Casual */}
                          <td style={{ padding: '12px 16px' }}>
                            <BalanceBar value={b.casual} max={maxDays.casual} color={TYPE_CONFIG.casual.color} />
                          </td>
                          {/* Sick */}
                          <td style={{ padding: '12px 16px' }}>
                            <BalanceBar value={b.sick} max={maxDays.sick} color={TYPE_CONFIG.sick.color} />
                          </td>
                          {/* Earned */}
                          <td style={{ padding: '12px 16px' }}>
                            <BalanceBar value={b.earned} max={maxDays.earned} color={TYPE_CONFIG.earned.color} />
                          </td>
                          {/* Unpaid */}
                          <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: b.unpaid > 0 ? '#ef4444' : 'var(--text-muted)' }}>{b.unpaid}</span>
                          </td>
                          {/* Total */}
                          <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                            <span style={{ display: 'inline-block', background: `${totalColor}18`, color: totalColor, fontWeight: 700, fontSize: 14, borderRadius: 8, padding: '3px 12px', border: `1px solid ${totalColor}33` }}>
                              {total}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Legend */}
            {!balancesErr && filteredBalances.length > 0 && (
              <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#10b981', display: 'inline-block' }}/> ≥30 days — Good</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#f59e0b', display: 'inline-block' }}/> 15–29 days — Moderate</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#ef4444', display: 'inline-block' }}/> &lt;15 days — Low</span>
                <span style={{ marginLeft: 'auto' }}>{fyLabel}</span>
              </div>
            )}
          </div>
        )}

        {/* Main leave grid (all other tabs except policy/holidays/balances) */}
        <div className="leave-grid" style={{ display: hideGrid ? 'none' : undefined }}>
          <div>
            {activeTab === 'approvals' && (
              <div className="table-container">
                <div className="table-header"><span className="material-icons" aria-hidden="true" style={{ color: 'var(--warning)' }}>pending_actions</span><h3>Needs your approval</h3><span className="tag tag-warning">{needsAction.length}</span></div>
                {loading ? <div className="loading-spinner"><div className="spinner" /></div>
                  : loadErr ? <LoadError message="Couldn't load pending approvals." onRetry={load} />
                  : needsAction.length === 0 ? <div className="empty-state"><span className="material-icons" aria-hidden="true">check_circle</span><p>Nothing waiting on you</p></div>
                  : <table>
                    <thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Stage</th><th>Actions</th></tr></thead>
                    <tbody>
                      {needsAction.map(lr => (
                        <tr key={lr.id}>
                          <td><div className="member-cell"><div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>{initials(lr.user_name)}</div><div><div className="member-name">{lr.user_name}</div><div className="member-email" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{lr.reason}</div></div></div></td>
                          <td><LeaveTypeBadge type={lr.leave_type} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} → {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</td>
                          <td style={{ fontWeight: 600, textAlign: 'center' }}>{lr.days}</td>
                          <td style={{ textAlign: 'center' }}><StageProgress lr={lr} /></td>
                          <td>
                            {lr.user_id === user?.id && !perms.isAdmin ? (
                              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>Own request</span>
                            ) : (
                              <div className="action-btns">
                                <button type="button" className="btn btn-success btn-sm" onClick={() => handleApprove(lr.id)} disabled={actionId === lr.id}><span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>{lr.is_final_step || perms.isAdmin || perms.isCEO ? 'check' : 'forward'}</span>{lr.is_final_step || perms.isAdmin || perms.isCEO ? 'Approve' : 'Approve & forward'}</button>
                                <button type="button" className="btn btn-danger btn-sm" onClick={() => handleReject(lr)} disabled={actionId === lr.id}><span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>close</span>Reject</button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>}
                {!loading && !loadErr && waitingOnOthers.length > 0 && (
                  <div className="leave-waiting">
                    <div className="leave-waiting-title">Waiting on others <span className="tag tag-neutral">{waitingOnOthers.length}</span></div>
                    <ul>
                      {waitingOnOthers.map(lr => (
                        <li key={lr.id}>
                          <span className="leave-waiting-name">{lr.user_name}</span>
                          <LeaveTypeBadge type={lr.leave_type} />
                          <span className="leave-waiting-dates">{new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} → {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} · {lr.days}d</span>
                          <StageProgress lr={lr} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {activeTab === 'my-requests' && (
              <div className="table-container">
                <div className="table-header"><span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)' }}>person</span><h3>My Leave Requests</h3><span className="tag tag-neutral">{myRequests.length}</span></div>
                {loading ? <div className="loading-spinner"><div className="spinner" /></div>
                  : loadErr ? <LoadError message="Couldn't load your leave requests." onRetry={load} />
                  : myRequests.length === 0 ? <div className="empty-state"><span className="material-icons" aria-hidden="true">event_available</span><p>You have no leave requests yet</p><button type="button" className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => { setApplyForm(EMPTY_APPLY); setApplyErr(''); setShowApply(true) }}>Apply for Leave</button></div>
                  : <table><thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Applied On</th></tr></thead><tbody>{myRequests.map(lr => (<tr key={lr.id}><td><LeaveTypeBadge type={lr.leave_type} /></td><td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} → {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</td><td style={{ fontWeight: 600, textAlign: 'center' }}>{lr.days}</td><td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lr.reason || '—'}</td><td><RequestStatus lr={lr} /></td><td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lr.created_at ? new Date(lr.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}</td></tr>))}</tbody></table>}
              </div>
            )}
            {activeTab === 'all-history' && (
              <div className="table-container">
                <div className="table-header"><span className="material-icons" aria-hidden="true" style={{ color: 'var(--text-muted)' }}>history</span><h3>All Leave History</h3><span className="tag tag-neutral">{history.length}</span></div>
                {loading ? <div className="loading-spinner"><div className="spinner" /></div>
                  : loadErr ? <LoadError message="Couldn't load leave history." onRetry={load} />
                  : history.length === 0 ? <div className="empty-state"><span className="material-icons" aria-hidden="true">inbox</span><p>No leave history yet</p></div>
                  : <table><thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th>Applied On</th></tr></thead><tbody>{visibleHistory.map(lr => (<tr key={lr.id}><td><div className="member-cell"><div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>{initials(lr.user_name)}</div><div className="member-name">{lr.user_name}</div></div></td><td><LeaveTypeBadge type={lr.leave_type} /></td><td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} → {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</td><td style={{ textAlign: 'center' }}>{lr.days}</td><td><RequestStatus lr={lr} /></td><td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lr.created_at ? new Date(lr.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}</td></tr>))}</tbody></table>}
                {!loading && !loadErr && history.length > HISTORY_PREVIEW && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text-muted)' }}>
                    <span>Showing {visibleHistory.length} of {history.length}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAllHistory(v => !v)}>
                      {showAllHistory ? 'Show fewer' : 'Show all'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          {(activeTab === 'approvals' || activeTab === 'my-requests') && (
            <section className="leave-flow" aria-label="How leave approval works">
              <span className="leave-flow-title">How approval works</span>
              <ol>
                {FLOW_STEPS.slice(0, approvalLevels + 1).map((step, i) => (
                  <li key={step.label}>
                    <span className="leave-flow-num" aria-hidden="true">{i + 1}</span>
                    <span><strong>{step.label}</strong><small>{step.sub}</small></span>
                  </li>
                ))}
              </ol>
              <small className="leave-flow-foot">Set by your leave policy ({approvalLevels} approval level{approvalLevels !== 1 ? 's' : ''}). Admins and CEOs can give final approval at any step.</small>
            </section>
          )}
        </div>
      </div>

      {showApply && (
        <div className="drawer-overlay" onClick={e => e.target === e.currentTarget && setShowApply(false)}>
          <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="apply-leave-title">
            <div className="drawer-header">
              <div className="drawer-title-section">
                <div className="drawer-section-label">Leave Request</div>
                <h2 id="apply-leave-title" className="drawer-title" style={{ margin: 0 }}>Apply for Leave</h2>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowApply(false)} style={{ width:34, height:34, borderRadius:8, border:'none', background:'var(--surface-alt)', color:'var(--text-secondary)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
              </button>
            </div>

            <div className="drawer-body">
              {/* Balance summary strip */}
              {balance && (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, marginBottom:20 }}>
                  {['casual','sick','earned','unpaid'].map(t => {
                    const cfg = TYPE_CONFIG[t]
                    return (
                      <div key={t} style={{ background:cfg.bg, borderRadius:10, padding:'10px 12px', textAlign:'center', border:`1px solid ${cfg.color}20` }}>
                        <div style={{ fontSize:18, fontWeight:800, color:cfg.color }}>{balance[t] ?? '—'}</div>
                        <div style={{ fontSize:10, fontWeight:600, color:cfg.color, opacity:0.75, marginTop:2, textTransform:'uppercase', letterSpacing:'0.04em' }}>{cfg.label}</div>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="form-group">
                <div className="form-label" id="apply-leave-type-label">Leave Type</div>
                <div role="radiogroup" aria-labelledby="apply-leave-type-label" style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                  {[['casual','Casual','beach_access'],['sick','Sick','medical_services'],['earned','Earned','savings'],['unpaid','Unpaid','money_off']].map(([val, label, icon]) => (
                    <button key={val} type="button" role="radio" aria-checked={applyForm.leave_type===val} onClick={() => setApplyForm({ ...applyForm, leave_type: val })}
                      style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', borderRadius:10, border:`2px solid ${applyForm.leave_type===val ? TYPE_CONFIG[val].color : 'var(--border)'}`, background: applyForm.leave_type===val ? TYPE_CONFIG[val].bg : 'var(--surface)', cursor:'pointer', transition:'all .15s' }}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:17, color:TYPE_CONFIG[val].color }}>{icon}</span>
                      <span style={{ fontSize:13, fontWeight: applyForm.leave_type===val ? 700 : 500, color: applyForm.leave_type===val ? TYPE_CONFIG[val].color : 'var(--text-secondary)' }}>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="apply-start-date">Start Date *</label>
                  <input id="apply-start-date" className="form-input" type="date" value={applyForm.start_date} onChange={e => setApplyForm({ ...applyForm, start_date: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="apply-end-date">End Date *</label>
                  <input id="apply-end-date" className="form-input" type="date" value={applyForm.end_date} min={applyForm.start_date} onChange={e => setApplyForm({ ...applyForm, end_date: e.target.value })} />
                </div>
              </div>

              {applyForm.start_date && applyForm.end_date && (
                <div style={{ background:'var(--accent-light)', border:'1px solid var(--border)', borderRadius:10, padding:'12px 14px', marginBottom:12, display:'flex', alignItems:'center', gap:10 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:18, color:'var(--accent)' }}>event</span>
                  <div>
                    <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)' }}>
                      {calcDays(applyForm.start_date, applyForm.end_date)} working day{calcDays(applyForm.start_date, applyForm.end_date) !== 1 ? 's' : ''} · weekends and public holidays aren't counted
                    </div>
                    <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                      {new Date(applyForm.start_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})} → {new Date(applyForm.end_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}
                    </div>
                  </div>
                </div>
              )}

              <div className="form-group">
                <label className="form-label" htmlFor="apply-reason" style={{ display:'flex', justifyContent:'space-between' }}>
                  <span>Reason</span>
                  <span aria-hidden="true" style={{ fontSize:11, color:'var(--text-muted)', fontWeight:400 }}>{applyForm.reason.length}/200</span>
                </label>
                <textarea
                  id="apply-reason"
                  className="form-input"
                  style={{ minHeight:90, resize:'vertical' }}
                  maxLength={200}
                  value={applyForm.reason}
                  onChange={e => setApplyForm({ ...applyForm, reason: e.target.value })}
                  placeholder="Briefly describe the reason for your leave…"
                />
              </div>

              {applyErr && (
                <div role="alert" style={{ display:'flex', alignItems:'center', gap:6, color:'var(--danger)', fontSize:13, background:'var(--danger-bg)', padding:'8px 12px', borderRadius:8 }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:14 }}>error_outline</span>{applyErr}
                </div>
              )}
            </div>

            <div className="drawer-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowApply(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleApplyLeave} disabled={applying}>
                {applying ? 'Submitting…' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
