import React, { useState, useEffect } from 'react'
import { getSubscription, getInvoices } from '../api/client'

function UsageBar({ label, used, max, unit = '', colorClass = 'accent' }) {
  const pct = Math.min(Math.round((used / max) * 100), 100)
  return (
    <div className="usage-bar-container">
      <div className="usage-bar-header">
        <span>{label}</span>
        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
          {unit ? `${used} ${unit} / ${max} ${unit}` : `${used} / ${max}`}
        </span>
      </div>
      <div className="usage-bar-track">
        <div className={`usage-bar-fill ${colorClass}`} style={{ width: `${pct}%` }} />
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, textAlign: 'right' }}>{pct}% used</div>
    </div>
  )
}

export default function Subscription() {
  const [sub, setSub] = useState(null)
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([getSubscription(), getInvoices()])
      .then(([s, inv]) => {
        setSub(s.data)
        setInvoices(inv.data)
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="loading-spinner"><div className="spinner" /><p>Loading subscription...</p></div>
  if (!sub) return <div className="page-content"><p>No subscription found.</p></div>

  const features = sub.features || []
  const usage = sub.usage || {}
  const endDate = sub.end_date ? new Date(sub.end_date) : null
  const endStr = endDate ? endDate.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'
  const daysLeft = endDate ? Math.ceil((endDate - new Date()) / (1000 * 60 * 60 * 24)) : '—'

  return (
    <div>
      <div className="cmd-bar">
        <button className="cmd-btn primary">
          <span className="material-icons">upgrade</span>
          Upgrade Plan
        </button>
        <div className="cmd-separator" />
        <button className="cmd-btn">
          <span className="material-icons">receipt</span>
          Download All Invoices
        </button>
      </div>

      <div className="page-content">
        {/* Plan Hero */}
        <div className="subscription-hero">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
            <div style={{ flex: 1 }}>
              <div className="sub-plan-badge">
                <span className="material-icons" style={{ fontSize: 14 }}>workspace_premium</span>
                {sub.plan_name}
              </div>
              <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 8 }}>
                Full-featured HR suite for growing teams
              </div>
              <div className="sub-price">
                ₹{sub.price?.toLocaleString('en-IN')}
                <span className="sub-price-period"> / month</span>
              </div>
              <div className="sub-expiry">
                Valid until {endStr} · {typeof daysLeft === 'number' ? `${daysLeft} days remaining` : ''}
              </div>
              <div className="sub-features">
                {features.slice(0, 6).map((f, i) => (
                  <span key={i} className="sub-feature-tag">✓ {f}</span>
                ))}
              </div>
              <div className="sub-actions">
                <button className="sub-btn-primary">Renew Plan</button>
                <button className="sub-btn-secondary">View All Features</button>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '12px 20px', marginBottom: 12 }}>
                <div style={{ fontSize: 11, opacity: 0.7, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Members</div>
                <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>
                  {sub.active_members} / {sub.max_members}
                </div>
              </div>
              <div style={{ background: 'rgba(247,201,72,0.2)', border: '1px solid rgba(247,201,72,0.4)', borderRadius: 8, padding: '8px 16px', fontSize: 12 }}>
                Status: <strong style={{ color: '#f7c948' }}>{sub.status?.toUpperCase()}</strong>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          {/* Usage */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>data_usage</span>
              <span className="card-title">Usage Overview</span>
            </div>
            <div className="card-body">
              {usage.members && (
                <UsageBar
                  label="Active Members"
                  used={usage.members.used}
                  max={usage.members.max}
                  colorClass={usage.members.used / usage.members.max > 0.8 ? 'danger' : 'accent'}
                />
              )}
              {usage.storage && (
                <UsageBar
                  label="Document Storage"
                  used={usage.storage.used}
                  max={usage.storage.max}
                  unit="GB"
                  colorClass="success"
                />
              )}
              {usage.geo_checkins && (
                <UsageBar
                  label="Geo Check-ins"
                  used={usage.geo_checkins.used}
                  max={usage.geo_checkins.max}
                  colorClass="warning"
                />
              )}
              {usage.api_calls && (
                <UsageBar
                  label="API Calls"
                  used={usage.api_calls.used}
                  max={usage.api_calls.max}
                  colorClass="accent"
                />
              )}
            </div>
          </div>

          {/* Payment Method */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>credit_card</span>
              <span className="card-title">Payment Method</span>
            </div>
            <div className="card-body">
              <div className="payment-card">
                <div className="card-chip">
                  <div className="chip-cell" />
                  <div className="chip-cell" />
                  <div className="chip-cell" />
                  <div className="chip-cell" />
                </div>
                <div className="card-number">•••• •••• •••• 4242</div>
                <div className="card-footer-row">
                  <div>
                    <div className="card-label">Card Holder</div>
                    <div className="card-value">VYOM AI PVT LTD</div>
                  </div>
                  <div>
                    <div className="card-label">Expires</div>
                    <div className="card-value">08/28</div>
                  </div>
                  <div className="card-network">VISA</div>
                </div>
              </div>
              <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary btn-sm">
                  <span className="material-icons" style={{ fontSize: 14 }}>edit</span>
                  Update Card
                </button>
                <button className="btn btn-ghost btn-sm">
                  <span className="material-icons" style={{ fontSize: 14 }}>add</span>
                  Add Card
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Invoices */}
        <div className="table-container">
          <div className="table-header">
            <span className="material-icons" style={{ color: 'var(--accent)' }}>receipt_long</span>
            <h3>Billing History</h3>
          </div>
          <table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map(inv => (
                <tr key={inv.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{inv.invoice_number}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {new Date(inv.date).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })}
                  </td>
                  <td>{inv.description}</td>
                  <td style={{ fontWeight: 600 }}>₹{inv.amount?.toLocaleString('en-IN')}</td>
                  <td>
                    <span className={`tag ${inv.status === 'paid' ? 'tag-success' : 'tag-warning'}`}>
                      {inv.status}
                    </span>
                  </td>
                  <td>
                    <button className="btn btn-ghost btn-sm">
                      <span className="material-icons" style={{ fontSize: 14 }}>download</span>
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
