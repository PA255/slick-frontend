import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { loginWithPassword, verifyOtp, forgotPassword, resetPassword } from './api'
import { useAuth } from '../../context/AuthContext'
import { client, friendlyError } from '../../lib/axios'
import Logo, { LogoMark } from '../../components/Logo'

const TEAM_SIZES = ['1–10', '11–50', '51–200', '201–500', '500+']

function DemoModal({ onClose }) {
  const EMPTY = { name: '', email: '', phone: '', company: '', team_size: '', message: '' }
  const [form,      setForm]      = useState(EMPTY)
  const [errors,    setErrors]    = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [done,       setDone]       = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const validate = () => {
    const e = {}
    if (!form.name.trim())    e.name    = 'Full name is required'
    if (!form.email.trim())   e.email   = 'Work email is required'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Enter a valid email'
    if (!form.company.trim()) e.company = 'Company name is required'
    return e
  }

  const handleSubmit = async e => {
    e.preventDefault()
    const e2 = validate()
    if (Object.keys(e2).length) { setErrors(e2); return }
    setSubmitting(true)
    try {
      await client.post('/demo/request', {
        name:      form.name.trim(),
        email:     form.email.trim(),
        phone:     form.phone.trim(),
        company:   form.company.trim(),
        team_size: form.team_size || null,
        message:   form.message.trim(),
      }, { silent: true })
      setDone(true)
    } catch (err) {
      setErrors({ submit: friendlyError(err, 'Failed to submit. Please try again.') })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 9999 }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="demo-title" style={{ maxWidth: 480, width: '94%' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 id="demo-title" style={{ margin: 0 }}>Book a free demo</h3>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>We'll reach out within 24 hours</p>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><span className="material-icons" aria-hidden="true">close</span></button>
        </div>

        {done ? (
          <div className="modal-body" style={{ textAlign: 'center', padding: '40px 24px' }}>
            <span className="material-icons" aria-hidden="true" style={{ fontSize: 56, color: 'var(--success)', marginBottom: 12 }}>check_circle</span>
            <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 8 }}>Request submitted</div>
            <div style={{ color: 'var(--text-muted)', fontSize: 14 }}>
              Thank you! Our team will contact <strong>{form.email}</strong> within 24 hours to schedule your demo.
            </div>
            <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={onClose}>Close</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {errors.submit && (
                <div role="alert" style={{ background: 'var(--danger-bg)', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--danger)' }}>
                  {errors.submit}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="demo-name">Full Name *</label>
                  <input id="demo-name" autoComplete="name" className={`form-input${errors.name ? ' input-error' : ''}`}
                    value={form.name} onChange={e => { set('name', e.target.value); setErrors(ev => ({ ...ev, name: '' })) }}
                    placeholder="Jane Smith" autoFocus />
                  {errors.name && <div className="field-error"><span className="material-icons" style={{ fontSize: 12 }}>error_outline</span>{errors.name}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="demo-email">Work Email *</label>
                  <input id="demo-email" autoComplete="email" className={`form-input${errors.email ? ' input-error' : ''}`}
                    type="email" value={form.email} onChange={e => { set('email', e.target.value); setErrors(ev => ({ ...ev, email: '' })) }}
                    placeholder="jane@company.com" />
                  {errors.email && <div className="field-error"><span className="material-icons" style={{ fontSize: 12 }}>error_outline</span>{errors.email}</div>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="demo-company">Company Name *</label>
                  <input id="demo-company" autoComplete="organization" className={`form-input${errors.company ? ' input-error' : ''}`}
                    value={form.company} onChange={e => { set('company', e.target.value); setErrors(ev => ({ ...ev, company: '' })) }}
                    placeholder="Acme Corp" />
                  {errors.company && <div className="field-error"><span className="material-icons" style={{ fontSize: 12 }}>error_outline</span>{errors.company}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="demo-phone">Phone</label>
                  <input id="demo-phone" autoComplete="tel" className="form-input" type="tel" value={form.phone}
                    onChange={e => set('phone', e.target.value)} placeholder="+91 98765 43210" />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="demo-size">Team Size</label>
                <select id="demo-size" className="form-input" value={form.team_size} onChange={e => set('team_size', e.target.value)}>
                  <option value="">Select team size</option>
                  {TEAM_SIZES.map(s => <option key={s} value={s}>{s} employees</option>)}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="demo-message">Message <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <textarea id="demo-message" className="form-input" rows={3} value={form.message}
                  onChange={e => set('message', e.target.value)}
                  placeholder="Tell us about your needs, current challenges, or any specific features you're interested in…"
                  style={{ resize: 'vertical', minHeight: 72 }} />
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? <><span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />Submitting…</> : <><span className="material-icons" aria-hidden="true">send</span>Submit request</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(val) {
  if (!val.trim())          return 'Email address is required.'
  if (!EMAIL_RE.test(val))  return 'Please enter a valid email address.'
  return ''
}

// Mirrors the backend rules in app/core/passwords.py
const PASSWORD_RULES = [
  { id: 'len',    label: 'At least 8 characters',   test: p => p.length >= 8 },
  { id: 'letter', label: 'At least one letter',     test: p => /[A-Za-z]/.test(p) },
  { id: 'number', label: 'At least one number',     test: p => /\d/.test(p) },
]

/* ─── Small building blocks ─────────────────────────────── */

function IconInput({ id, icon, error, describedBy, ...props }) {
  return (
    <div className={`signin-input-wrap${error ? ' has-error' : ''}`}>
      <span className="material-icons signin-input-icon" aria-hidden="true">{icon}</span>
      <input id={id} className="signin-input" aria-invalid={!!error} aria-describedby={describedBy} {...props} />
    </div>
  )
}

function PasswordInput({ id, value, onChange, error, describedBy, autoComplete = 'current-password', placeholder = '8+ characters', disabled, autoFocus }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className={`signin-input-wrap has-toggle${error ? ' has-error' : ''}`}>
      <span className="material-icons signin-input-icon" aria-hidden="true">lock_outline</span>
      <input
        id={id} className="signin-input" type={visible ? 'text' : 'password'}
        value={value} onChange={onChange} placeholder={placeholder}
        autoComplete={autoComplete} disabled={disabled} autoFocus={autoFocus}
        aria-invalid={!!error} aria-describedby={describedBy}
      />
      <button
        type="button" className="signin-input-toggle"
        onClick={() => setVisible(v => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}
      >
        <span className="material-icons" aria-hidden="true">{visible ? 'visibility_off' : 'visibility'}</span>
      </button>
    </div>
  )
}

function CodeInput({ value, onChange, onComplete, disabled, hasError, shake }) {
  const refs = useRef([])
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '')

  useEffect(() => { setTimeout(() => refs.current[0]?.focus(), 60) }, [])

  const setAt = (idx, ch) => {
    const next = digits.slice()
    next[idx] = ch
    const joined = next.join('')
    onChange(joined)
    if (ch && idx < 5) refs.current[idx + 1]?.focus()
    if (ch && joined.length === 6 && !next.includes('')) onComplete?.(joined)
  }

  return (
    <div
      className={`otp-row signin-otp${shake ? ' otp-shake' : ''}`}
      role="group" aria-label="6-digit verification code"
      onPaste={e => {
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
        if (pasted.length === 6) {
          e.preventDefault()
          onChange(pasted)
          refs.current[5]?.focus()
          onComplete?.(pasted)
        }
      }}
    >
      {digits.map((d, idx) => (
        <input
          key={idx} ref={el => (refs.current[idx] = el)}
          className={`otp-input${hasError ? ' otp-input-error' : ''}`}
          type="text" inputMode="numeric" maxLength={1} value={d}
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${idx + 1}`} disabled={disabled}
          onChange={e => {
            const ch = e.target.value.replace(/\D/g, '').slice(-1)
            if (e.target.value && !ch) return
            setAt(idx, ch)
          }}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !digits[idx] && idx > 0) refs.current[idx - 1]?.focus()
          }}
        />
      ))}
    </div>
  )
}

function DevCode({ code }) {
  if (!code) return null
  return (
    <div className="auth-dev-otp">
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 18, color: 'var(--warning)' }}>code</span>
      <div><small>Development build · your code</small><b>{code}</b></div>
    </div>
  )
}

function FieldError({ id, children }) {
  if (!children) return null
  return (
    <div className="field-error" id={id} role="alert">
      <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>error_outline</span>
      {children}
    </div>
  )
}

/* ─── Sign-in screen ────────────────────────────────────────
   1. email + password  → server checks it and emails a code
   2. 6-digit code      → signed in
   Forgot / first-time: email → code + new password → signed in */
export default function Login() {
  const [step,        setStep]        = useState('signin')   // signin | otp | forgot | reset
  const [resetMode,   setResetMode]   = useState('reset')    // reset | set (first-time password)
  const [email,       setEmail]       = useState('')
  const [password,    setPassword]    = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPw,   setConfirmPw]   = useState('')
  const [code,        setCode]        = useState('')
  const [challenge,   setChallenge]   = useState('')
  const [sentTo,      setSentTo]      = useState('')
  const [devCode,     setDevCode]     = useState('')
  const [errors,      setErrors]      = useState({})
  const [notice,      setNotice]      = useState('')
  const [needsSetup,  setNeedsSetup]  = useState(false)
  const [busy,        setBusy]        = useState(false)
  const [shake,       setShake]       = useState(false)
  const [showDemo,    setShowDemo]    = useState(false)

  const { login } = useAuth()
  const navigate  = useNavigate()

  const goTo = next => { setErrors({}); setNotice(''); setCode(''); setShake(false); setStep(next) }

  const codeError = msg => {
    setErrors({ code: msg })
    setShake(true)
    setTimeout(() => { setShake(false); setCode('') }, 480)
  }

  const finishLogin = res => {
    login(res.data.user, res.data.token)
    navigate('/app/dashboard')
  }

  const acceptDelivery = data => {
    setChallenge(data.challenge_token)
    setSentTo(data.otp_sent_to || email)
    setDevCode(data.demo_otp || '')
  }

  // Step 1 — password
  const handleSignIn = async e => {
    e.preventDefault()
    if (busy) return
    const errs = {}
    const emailErr = validateEmail(email)
    if (emailErr) errs.email = emailErr
    if (!password) errs.password = 'Password is required.'
    setErrors(errs)
    setNeedsSetup(false)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const res = await loginWithPassword(email.trim(), password)
      acceptDelivery(res.data)
      goTo('otp')
    } catch (err) {
      const status = err.response?.status
      const msg = err.response?.data?.message
      if (status === 409 && msg === 'password_not_set') {
        setNeedsSetup(true)
      } else if (status === 401) {
        setErrors({ password: 'Incorrect email or password.' })
      } else {
        setErrors({ form: friendlyError(err, 'Sign-in failed. Please try again.') })
      }
    } finally {
      setBusy(false)
    }
  }

  // Step 2 — code
  const handleVerify = async value => {
    const otp = value ?? code
    if (busy) return
    if (otp.length < 6) { setErrors({ code: 'Please enter all 6 digits.' }); return }
    setBusy(true)
    setErrors({})
    try {
      finishLogin(await verifyOtp(email.trim(), otp, challenge))
    } catch (err) {
      const msg = err.response?.data?.message || ''
      if (/session/i.test(msg)) { goTo('signin'); setErrors({ form: msg }) }
      else codeError(/expired/i.test(msg) ? 'Code has expired. Click “Resend code”.' : friendlyError(err, 'Incorrect code. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const handleResendLogin = async () => {
    if (busy) return
    setBusy(true)
    setErrors({})
    try {
      acceptDelivery((await loginWithPassword(email.trim(), password)).data)
      setNotice('A new code is on its way.')
    } catch (err) {
      setErrors({ code: friendlyError(err, "We couldn't resend the code.") })
    } finally {
      setBusy(false)
    }
  }

  // Forgot / set password
  const startReset = mode => {
    setResetMode(mode)
    setNeedsSetup(false)
    setNewPassword('')
    setConfirmPw('')
    goTo('forgot')
  }

  const handleForgot = async e => {
    e?.preventDefault()
    if (busy) return
    const emailErr = validateEmail(email)
    if (emailErr) { setErrors({ email: emailErr }); return }
    setBusy(true)
    try {
      acceptDelivery((await forgotPassword(email.trim())).data)
      goTo('reset')
    } catch (err) {
      setErrors({ email: friendlyError(err, "We couldn't send the code. Please try again.") })
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async e => {
    e.preventDefault()
    if (busy) return
    const errs = {}
    if (code.length < 6) errs.code = 'Enter the 6-digit code from your email.'
    const failed = PASSWORD_RULES.find(r => !r.test(newPassword))
    if (failed) errs.newPassword = `${failed.label}.`
    else if (newPassword !== confirmPw) errs.confirm = "Passwords don't match."
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      finishLogin(await resetPassword(email.trim(), code, newPassword, challenge))
    } catch (err) {
      const msg = err.response?.data?.message || ''
      if (err.response?.status === 422) setErrors({ newPassword: msg })
      else if (/session/i.test(msg)) { goTo('forgot'); setErrors({ email: msg }) }
      else codeError(/expired/i.test(msg) ? 'Code has expired. Request a new one.' : friendlyError(err, 'Incorrect code. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const submitLabel = (idle, working) => busy
    ? <><span className="spinner" aria-hidden="true" />{working}</>
    : idle

  return (
    <div className="signin-page">
      {showDemo && <DemoModal onClose={() => setShowDemo(false)} />}

      <AuthArt />

      <section className="signin-panel">
        <div className="signin-brand"><Logo size={30} /></div>

          <div className="signin-form">
            {step === 'signin' && (
              <form onSubmit={handleSignIn} noValidate>
                <h1 className="signin-title">Hello again!</h1>
                <p className="signin-subtitle">Sign in to your team's HQ</p>

                {errors.form && <div className="signin-alert" role="alert">{errors.form}</div>}

                <div className="signin-field">
                  <label className="signin-label sr-only" htmlFor="signin-email">Work email</label>
                  <IconInput
                    id="signin-email" icon="mail_outline" type="email" value={email}
                    onChange={e => { setEmail(e.target.value); setErrors(x => ({ ...x, email: '' })); setNeedsSetup(false) }}
                    placeholder="Work email" autoComplete="email" autoFocus disabled={busy}
                    error={errors.email} describedBy={errors.email ? 'signin-email-err' : undefined}
                  />
                  <FieldError id="signin-email-err">{errors.email}</FieldError>
                </div>

                <div className="signin-field">
                  <label className="signin-label sr-only" htmlFor="signin-password">Password</label>
                  <PasswordInput
                    id="signin-password" value={password} disabled={busy} placeholder="Password"
                    onChange={e => { setPassword(e.target.value); setErrors(x => ({ ...x, password: '' })) }}
                    error={errors.password} describedBy={errors.password ? 'signin-password-err' : undefined}
                  />
                  <FieldError id="signin-password-err">{errors.password}</FieldError>
                  <div className="signin-row-end">
                    <button type="button" className="signin-link" onClick={() => startReset('reset')}>Forgot password?</button>
                  </div>
                </div>

                {needsSetup && (
                  <div className="signin-callout" role="status">
                    <span className="material-icons" aria-hidden="true">key</span>
                    <div>
                      <strong>Set up your password</strong>
                      <p>This account doesn't have a password yet. We'll email you a code to create one.</p>
                      <button type="button" className="signin-link" onClick={() => startReset('set')}>Create my password →</button>
                    </div>
                  </div>
                )}

                <button type="submit" className="signin-submit" disabled={busy}>
                  {submitLabel('Sign in', 'Checking…')}
                </button>
              </form>
            )}

            {step === 'otp' && (
              <div>
                <h1 className="signin-title">Almost there!</h1>
                <p className="signin-subtitle">Enter the 6-digit code we just sent to <strong>{sentTo}</strong></p>
                <DevCode code={devCode} />
                {notice && <div className="signin-notice" role="status">{notice}</div>}
                <CodeInput
                  value={code} onChange={v => { setCode(v); setErrors({}) }}
                  onComplete={handleVerify} disabled={busy} hasError={!!errors.code} shake={shake}
                />
                <FieldError id="signin-code-err">{errors.code}</FieldError>
                <button type="button" className="signin-submit" onClick={() => handleVerify()} disabled={busy || code.length < 6}>
                  {submitLabel('Verify & sign in', 'Verifying…')}
                </button>
                <div className="signin-row-between">
                  <button type="button" className="signin-link signin-link--muted" onClick={() => goTo('signin')}>
                    <span className="material-icons" aria-hidden="true">arrow_back</span>Back
                  </button>
                  <button type="button" className="signin-link" onClick={handleResendLogin} disabled={busy}>Resend code</button>
                </div>
              </div>
            )}

            {step === 'forgot' && (
              <form onSubmit={handleForgot} noValidate>
                <h1 className="signin-title">{resetMode === 'set' ? "Let's get you set up" : 'Locked out? No stress.'}</h1>
                <p className="signin-subtitle">Enter your work email and we'll send you a 6-digit code.</p>
                <div className="signin-field">
                  <label className="signin-label" htmlFor="forgot-email">Email</label>
                  <IconInput
                    id="forgot-email" icon="mail_outline" type="email" value={email}
                    onChange={e => { setEmail(e.target.value); setErrors({}) }}
                    placeholder="Work email" autoComplete="email" autoFocus disabled={busy}
                    error={errors.email} describedBy={errors.email ? 'forgot-email-err' : undefined}
                  />
                  <FieldError id="forgot-email-err">{errors.email}</FieldError>
                </div>
                <button type="submit" className="signin-submit" disabled={busy}>
                  {submitLabel('Send code', 'Sending…')}
                </button>
                <div className="signin-row-center">
                  <button type="button" className="signin-link signin-link--muted" onClick={() => goTo('signin')}>
                    <span className="material-icons" aria-hidden="true">arrow_back</span>Back to sign in
                  </button>
                </div>
              </form>
            )}

            {step === 'reset' && (
              <form onSubmit={handleReset} noValidate>
                <h1 className="signin-title">{resetMode === 'set' ? 'Create your password' : 'Fresh start'}</h1>
                <p className="signin-subtitle">Enter the code we sent to <strong>{sentTo}</strong> and your new password.</p>
                <DevCode code={devCode} />
                <div className="signin-field">
                  <span className="signin-label" id="reset-code-label">Verification code</span>
                  <CodeInput
                    value={code} onChange={v => { setCode(v); setErrors(x => ({ ...x, code: '' })) }}
                    disabled={busy} hasError={!!errors.code} shake={shake}
                  />
                  <FieldError id="reset-code-err">{errors.code}</FieldError>
                </div>
                <div className="signin-field">
                  <label className="signin-label" htmlFor="reset-password">New password</label>
                  <PasswordInput
                    id="reset-password" value={newPassword} autoComplete="new-password" disabled={busy}
                    onChange={e => { setNewPassword(e.target.value); setErrors(x => ({ ...x, newPassword: '' })) }}
                    error={errors.newPassword} describedBy="reset-password-rules"
                  />
                  <ul className="signin-rules" id="reset-password-rules">
                    {PASSWORD_RULES.map(r => {
                      const ok = r.test(newPassword)
                      return (
                        <li key={r.id} className={ok ? 'is-ok' : ''}>
                          <span className="material-icons" aria-hidden="true">{ok ? 'check_circle' : 'radio_button_unchecked'}</span>
                          {r.label}<span className="sr-only">{ok ? ' — done' : ' — not yet'}</span>
                        </li>
                      )
                    })}
                  </ul>
                  <FieldError id="reset-password-err">{errors.newPassword}</FieldError>
                </div>
                <div className="signin-field">
                  <label className="signin-label" htmlFor="reset-confirm">Confirm password</label>
                  <PasswordInput
                    id="reset-confirm" value={confirmPw} autoComplete="new-password" disabled={busy}
                    placeholder="Repeat password"
                    onChange={e => { setConfirmPw(e.target.value); setErrors(x => ({ ...x, confirm: '' })) }}
                    error={errors.confirm} describedBy={errors.confirm ? 'reset-confirm-err' : undefined}
                  />
                  <FieldError id="reset-confirm-err">{errors.confirm}</FieldError>
                </div>
                <button type="submit" className="signin-submit" disabled={busy}>
                  {submitLabel('Save password & sign in', 'Saving…')}
                </button>
                <div className="signin-row-between">
                  <button type="button" className="signin-link signin-link--muted" onClick={() => goTo('signin')}>
                    <span className="material-icons" aria-hidden="true">arrow_back</span>Back to sign in
                  </button>
                  <button type="button" className="signin-link" onClick={() => handleForgot()} disabled={busy}>Resend code</button>
                </div>
              </form>
            )}

            <p className="signin-alt">
              New to Slick?{' '}
              <button type="button" className="signin-link signin-link--strong" onClick={() => setShowDemo(true)}>Book a free demo</button>
            </p>
          </div>
        </section>
    </div>
  )
}

/* ─── Left panel: brand + geometric artwork spilling over the split ─── */
function AuthArt() {
  return (
    <>
      <aside className="signin-art">
        <div className="signin-art-brand">
          <div className="signin-art-logo">
            <LogoMark size={52} />
            <span>Slick</span>
          </div>
          <p className="signin-art-tagline">HR that runs itself</p>
        </div>
        <ul className="signin-art-pills" aria-label="What's inside">
          <li>Attendance</li><li>Leave</li><li>Payroll</li><li>People</li>
        </ul>
      </aside>
      {/* Shapes are drawn around x=633 of this viewBox, which sits exactly on the panel edge */}
      <svg className="signin-shapes" viewBox="0 0 840 1263" preserveAspectRatio="xMinYMin meet" aria-hidden="true">
        <defs>
          <clipPath id="signin-left"><rect x="0" y="0" width="633" height="1263" /></clipPath>
          <clipPath id="signin-right"><rect x="633" y="0" width="207" height="1263" /></clipPath>
        </defs>
        <circle cx="633" cy="255" r="250" fill="#4b47c2" clipPath="url(#signin-left)" />
        <circle cx="633" cy="355" r="150" fill="#8b7fd6" clipPath="url(#signin-right)" />
        <path d="M443 605 A95 95 0 1 1 538 700 L538 605 Z" fill="#a397d4" />
        <path d="M633 510 A190 190 0 0 1 633 890 A190 190 0 0 1 443 700 L633 700 Z" fill="#f5b9b6" />
        <path d="M220 770 H360 A143 143 0 0 1 503 913 V1055 H360 A140 140 0 0 1 220 915 Z" fill="#4c8fdc" />
        <rect className="signin-shape-pale" x="633" y="1055" width="128" height="208" fill="#dfe7fc" />
        <path d="M633 1055 A104 104 0 0 1 633 1263 Z" fill="#2b2896" />
        <path d="M12 1263 V1160 A105 105 0 0 1 117 1055 H219 V1263 Z" fill="#4479cf" />
        <path d="M219 1055 H633 A207 207 0 0 1 219 1055 Z" fill="#6b5bcb" />
      </svg>
    </>
  )
}
