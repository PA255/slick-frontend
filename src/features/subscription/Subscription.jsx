import React, { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../context/ToastContext'
import { createOrder, downloadInvoicePdf, scheduleDowngrade, cancelScheduled } from './api'
import { client, getHeaders, friendlyError } from '../../lib/axios'

// Silent variants of ./api calls: this screen renders its own error state / single message for these
const silent = () => ({ headers: getHeaders(), silent: true })
const fetchSubscription = () => client.get('/subscription',       silent())
const fetchInvoices     = () => client.get('/invoices',           silent())
const fetchCard         = () => client.get('/subscription/card',  silent())
const fetchPlans        = () => client.get('/subscription/plans', silent())
const fetchHistory      = () => client.get('/subscription/history', silent())

const MODULE_LABELS = {
  attendance: 'Attendance', time_tracking: 'Time tracking', leave: 'Leave', shifts: 'Shifts',
  salary: 'Finance & payroll', directory: 'Directory', notices: 'Notices', geofence: 'Geo check-in',
  exit: 'Exit management', devices: 'Devices', pm: 'Projects', contractors: 'Contractor workforce',
}
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'
const KIND_LABEL = { new: 'New', renewal: 'Renewal', upgrade: 'Upgrade', downgrade: 'Downgrade', change: 'Plan change' }
const EVENT_LABEL = {
  created: 'Workspace created', plan_linked: 'Linked to plan', plan_changed: 'Plan changed by Slick',
  upgrade: 'Upgraded', downgrade: 'Downgraded', downgrade_scheduled: 'Downgrade scheduled',
  downgrade_cancelled: 'Scheduled downgrade cancelled', renewal: 'Renewed', change: 'Plan changed',
  activated: 'Activated', deactivated: 'Deactivated', payment: 'Payment received',
}
const STATUS_STYLE = {
  active:   { label: 'Active',          color: '#22c55e' },
  past_due: { label: 'Payment overdue', color: '#f97316' },
  expired:  { label: 'Expired',         color: '#ef4444' },
  inactive: { label: 'Inactive',        color: '#94a3b8' },
}
const verifyPaymentSilent = (data) => client.post('/payments/verify', data, silent())
const saveCardSilent      = (data) => client.put('/subscription/card', data, silent())

// used/max as a 0–100 percentage; 0 when max is missing or zero
function usagePct(used, max) {
  const u = Number(used), m = Number(max)
  if (!Number.isFinite(u) || !Number.isFinite(m) || m <= 0) return 0
  return Math.min(Math.max(Math.round((u / m) * 100), 0), 100)
}

function loadRazorpayScript() {
  return new Promise(resolve => {
    if (window.Razorpay) { resolve(true); return }
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.onload  = () => resolve(true)
    s.onerror = () => resolve(false)
    document.body.appendChild(s)
  })
}

function PaymentCardDisplay({ card, onEdit, canEdit }) {
  return (
    <div>
      <div className="payment-card" style={{ position: 'relative' }}>
        <div className="card-chip">
          <div className="chip-cell" /><div className="chip-cell" />
          <div className="chip-cell" /><div className="chip-cell" />
        </div>
        {card ? (
          <>
            <div className="card-number">•••• •••• •••• {card.last_four}</div>
            <div className="card-footer-row">
              <div>
                <div className="card-label">Card Holder</div>
                <div className="card-value">{card.card_holder}</div>
              </div>
              <div>
                <div className="card-label">Expires</div>
                <div className="card-value">{card.expiry_month}/{String(card.expiry_year ?? '').slice(-2)}</div>
              </div>
              <div className="card-network" style={{ color: '#fff', fontWeight: 700 }}>{card.card_network}</div>
            </div>
          </>
        ) : (
          <div style={{ padding: '24px 0', textAlign: 'center', opacity: 0.6 }}>No card on file</div>
        )}
      </div>
      {canEdit && (
        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => onEdit(card || null)}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>edit</span>
            {card ? 'Update Card' : 'Add Card'}
          </button>
        </div>
      )}
    </div>
  )
}

const EMPTY_FORM = { card_holder: '', card_number: '', expiry_month: '', expiry_year: '', card_network: 'VISA' }

