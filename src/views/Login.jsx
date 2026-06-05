import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { sendOtp, verifyOtp } from '../api/client'
import { useAuth } from '../context/AuthContext'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(val) {
  if (!val.trim())          return 'Email address is required.'
  if (!EMAIL_RE.test(val))  return 'Please enter a valid email address.'
  return ''
}

export default function Login() {
  const [step,          setStep]         = useState('email')
  const [email,         setEmail]        = useState('')
  const [emailErr,      setEmailErr]     = useState('')
  const [otp,           setOtp]          = useState(Array(6).fill(''))
  const [otpErr,        setOtpErr]       = useState('')
  const [otpHasError,   setOtpHasError]  = useState(false)
  const [otpShake,      setOtpShake]     = useState(false)
  const [demoOtp,       setDemoOtp]      = useState('')
  const [sending,       setSending]      = useState(false)
  const [verifying,     setVerifying]    = useState(false)

  const otpRefs = useRef([])
  const { login } = useAuth()
  const navigate  = useNavigate()

  // ── Email handlers ──────────────────────────────────────────────────────────
  const handleEmailChange = e => {
    setEmail(e.target.value)
    if (emailErr) setEmailErr(validateEmail(e.target.value))
  }

  const handleEmailBlur = () => setEmailErr(validateEmail(email))

  const handleSendOtp = async e => {
    e.preventDefault()
    const err = validateEmail(email)
    if (err) { setEmailErr(err); return }
    setEmailErr('')
    setSending(true)
    try {
      const res = await sendOtp(email.trim())
      setDemoOtp(res.data.demo_otp || '')
      setOtp(Array(6).fill(''))
      setOtpErr('')
      setOtpHasError(false)
      setStep('otp')
    } catch (err) {
      const status = err.response?.status
      const detail = err.response?.data?.detail
      if (status === 404) {
        setEmailErr('No account found with this email. Contact your workspace admin.')
      } else if (status === 422) {
        setEmailErr('Please enter a valid email address.')
      } else {
        setEmailErr(detail || 'Failed to send code. Is the backend running?')
      }
    } finally {
      setSending(false)
    }
  }

  // ── OTP handlers ────────────────────────────────────────────────────────────
  const clearOtpError = () => { setOtpErr(''); setOtpHasError(false) }

  const handleOtpChange = (idx, raw) => {
    const val = raw.replace(/\D/g, '').slice(0, 1)
    if (raw && !val) return                    // typed a non-digit — ignore
    clearOtpError()
    const next = [...otp]
    next[idx] = val
    setOtp(next)
    if (val && idx < 5) otpRefs.current[idx + 1]?.focus()
    if (val && idx === 5 && next.every(d => d !== '')) handleVerify(next.join(''))
  }

  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus()
    }
  }

  const handleOtpPaste = e => {
    e.preventDefault()
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (digits.length === 6) {
      clearOtpError()
      setOtp(digits.split(''))
      otpRefs.current[5]?.focus()
      handleVerify(digits)
    }
  }

  // Shake + clear all inputs + re-focus
  const triggerOtpError = msg => {
    setOtpErr(msg)
    setOtpHasError(true)
    setOtpShake(true)
    setTimeout(() => {
      setOtpShake(false)
      setOtp(Array(6).fill(''))
      setTimeout(() => otpRefs.current[0]?.focus(), 30)
    }, 480)
  }

  const handleVerify = async code => {
    const otpCode = code ?? otp.join('')
    if (otpCode.length < 6) { setOtpErr('Please enter all 6 digits.'); return }
    setVerifying(true)
    setOtpErr('')
    try {
      const res = await verifyOtp(email.trim(), otpCode)
      login(res.data.user, res.data.token)
      navigate('/app/dashboard')
    } catch (err) {
      setVerifying(false)
      const detail = err.response?.data?.detail || ''
      if (detail.toLowerCase().includes('expired')) {
        triggerOtpError('Code has expired. Click Resend to get a new one.')
      } else if (detail.toLowerCase().includes('incorrect') || err.response?.status === 400) {
        triggerOtpError('Incorrect code. Please check and try again.')
      } else {
        triggerOtpError(detail || 'Verification failed. Please try again.')
      }
    }
  }

  const handleResend = async () => {
    setOtpErr(''); setOtpHasError(false)
    setOtp(Array(6).fill(''))
    setSending(true)
    try {
      const res = await sendOtp(email.trim())
      setDemoOtp(res.data.demo_otp || '')
      setTimeout(() => otpRefs.current[0]?.focus(), 60)
    } catch {}
    finally { setSending(false) }
  }

  useEffect(() => {
    if (step === 'otp') setTimeout(() => otpRefs.current[0]?.focus(), 80)
  }, [step])

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="auth-page">
      <div className="auth-card">

        {/* Logo */}
        <div className="auth-logo">
          <img
            src="/logo.png"
            alt="Slick"
            style={{ width: 52, height: 52, objectFit: 'contain' }}
          />
          <h1>Slick</h1>
          <p>Modern HR platform for high-growth teams</p>
        </div>

        {/* ── Step 1: Email ── */}
        {step === 'email' && (
          <>
            <h2 className="auth-title">Welcome back</h2>
            <p className="auth-subtitle">Sign in with your registered work email</p>

            <form onSubmit={handleSendOtp} noValidate>
              <div className="form-group">
                <label className="form-label">Work email</label>
                <input
                  className={`form-input${emailErr ? ' input-error' : ''}`}
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={handleEmailChange}
                  onBlur={handleEmailBlur}
                  autoFocus
                  autoComplete="email"
                  disabled={sending}
                />
                {emailErr && (
                  <div className="field-error">
                    <span className="material-icons" style={{ fontSize: 13 }}>error_outline</span>
                    {emailErr}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-full btn-lg"
                disabled={sending}
                style={{ marginTop: 6 }}
              >
                {sending ? (
                  <>
                    <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                    Sending code…
                  </>
                ) : (
                  <>
                    <span className="material-icons">send</span>
                    Send verification code
                  </>
                )}
              </button>
            </form>

            <div className="demo-hint" style={{ marginTop: 20 }}>
              <strong>Demo accounts:</strong>
              {' '}pankaj@vyom.ai · anita@vyom.ai · aisha@vyom.ai
              <br />
              <span style={{ color: '#92400e' }}>Unknown emails will be rejected.</span>
            </div>
          </>
        )}

        {/* ── Step 2: OTP ── */}
        {step === 'otp' && (
          <>
            <h2 className="auth-title">Check your inbox</h2>
            <p className="auth-subtitle">
              We sent a 6-digit code to <strong>{email}</strong>
            </p>

            {/* OTP inputs */}
            <div
              className={`otp-row${otpShake ? ' otp-shake' : ''}`}
              onPaste={handleOtpPaste}
              style={{ marginBottom: otpErr ? 12 : 20 }}
            >
              {otp.map((digit, idx) => (
                <input
                  key={idx}
                  ref={el => otpRefs.current[idx] = el}
                  className={`otp-input${otpHasError ? ' otp-input-error' : ''}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={e => handleOtpChange(idx, e.target.value)}
                  onKeyDown={e => handleOtpKeyDown(idx, e)}
                  disabled={verifying}
                  autoComplete="one-time-code"
                />
              ))}
            </div>

            {/* OTP error banner */}
            {otpErr && (
              <div className="otp-error-msg">
                <span className="material-icons" style={{ fontSize: 14 }}>cancel</span>
                {otpErr}
              </div>
            )}

            {/* Verify button */}
            <button
              className="btn btn-primary btn-full btn-lg"
              onClick={() => handleVerify()}
              disabled={verifying || otp.join('').length < 6}
              style={{ marginTop: 8 }}
            >
              {verifying ? (
                <>
                  <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                  Verifying…
                </>
              ) : (
                <>
                  <span className="material-icons">verified</span>
                  Verify &amp; Sign In
                </>
              )}
            </button>

            {/* Change email / Resend row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <button
                className="btn btn-ghost"
                style={{ padding: '4px 0', fontSize: 13, color: 'var(--text-secondary)' }}
                onClick={() => {
                  setStep('email')
                  setOtp(Array(6).fill(''))
                  setOtpErr('')
                  setOtpHasError(false)
                }}
              >
                ← Change email
              </button>
              <button
                className="btn btn-ghost"
                style={{ padding: '4px 0', fontSize: 13, color: 'var(--accent)', fontWeight: 600 }}
                onClick={handleResend}
                disabled={sending}
              >
                {sending ? 'Sending…' : '↺ Resend code'}
              </button>
            </div>

            {/* Demo OTP hint — shown as a green success box */}
            {demoOtp && (
              <div className="otp-hint-box">
                <span className="material-icons" style={{ fontSize: 13, verticalAlign: 'middle' }}>info</span>
                {' '}Your code: <strong style={{ letterSpacing: 3, fontFamily: 'monospace', fontSize: 15 }}>{demoOtp}</strong>
              </div>
            )}
          </>
        )}

        {/* ── Step 3: Loading ── */}
        {step === 'loading' && (
          <div className="loading-spinner" style={{ padding: '32px 0' }}>
            <div className="spinner" />
            <p>Signing you in…</p>
          </div>
        )}

      </div>
    </div>
  )
}
