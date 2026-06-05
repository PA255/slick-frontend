import React, { useState, useEffect, useCallback } from 'react'
import { getLeave, approveLeave, rejectLeave, getLeaveBalance, createLeave } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../hooks/usePermissions'

function initials(name) {
  return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U'
}

const FLOW_STEPS = [
  { label: 'Request Submitted', sub: 'Employee submits leave' },
  { label: 'Manager Review',    sub: 'Direct manager approves' },
  { label: 'HR Verification',   sub: 'HR checks balance' },
  { label: 'Final Approval',    sub: 'CEO / Admin approves' },
]

function LeaveTypeBadge({ type }) {
  const map = { casual: 'tag-info', sick: 'tag-success', earned: 'tag-warning', unpaid: 'tag-danger' }
  return <span className={`tag ${map[type] || 'tag-neutral'}`}>{type}</span>
}

function StatusTag({ status }) {
  const map = { pending: 'tag-warning', approved: 'tag-success', rejected: 'tag-danger' }
  return <span className={`tag ${map[status] || 'tag-neutral'}`}>{status}</span>
}

const EMPTY_APPLY = {
  leave_type: 'casual',
  start_date: '',
  end_date: '',
  reason: '',
}

export default function LeaveManagement() {
  const { user } = useAuth()
  const perms = usePermissions()

  const [pending,     setPending]     = useState([])
  const [allLeave,    setAllLeave]    = useState([])
  const [balance,     setBalance]     = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [actionId,    setActionId]    = useState(null)
  const [activeTab,   setActiveTab]   = useState(perms.canApproveLeave ? 'approvals' : 'my-requests')
  const [showApply,   setShowApply]   = useState(false)
  const [applyForm,   setApplyForm]   = useState(EMPTY_APPLY)
  const [applying,    setApplying]    = useState(false)
  const [applyErr,    setApplyErr]    = useState('')

  // Calculate days from date range
  const calcDays = (start, end) => {
    if (!start || !end) return 0
    return Math.max(1, Math.ceil((new Date(end) - new Date(start)) / 86400000) + 1)
  }

  const load = useCallback(() => {
    setLoading(true)
    const uid = user?.id
    Promise.all([
      getLeave('pending'),
      getLeave(),
      uid ? getLeaveBalance(uid) : Promise.resolve({ data: null }),
    ]).then(([p, all, b]) => {
      setPending(p.data || [])
      setAllLeave(all.data || [])
      setBalance(b.data)
    }).catch(console.error).finally(() => setLoading(false))
  }, [user?.id])

  useEffect(() => { load() }, [load])

  const handleApprove = async (id) => {
    setActionId(id)
    try {
      await approveLeave(id)
      load()
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to approve')
    } finally {
      setActionId(null)
    }
  }

  const handleReject = async (id) => {
    setActionId(id)
    try {
      await rejectLeave(id)
      load()
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to reject')
    } finally {
      setActionId(null)
    }
  }

  const handleApplyLeave = async () => {
    if (!applyForm.start_date || !applyForm.end_date) {
      setApplyErr('Please select start and end dates')
      return
    }
    if (new Date(applyForm.end_date) < new Date(applyForm.start_date)) {
      setApplyErr('End date cannot be before start date')
      return
    }
    setApplying(true)
    setApplyErr('')
    try {
      const days = calcDays(applyForm.start_date, applyForm.end_date)
      await createLeave({
        user_id: user?.id,
        leave_type: applyForm.leave_type,
        start_date: applyForm.start_date,
        end_date: applyForm.end_date,
        days,
        reason: applyForm.reason || undefined,
      })
      setShowApply(false)
      setApplyForm(EMPTY_APPLY)
      load()
    } catch (err) {
      setApplyErr(err?.response?.data?.detail || 'Failed to apply for leave')
    } finally {
      setApplying(false)
    }
  }

  // My own requests
  const myRequests = allLeave.filter(lr => lr.user_id === user?.id)
  const history = allLeave.filter(lr => lr.status !== 'pending')

  // Stage for flow visualization
  const stageNum = pending.length > 0 ? Math.max(...pending.map(p => p.stage)) : 1

  const tabs = []
  if (perms.canApproveLeave) tabs.push({ key: 'approvals', label: `Pending Approvals`, count: pending.length })
  tabs.push({ key: 'my-requests', label: 'My Requests', count: myRequests.length })
  if (perms.canViewAllLeave) tabs.push({ key: 'all-history', label: 'All History', count: history.length })

  return (
    <div>
      {/* Command bar */}
      <div className="cmd-bar">
        <button className="cmd-btn primary" onClick={() => { setApplyForm(EMPTY_APPLY); setApplyErr(''); setShowApply(true) }}>
          <span className="material-icons">add</span>
          Apply for Leave
        </button>
        <div className="cmd-separator" />
        <button className="cmd-btn" onClick={load}>
          <span className="material-icons">refresh</span>
          Refresh
        </button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          {pending.length} pending approval{pending.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="page-content">
        {/* Tab strip */}
        <div style={{ display: 'flex', gap: 4, padding: '0 24px 16px', borderBottom: '1px solid var(--border)' }}>
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                padding: '6px 16px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: activeTab === tab.key ? 600 : 400,
                background: activeTab === tab.key ? 'var(--accent)' : 'transparent',
                color: activeTab === tab.key ? '#fff' : 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {tab.label}
              {tab.count > 0 && (
                <span style={{
                  background: activeTab === tab.key ? 'rgba(255,255,255,0.25)' : 'var(--border-strong)',
                  color: activeTab === tab.key ? '#fff' : 'var(--text-muted)',
                  fontSize: 10,
                  padding: '1px 6px',
                  borderRadius: 10,
                  fontWeight: 700,
                }}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="leave-grid">
          {/* Left panel: tab content */}
          <div>
            {/* TAB: Pending Approvals */}
            {activeTab === 'approvals' && (
              <div className="table-container">
                <div className="table-header">
                  <span className="material-icons" style={{ color: 'var(--warning)' }}>pending_actions</span>
                  <h3>Pending Approvals</h3>
                  <span className="tag tag-warning">{pending.length}</span>
                </div>
                {loading ? (
                  <div className="loading-spinner"><div className="spinner" /></div>
                ) : pending.length === 0 ? (
                  <div className="empty-state">
                    <span className="material-icons">check_circle</span>
                    <p>No pending approvals</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Type</th>
                        <th>Dates</th>
                        <th>Days</th>
                        <th>Stage</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pending.map(lr => (
                        <tr key={lr.id}>
                          <td>
                            <div className="member-cell">
                              <div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>
                                {initials(lr.user_name)}
                              </div>
                              <div>
                                <div className="member-name">{lr.user_name}</div>
                                <div className="member-email" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{lr.reason}</div>
                              </div>
                            </div>
                          </td>
                          <td><LeaveTypeBadge type={lr.leave_type} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                            {' → '}
                            {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                          </td>
                          <td style={{ fontWeight: 600, textAlign: 'center' }}>{lr.days}</td>
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'center' }}>
                              {[1, 2, 3, 4].map(s => (
                                <div key={s} style={{
                                  width: 8, height: 8, borderRadius: '50%',
                                  background: s <= lr.stage ? 'var(--accent)' : 'var(--border-strong)',
                                }} />
                              ))}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Step {lr.stage}/4</div>
                          </td>
                          <td>
                            <div className="action-btns">
                              <button
                                className="btn btn-success btn-sm"
                                onClick={() => handleApprove(lr.id)}
                                disabled={actionId === lr.id}
                              >
                                <span className="material-icons" style={{ fontSize: 14 }}>check</span>
                                Approve
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                onClick={() => handleReject(lr.id)}
                                disabled={actionId === lr.id}
                              >
                                <span className="material-icons" style={{ fontSize: 14 }}>close</span>
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB: My Requests */}
            {activeTab === 'my-requests' && (
              <div className="table-container">
                <div className="table-header">
                  <span className="material-icons" style={{ color: 'var(--accent)' }}>person</span>
                  <h3>My Leave Requests</h3>
                  <span className="tag tag-neutral">{myRequests.length}</span>
                </div>
                {loading ? (
                  <div className="loading-spinner"><div className="spinner" /></div>
                ) : myRequests.length === 0 ? (
                  <div className="empty-state">
                    <span className="material-icons">event_available</span>
                    <p>You have no leave requests yet</p>
                    <button
                      className="btn btn-primary"
                      style={{ marginTop: 12 }}
                      onClick={() => { setApplyForm(EMPTY_APPLY); setApplyErr(''); setShowApply(true) }}
                    >
                      Apply for Leave
                    </button>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Dates</th>
                        <th>Days</th>
                        <th>Reason</th>
                        <th>Status</th>
                        <th>Applied On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {myRequests.map(lr => (
                        <tr key={lr.id}>
                          <td><LeaveTypeBadge type={lr.leave_type} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                            {' → '}
                            {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                          </td>
                          <td style={{ fontWeight: 600, textAlign: 'center' }}>{lr.days}</td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {lr.reason || '—'}
                          </td>
                          <td><StatusTag status={lr.status} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {lr.created_at
                              ? new Date(lr.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB: All History (admin/hr/ceo) */}
            {activeTab === 'all-history' && (
              <div className="table-container">
                <div className="table-header">
                  <span className="material-icons" style={{ color: 'var(--text-muted)' }}>history</span>
                  <h3>All Leave History</h3>
                  <span className="tag tag-neutral">{history.length}</span>
                </div>
                {loading ? (
                  <div className="loading-spinner"><div className="spinner" /></div>
                ) : history.length === 0 ? (
                  <div className="empty-state">
                    <span className="material-icons">inbox</span>
                    <p>No leave history yet</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Type</th>
                        <th>Dates</th>
                        <th>Days</th>
                        <th>Status</th>
                        <th>Applied On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.slice(0, 20).map(lr => (
                        <tr key={lr.id}>
                          <td>
                            <div className="member-cell">
                              <div className="member-avatar" style={{ background: 'var(--accent)', width: 28, height: 28, fontSize: 11 }}>
                                {initials(lr.user_name)}
                              </div>
                              <div className="member-name">{lr.user_name}</div>
                            </div>
                          </td>
                          <td><LeaveTypeBadge type={lr.leave_type} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {new Date(lr.start_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                            {' → '}
                            {new Date(lr.end_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                          </td>
                          <td style={{ textAlign: 'center' }}>{lr.days}</td>
                          <td><StatusTag status={lr.status} /></td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {lr.created_at
                              ? new Date(lr.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>

          {/* Right panel: Balance + Flow */}
          <div>
            {/* Leave Balance Cards */}
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-header">
                <span className="material-icons" style={{ color: 'var(--accent)' }}>account_balance_wallet</span>
                <span className="card-title">Leave Balance — FY 2025-26</span>
              </div>
              <div style={{ padding: '12px 16px' }}>
                {[
                  { type: 'casual', label: 'Casual Leave',  value: balance?.casual ?? '—',  color: 'casual' },
                  { type: 'sick',   label: 'Sick Leave',    value: balance?.sick   ?? '—',  color: 'sick' },
                  { type: 'earned', label: 'Earned Leave',  value: balance?.earned ?? '—',  color: 'earned' },
                  { type: 'unpaid', label: 'Unpaid Leave',  value: balance?.unpaid ?? '—',  color: 'unpaid' },
                ].map(item => (
                  <div key={item.type} className={`leave-balance-card ${item.color}`} style={{ marginBottom: 10 }}>
                    <div className="leave-balance-number">{item.value}</div>
                    <div className="leave-balance-type">{item.label} remaining</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Approval Flow */}
            <div className="card">
              <div className="card-header">
                <span className="material-icons" style={{ color: 'var(--accent)' }}>account_tree</span>
                <span className="card-title">Approval Flow</span>
              </div>
              <div className="approval-flow">
                {FLOW_STEPS.map((step, i) => {
                  const stepNum = i + 1
                  const isDone    = stepNum < stageNum
                  const isCurrent = stepNum === stageNum
                  return (
                    <div key={i} className={`flow-step${isDone ? ' done' : ''}`}>
                      <div className={`flow-dot${isDone ? ' done' : isCurrent ? ' current' : ''}`}>
                        {isDone
                          ? <span className="material-icons" style={{ fontSize: 14 }}>check</span>
                          : stepNum}
                      </div>
                      <div>
                        <div className="flow-step-label">{step.label}</div>
                        <div className="flow-step-sub">{step.sub}</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Apply Leave Modal */}
      {showApply && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowApply(false)}>
          <div className="modal">
            <div className="modal-header">
              <h3>Apply for Leave</h3>
              <button className="modal-close" onClick={() => setShowApply(false)}>
                <span className="material-icons">close</span>
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Leave Type</label>
                <select
                  className="form-select"
                  value={applyForm.leave_type}
                  onChange={e => setApplyForm({ ...applyForm, leave_type: e.target.value })}
                >
                  <option value="casual">Casual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="earned">Earned Leave</option>
                  <option value="unpaid">Unpaid Leave</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Start Date *</label>
                  <input
                    className="form-input"
                    type="date"
                    value={applyForm.start_date}
                    onChange={e => setApplyForm({ ...applyForm, start_date: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">End Date *</label>
                  <input
                    className="form-input"
                    type="date"
                    value={applyForm.end_date}
                    min={applyForm.start_date}
                    onChange={e => setApplyForm({ ...applyForm, end_date: e.target.value })}
                  />
                </div>
              </div>
              {applyForm.start_date && applyForm.end_date && (
                <div style={{
                  background: 'var(--surface-alt)',
                  borderRadius: 6,
                  padding: '8px 12px',
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  marginBottom: 8,
                }}>
                  Duration: <strong>{calcDays(applyForm.start_date, applyForm.end_date)} day{calcDays(applyForm.start_date, applyForm.end_date) !== 1 ? 's' : ''}</strong>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Reason (optional)</label>
                <textarea
                  className="form-input"
                  style={{ minHeight: 72, resize: 'vertical' }}
                  value={applyForm.reason}
                  onChange={e => setApplyForm({ ...applyForm, reason: e.target.value })}
                  placeholder="Briefly describe the reason for your leave..."
                />
              </div>
              {applyErr && (
                <p style={{ color: 'var(--danger)', fontSize: 13, marginTop: 4 }}>{applyErr}</p>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowApply(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleApplyLeave} disabled={applying}>
                {applying ? 'Submitting…' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