function CardModal({ initial, onClose, onSaved }) {
  const [form, setForm] = useState(
    initial
      ? { card_holder: initial.card_holder, card_number: `xxxxxxxxxxxx${initial.last_four}`,
          expiry_month: String(initial.expiry_month ?? '').padStart(2, '0'), expiry_year: String(initial.expiry_year ?? ''),
          card_network: initial.card_network }
      : EMPTY_FORM
  )
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setError('')
    const last4 = form.card_number.replace(/\s/g, '').slice(-4)
    if (!last4 || !/^\d{4}$/.test(last4)) { setError('Enter a valid card number (last 4 digits required)'); return }
    if (!form.card_holder.trim()) { setError('Card holder name is required'); return }
    if (!/^\d{2}$/.test(form.expiry_month) || parseInt(form.expiry_month) > 12) { setError('Enter expiry month as MM (01–12)'); return }
    if (!/^\d{4}$/.test(form.expiry_year)) { setError('Enter expiry year as YYYY'); return }

    setSaving(true)
    try {
      const res = await saveCardSilent({ ...form, card_number: last4 })
      onSaved(res.data.card)
    } catch (err) {
      setError(friendlyError(err, 'Failed to save card'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={() => { if (!saving) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="card-modal-title" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 id="card-modal-title">{initial ? 'Update Payment Card' : 'Add Payment Card'}</h3>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close" disabled={saving}><span className="material-icons" aria-hidden="true">close</span></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && <div className="alert alert-danger" role="alert" style={{ padding: '8px 12px', borderRadius: 6, fontSize: 13 }}>{error}</div>}
            <div className="form-group">
              <label className="form-label" htmlFor="card-holder">Card Holder Name</label>
              <input id="card-holder" className="form-control" autoComplete="cc-name" autoFocus value={form.card_holder}
                onChange={e => set('card_holder', e.target.value.toUpperCase())}
                placeholder="COMPANY NAME / HOLDER" required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="card-number">Card Number</label>
              <input id="card-number" className="form-control" inputMode="numeric" autoComplete="cc-number" aria-describedby="card-number-hint" value={form.card_number}
                onChange={e => set('card_number', e.target.value)}
                placeholder="•••• •••• •••• 1234" maxLength={19} required />
              <div id="card-number-hint" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Only last 4 digits are stored</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="card-month">Month</label>
                <input id="card-month" className="form-control" inputMode="numeric" autoComplete="cc-exp-month" value={form.expiry_month}
                  onChange={e => set('expiry_month', e.target.value)}
                  placeholder="MM" maxLength={2} required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="card-year">Year</label>
                <input id="card-year" className="form-control" inputMode="numeric" autoComplete="cc-exp-year" value={form.expiry_year}
                  onChange={e => set('expiry_year', e.target.value)}
                  placeholder="YYYY" maxLength={4} required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="card-network">Network</label>
                <select id="card-network" className="form-control" value={form.card_network}
                  onChange={e => set('card_network', e.target.value)}>
                  <option>VISA</option>
                  <option>MASTERCARD</option>
                  <option>RUPAY</option>
                  <option>AMEX</option>
                </select>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function PlanChangeCard({ plan, current, canEdit, busy, onUpgrade, onDowngrade }) {
  const q = plan.quote || {}
  const isCurrent = q.kind === 'current'
  return (
    <div className="card" style={{ padding: 16, border: isCurrent ? '2px solid var(--accent)' : undefined, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{plan.name}</div>
        {isCurrent && <span className="tag tag-success">Current plan</span>}
      </div>
      <div style={{ fontSize: 20, fontWeight: 700 }}>
        {inr(plan.price)}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-muted)' }}> / {plan.billing_cycle === 'yearly' ? 'year' : 'month'}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Up to {plan.max_members} employees</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(plan.modules || []).map(m => (
          <span key={m} className="tag" style={{ fontSize: 11 }}>{MODULE_LABELS[m] || m}</span>
        ))}
      </div>
      <div style={{ marginTop: 'auto', paddingTop: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
        {isCurrent ? null
          : !q.allowed ? <span style={{ color: 'var(--danger)' }}>{q.reason || 'Not available'}</span>
          : q.kind === 'downgrade' ? <>Switches at your renewal on {fmtDate(q.effective_on)}; you'll then pay {inr(q.renewal_amount)}.</>
          : <>Pay {inr(q.amount)} now{q.credit ? ` (${inr(q.credit)} credit for unused days)` : ''}; starts today, renews {fmtDate(q.period_end)}.</>}
      </div>
      {canEdit && !isCurrent && q.allowed && (
        q.kind === 'downgrade'
          ? <button className="btn btn-secondary btn-sm" disabled={busy || current?.pending_plan?.id === plan.id} onClick={() => onDowngrade(plan)}>
              {current?.pending_plan?.id === plan.id ? 'Scheduled' : 'Switch at renewal'}
            </button>
          : <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onUpgrade(plan)}>
              {q.kind === 'upgrade' ? `Upgrade · pay ${inr(q.amount)}` : `Choose · pay ${inr(q.amount)}`}
            </button>
      )}
    </div>
  )
}

export default function Subscription() {
  const { user }   = useAuth()
  const perms      = usePermissions()
  const toast      = useToast()
  const canEdit    = perms.isAdmin || perms.isCEO
  const canSeeHistory = canEdit || perms.isHR

  const [sub,      setSub]      = useState(null)
  const [invoices, setInvoices] = useState([])
  const [card,     setCard]     = useState(null)
  const [plans,    setPlans]    = useState([])
  const [history,  setHistory]  = useState([])
  const [loading,  setLoading]  = useState(true)
  const [paying,   setPaying]   = useState(false)
  const [pdfLoading, setPdfLoading] = useState(null) // null | 'all' | invoice_id
  const [cardModal, setCardModal] = useState(false)
  const [loadErr,  setLoadErr]  = useState('')

  // background=true refreshes after a payment without swapping the page for a spinner
  const load = useCallback((background = false) => {
    if (!background) { setLoading(true); setLoadErr('') }
    Promise.all([fetchSubscription(), fetchInvoices(), fetchCard()])
      .then(([s, inv, c]) => {
        setSub(s.data)
        setInvoices(inv.data || [])
        setCard(c.data)
        setLoadErr('')
      })
      .catch(err => {
        const msg = friendlyError(err, "Couldn't load your subscription details.")
        if (background) toast.error(msg)
        else setLoadErr(msg)
      })
      .finally(() => { if (!background) setLoading(false) })
    // Secondary panels: a failure here shouldn't hide the page
    fetchPlans().then(r => setPlans(r.data || [])).catch(() => setPlans([]))
    if (canSeeHistory) fetchHistory().then(r => setHistory(r.data || [])).catch(() => setHistory([]))
  }, [toast, canSeeHistory])

  useEffect(() => { load() }, [load])

  // One checkout for renewals ({}) and upgrades ({plan_id}); the server decides the amount
  const checkout = useCallback(async (body, description) => {
    if (paying) return
    setPaying(true)
    try {
      const { data: order } = await createOrder(body)
      if (order?.applied) {
        toast.success('Plan changed. Your credit covered the full price.')
        load(true)
        return
      }
      const loaded = await loadRazorpayScript()
      if (!loaded) { toast.error('Failed to load payment gateway. Check your internet connection.'); return }

      await new Promise((resolve) => {
        const rzp = new window.Razorpay({
          key:         order.key,
          amount:      order.amount * 100,
          currency:    order.currency,
          name:        'Slick Workspace',
          description: description || `${order.plan_name} subscription`,
          order_id:    order.order_id,
          prefill:     { name: user?.name || '', email: user?.email || '' },
          theme:       { color: '#5b58e8' },
          handler: async (response) => {
            try {
              await verifyPaymentSilent({
                razorpay_order_id:   response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature:  response.razorpay_signature,
              })
              toast.success(body.plan_id ? `Payment successful! You're now on ${order.plan_name}.` : 'Payment successful! Your subscription has been renewed.')
              load(true)
              resolve()
            } catch {
              // The payment webhook will still record it; tell the customer what to quote if it doesn't show up
              toast.error('Payment was received but we could not confirm it yet. It will appear shortly; if not, contact support with payment ID ' + (response.razorpay_payment_id || 'unknown') + '.')
              setTimeout(() => load(true), 5000)
              resolve()
            }
          },
          modal: {
            ondismiss: () => { toast.info('Payment cancelled.'); resolve() },
          },
        })
        rzp.on('payment.failed', (resp) => {
          toast.error(`Payment failed: ${resp.error?.description || 'Unknown error'}`)
          resolve()
        })
        rzp.open()
      })
    } catch (err) {
      // API failures (e.g. create-order) are already toasted by the client interceptor
      if (err?.isAxiosError || err?.response) return
      toast.error('Could not initiate payment. Please try again.')
    } finally {
      setPaying(false)
    }
  }, [user, load, toast, paying])

  const handlePay     = useCallback(() => checkout({}, `${sub?.pending_plan?.name || sub?.plan_name} subscription renewal`), [checkout, sub])
  const handleUpgrade = useCallback((plan) => checkout({ plan_id: plan.id }, `Change to ${plan.name}`), [checkout])

  const handleDowngrade = useCallback(async (plan) => {
    if (!window.confirm(`Switch to ${plan.name} at your next renewal? You keep your current plan until then.`)) return
    setPaying(true)
    try {
      await scheduleDowngrade(plan.id)
      toast.success(`${plan.name} will start at your next renewal.`)
      load(true)
    } catch { /* toasted by the client */ } finally { setPaying(false) }
  }, [load, toast])

  const handleCancelPending = useCallback(async () => {
    setPaying(true)
    try {
      await cancelScheduled()
      toast.success('Scheduled plan change cancelled.')
      load(true)
    } catch { /* toasted by the client */ } finally { setPaying(false) }
  }, [load, toast])

  const downloadPdf = useCallback(async (selectedInvoices, filename) => {
    const key = filename === 'invoices.pdf' ? 'all' : selectedInvoices[0]?.id
    setPdfLoading(key)
    try {
      // The server builds the PDF from its own invoice records; we only say which ones
      const res = await downloadInvoicePdf({ invoice_ids: selectedInvoices.map(i => i.id) })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      // Revoking synchronously can cancel the download in some browsers
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      // The client interceptor already toasts API failures
      if (!err?.isAxiosError) toast.error('Failed to generate PDF')
    } finally {
      setPdfLoading(null)
    }
  }, [toast])

  if (loading) return <div className="loading-spinner"><div className="spinner" /><p>Loading subscription…</p></div>
  if (loadErr) return (
    <div className="page-content">
      <div className="card empty-state" role="alert" style={{ padding: 32, textAlign: 'center' }}>
        <span className="material-icons" aria-hidden="true" style={{ fontSize: 40, color: 'var(--danger)' }}>cloud_off</span>
        <div style={{ fontWeight: 700, fontSize: 16, margin: '8px 0 4px' }}>Couldn't load billing details</div>
        <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>{loadErr}</div>
        <button className="btn btn-primary" onClick={() => load()}>
          <span className="material-icons" aria-hidden="true">refresh</span>Retry
        </button>
      </div>
    </div>
  )
  if (!sub)    return <div className="page-content"><p>No subscription found.</p></div>

  const features      = sub.features || []
  const modules       = sub.modules || []
  const billingCycle  = sub.billing_cycle || 'monthly'
  const endDate       = sub.expires_at ? new Date(sub.expires_at) : (sub.end_date ? new Date(sub.end_date) : null)
  const endStr        = endDate ? endDate.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'
  const graceStr      = sub.grace_ends_at ? new Date(sub.grace_ends_at).toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' }) : null
  const daysLeft      = sub.days_left ?? null
  const status        = sub.status || 'active'
  const isPastDue     = status === 'past_due'
  const isExpired     = status === 'expired'
  const isLapsed      = isPastDue || isExpired
  const isExpiringSoon = !isLapsed && daysLeft !== null && daysLeft >= 0 && daysLeft <= 7
  const isExpiring    = !isLapsed && daysLeft !== null && daysLeft > 7 && daysLeft <= 30
  const statusStyle   = STATUS_STYLE[status] || STATUS_STYLE.active

  const used    = sub.active_members ?? 0
  const maxSeat = sub.max_members
  const pct     = sub.usage_pct ?? usagePct(used, maxSeat)
  const seatsLine = maxSeat ? `${used} of ${maxSeat} used · ${sub.seats_left ?? Math.max(maxSeat - used, 0)} left` : `${used} active · no limit`

  // Urgency colour for the expiry row
  const expiryColor = isLapsed ? '#ef4444' : isExpiringSoon ? '#f97316' : isExpiring ? '#f59e0b' : 'rgba(255,255,255,0.7)'
  const expiryBg    = isLapsed ? 'rgba(239,68,68,0.15)' : isExpiringSoon ? 'rgba(249,115,22,0.15)' : isExpiring ? 'rgba(245,158,11,0.12)' : 'transparent'
  const expiryLabel = isExpired ? 'EXPIRED' : isPastDue ? 'PAYMENT OVERDUE' : isExpiringSoon ? `${daysLeft}d left — renew now!` : daysLeft !== null ? `${daysLeft} days remaining` : ''

  return (
    <div>
      {/* Top status banner */}
      {(isLapsed || isExpiringSoon) && (
        <div style={{
          background: isLapsed ? 'var(--danger-bg)' : 'var(--warning-bg)',
          border: `1px solid ${isLapsed ? 'var(--danger)' : 'var(--warning)'}`,
          borderRadius: 10, padding: '12px 20px',
          display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4,
        }}>
          <span className="material-icons" aria-hidden="true" style={{ color: isLapsed ? 'var(--danger)' : 'var(--warning)', fontSize: 22 }}>
            {isLapsed ? 'error' : 'warning'}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: isLapsed ? 'var(--danger)' : 'var(--warning)' }}>
              {isExpired ? 'Subscription expired' : isPastDue ? 'Payment overdue' : 'Subscription expiring soon'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              {isExpired
                ? `Your plan expired on ${endStr}. You can't add employees until you renew.`
                : isPastDue
                  ? `Your plan ended on ${endStr}. Renew by ${graceStr || 'the end of the grace period'} to keep adding employees.`
                  : `Your plan expires on ${endStr} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left). Renew to avoid interruption.`}
            </div>
          </div>
          {canEdit && (
            <button className="btn btn-primary" onClick={handlePay} disabled={paying} style={{ flexShrink: 0 }}>
              {paying ? 'Processing…' : 'Renew Now'}
            </button>
          )}
        </div>
      )}

      {/* Scheduled downgrade */}
      {sub.pending_plan && (
        <div style={{ background: 'var(--info-bg, rgba(91,88,232,0.08))', border: '1px solid var(--accent)', borderRadius: 10, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <span className="material-icons" aria-hidden="true" style={{ color: 'var(--accent)' }}>schedule</span>
          <div style={{ flex: 1, fontSize: 13 }}>
            Your plan changes to <strong>{sub.pending_plan.name}</strong> ({inr(sub.pending_plan.price)}, up to {sub.pending_plan.max_members} employees) when you renew on {endStr}.
          </div>
          {canEdit && <button className="btn btn-ghost btn-sm" onClick={handleCancelPending} disabled={paying}>Cancel change</button>}
        </div>
      )}

      <div className="cmd-bar">
        {canEdit && (
          <button className="cmd-btn primary" onClick={handlePay} disabled={paying}>
            <span className="material-icons" aria-hidden="true">{paying ? 'hourglass_top' : 'payments'}</span>
            {paying ? 'Processing…' : 'Pay & Renew'}
          </button>
        )}
        <div className="cmd-separator" />
        <button className="cmd-btn" onClick={() => downloadPdf(invoices, 'invoices.pdf')} disabled={pdfLoading === 'all' || invoices.length === 0}>
          <span className="material-icons" aria-hidden="true">{pdfLoading === 'all' ? 'hourglass_top' : 'receipt'}</span>
          {pdfLoading === 'all' ? 'Generating…' : 'Download All Invoices'}
        </button>
      </div>

      <div className="page-content">
        {/* Hero banner */}
        <div className="subscription-hero">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
            <div style={{ flex: 1 }}>
              <div className="sub-plan-badge">
                <span className="material-icons" style={{ fontSize: 14 }}>workspace_premium</span>
                {sub.plan_name || 'No plan'}
              </div>
              <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 8 }}>
                {user?.org_name || 'Your Organisation'}
              </div>
              <div className="sub-price">
                ₹{sub.price?.toLocaleString('en-IN')}
                <span className="sub-price-period"> / {billingCycle === 'yearly' ? 'year' : 'month'}</span>
              </div>
              {/* Expiry row with dynamic urgency colour */}
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                background: expiryBg, borderRadius: 6, padding: expiryBg !== 'transparent' ? '4px 10px' : 0,
                marginBottom: 12, marginTop: 2,
              }}>
                <span className="material-icons" style={{ fontSize: 14, color: expiryColor }}>
                  {isLapsed ? 'error_outline' : 'event'}
                </span>
                <span style={{ fontSize: 13, color: expiryColor, fontWeight: isLapsed || isExpiringSoon ? 700 : 400 }}>
                  {endDate ? `${isLapsed ? 'Ended' : 'Valid until'} ${endStr}` : 'No expiry date set'}
                  {expiryLabel ? ` · ${expiryLabel}` : ''}
                </span>
              </div>
              <div className="sub-features">
                {features.slice(0, 6).map((f, i) => (
                  <span key={i} className="sub-feature-tag">
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 13, verticalAlign: '-2px', marginRight: 3 }}>check</span>{f}
                  </span>
                ))}
              </div>
              <div className="sub-actions">
                {canEdit && (
                  <button className="sub-btn-primary" onClick={handlePay} disabled={paying}>
                    {paying ? 'Processing…' : isLapsed ? 'Renew Now' : 'Renew Plan'}
                  </button>
                )}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '12px 20px', marginBottom: 12 }}>
                <div style={{ fontSize: 11, opacity: 0.7, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Employees</div>
                <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>{used}{maxSeat ? ` / ${maxSeat}` : ''}</div>
                <div style={{ fontSize: 11, opacity: 0.8 }}>{pct}% of seats used</div>
              </div>
              {/* Expiry countdown widget */}
              {daysLeft !== null && (
                <div style={{
                  background: isLapsed ? 'rgba(239,68,68,0.2)' : isExpiringSoon ? 'rgba(249,115,22,0.2)' : isExpiring ? 'rgba(245,158,11,0.15)' : 'rgba(255,255,255,0.1)',
                  border: `1px solid ${isLapsed ? 'rgba(239,68,68,0.4)' : isExpiringSoon ? 'rgba(249,115,22,0.4)' : isExpiring ? 'rgba(245,158,11,0.3)' : 'rgba(255,255,255,0.15)'}`,
                  borderRadius: 8, padding: '8px 16px', fontSize: 12, marginBottom: 8,
                }}>
                  <div style={{ opacity: 0.7, textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.05em', marginBottom: 2 }}>
                    {isPastDue ? 'Renew by' : isExpired ? 'Expired' : 'Expires in'}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 20, color: isLapsed ? '#fca5a5' : isExpiringSoon ? '#fb923c' : isExpiring ? '#fcd34d' : 'white' }}>
                    {isPastDue ? (graceStr || endStr) : isExpired ? endStr : `${daysLeft}d`}
                  </div>
                </div>
              )}
              <div style={{ background: 'rgba(255,255,255,0.12)', border: `1px solid ${statusStyle.color}`, borderRadius: 8, padding: '8px 16px', fontSize: 12 }}>
                Status: <strong style={{ color: statusStyle.color }}>{statusStyle.label.toUpperCase()}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Usage + Payment */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>data_usage</span>
              <span className="card-title">Usage Overview</span>
            </div>
            <div className="card-body">
              <div className="usage-bar-container">
                <div className="usage-bar-header">
                  <span>Employee seats</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{seatsLine}</span>
                </div>
                <div className="usage-bar-track" role="progressbar" aria-label="Employee seats" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <div className={`usage-bar-fill ${sub.over_limit || pct >= 100 ? 'danger' : pct > 80 ? 'warning' : 'accent'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                </div>
                <div style={{ fontSize: 11, color: sub.over_limit ? 'var(--danger)' : 'var(--text-muted)', marginTop: 3, textAlign: 'right' }}>
                  {sub.over_limit ? 'Over your plan limit: deactivate employees or upgrade' : `${pct}% used`}
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>Included modules</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {modules.length === 0
                    ? <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Core features only</span>
                    : modules.map(m => (
                      <span key={m} className="tag tag-success" style={{ fontSize: 11 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 12, verticalAlign: '-2px', marginRight: 2 }}>check</span>
                        {MODULE_LABELS[m] || m}
                      </span>
                    ))}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>credit_card</span>
              <span className="card-title">Payment Method</span>
            </div>
            <div className="card-body">
              <PaymentCardDisplay
                card={card}
                onEdit={() => setCardModal(true)}
                canEdit={canEdit}
              />
            </div>
          </div>
        </div>

        {/* Change plan */}
        {plans.length > 0 && (
          <div className="table-container" style={{ marginBottom: 20 }}>
            <div className="table-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>swap_vert</span>
              <h3>Change plan</h3>
            </div>
            <div style={{ padding: '0 16px 6px', fontSize: 12, color: 'var(--text-muted)' }}>
              Upgrades start today and you only pay the difference for the unused days of your current plan. Downgrades start at your next renewal.
              {!canEdit && ' Only an admin or the CEO can change the plan.'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, padding: 16 }}>
              {plans.map(p => (
                <PlanChangeCard key={p.id} plan={p} current={sub} canEdit={canEdit} busy={paying}
                  onUpgrade={handleUpgrade} onDowngrade={handleDowngrade} />
              ))}
            </div>
          </div>
        )}

        {/* Invoices */}
        <div className="table-container">
          <div className="table-header">
            <span className="material-icons" style={{ color: 'var(--accent)' }}>receipt_long</span>
            <h3>Invoices</h3>
          </div>
          {invoices.length === 0 ? (
            <div className="empty-state" style={{ padding: 36 }}>
              <span className="material-icons">receipt_long</span>
              <p>No invoices yet for this organisation.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Invoice #</th><th>Date</th><th>Description</th><th>Type</th><th>Period</th>
                  <th>Amount</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map(inv => (
                  <tr key={inv.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{inv.invoice_number}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{fmtDate(inv.date)}</td>
                    <td>{inv.description}</td>
                    <td>{inv.kind ? <span className="tag">{KIND_LABEL[inv.kind] || inv.kind}</span> : '—'}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 12, whiteSpace: 'nowrap' }}>
                      {inv.period_start || inv.period_end ? `${fmtDate(inv.period_start)} – ${fmtDate(inv.period_end)}` : '—'}
                    </td>
                    <td style={{ fontWeight: 600 }}>{inr(inv.amount)}</td>
                    <td>
                      <span className={`tag ${inv.status === 'paid' ? 'tag-success' : 'tag-warning'}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => downloadPdf([inv], `invoice-${inv.invoice_number || inv.id}.pdf`)}
                        disabled={pdfLoading === inv.id}
                        aria-label={`Download invoice ${inv.invoice_number || inv.id} as PDF`}
                      >
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>
                          {pdfLoading === inv.id ? 'hourglass_top' : 'download'}
                        </span>
                        {pdfLoading === inv.id ? '…' : 'PDF'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Subscription history */}
        {canSeeHistory && history.length > 0 && (
          <div className="table-container" style={{ marginTop: 20 }}>
            <div className="table-header">
              <span className="material-icons" style={{ color: 'var(--accent)' }}>history</span>
              <h3>Subscription history</h3>
            </div>
            <table>
              <thead>
                <tr><th>When</th><th>What happened</th><th>Plan</th><th>Amount</th><th>Valid until</th></tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <tr key={h.id}>
                    <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{fmtDate(h.created_at)}</td>
                    <td>
                      {EVENT_LABEL[h.event] || h.event}
                      {h.note && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{h.note}</div>}
                    </td>
                    <td>{h.from_plan && h.to_plan && h.from_plan !== h.to_plan ? `${h.from_plan} → ${h.to_plan}` : (h.to_plan || h.from_plan || '—')}</td>
                    <td>{h.amount != null ? inr(h.amount) : '—'}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{fmtDate(h.expires_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {cardModal && (
        <CardModal
          initial={card}
          onClose={() => setCardModal(false)}
          onSaved={(updated) => { setCard(updated); setCardModal(false) }}
        />
      )}
    </div>
  )
}
