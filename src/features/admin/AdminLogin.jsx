import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { client, friendlyError } from '../../lib/axios'
import Logo from '../../components/Logo'

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

// Same endpoints as ./api adminSendOtp/adminVerifyOtp, but on a bare axios instance:
//  - this screen renders its own inline errors (no interceptor toast), and
//  - the backend answers a wrong OTP with 401, which the shared client's interceptor would treat as an
//    expired *employee* session (clearing it and redirecting to "/").
const authClient = axios.create({ baseURL: client.defaults.baseURL, timeout: 15000 })
const unwrap = res => (res.data && typeof res.data === 'object' && 'success' in res.data) ? { ...res, data: res.data.data } : res
const sendAdminOtp   = (email)      => authClient.post('/admin/send-otp',   { email }).then(unwrap)
const verifyAdminOtp = (email, otp) => authClient.post('/admin/verify-otp', { email, otp }).then(unwrap)

function hasAdminSession() {
  try {
    const admin = JSON.parse(localStorage.getItem('vyom_admin') || 'null')
    return !!(admin && typeof admin === 'object' && admin.token)
  } catch {
    return false
  }
}

export default function AdminLogin() {
  const navigate = useNavigate()
  const [screen,    setScreen]    = useState('email')
  const [email,     setEmail]     = useState('')
  const [otp,       setOtp]       = useState(Array(6).fill(''))
  const [emailErr,  setEmailErr]  = useState('')
  const [otpErr,    setOtpErr]    = useState('')
  const [sending,   setSending]   = useState(false)
  const [verifying, setVerifying] = useState(false)
  const otpRefs = useRef([])

  useEffect(() => {
    if (hasAdminSession()) navigate('/admin/dashboard', { replace: true })
    else localStorage.removeItem('vyom_admin')
  }, [])

  useEffect(() => {
    if (screen !== 'otp') return
    const t = setTimeout(() => otpRefs.current[0]?.focus(), 80)
    return () => clearTimeout(t)
  }, [screen])

  const sendErrorMessage = err => {
    const status = err.response?.status
    if (status === 403 || status === 404) return 'Not authorized as platform admin.'
    if (status === 422) return 'Please enter a valid email address.'
    return friendlyError(err, "We couldn't send your code. Please try again.")
  }

  const handleSendOtp = async e => {
    e?.preventDefault()
    if (sending) return
    if (!email || !EMAIL_RE.test(email.trim())) { setEmailErr('Please enter a valid email address.'); return }
    setEmailErr('')
    setSending(true)
    try {
      await sendAdminOtp(email.trim())
      setOtp(Array(6).fill(''))
      setOtpErr('')
      setScreen('otp')
    } catch (err) {
      setEmailErr(sendErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const handleVerify = async code => {
    if (verifying) return
    const otpCode = code ?? otp.join('')
    if (otpCode.length !== 6) { setOtpErr('Please enter all 6 digits.'); return }
    setOtpErr('')
    setVerifying(true)
    try {
      const res = await verifyAdminOtp(email.trim(), otpCode)
      localStorage.setItem('vyom_admin', JSON.stringify({ ...res.data.admin, token: res.data.token }))
      navigate('/admin/dashboard', { replace: true })
    } catch (err) {
      setVerifying(false)
      const status = err.response?.status
      const detail = (err.response?.data?.message || '').toLowerCase()
      if (status === 403 || status === 404) setOtpErr('Not authorized as platform admin.')
      else if (status === 401 || status === 400 || detail.includes('incorrect') || detail.includes('invalid')) setOtpErr('Incorrect or expired code. Check it, or resend a new one.')
      else if (detail.includes('expired')) setOtpErr('Code has expired. Request a new one.')
      else setOtpErr(friendlyError(err, 'Verification failed. Please try again.'))
      setOtp(Array(6).fill(''))
      setTimeout(() => otpRefs.current[0]?.focus(), 30)
    }
  }

  const handleOtpInput = (i, raw) => {
    const val = raw.replace(/\D/g, '').slice(0, 1)
    if (raw && !val) return
    setOtpErr('')
    const next = [...otp]; next[i] = val; setOtp(next)
    if (val && i < 5) otpRefs.current[i + 1]?.focus()
    if (val && i === 5 && next.every(d => d !== '')) handleVerify(next.join(''))
  }

  const handleOtpKey = (i, e) => { if (e.key === 'Backspace' && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus() }

  const handleOtpPaste = e => {
    e.preventDefault()
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (digits.length === 6) {
      setOtpErr('')
      setOtp(digits.split(''))
      otpRefs.current[5]?.focus()
      handleVerify(digits)
    }
  }

  const onVerifySubmit = e => { e.preventDefault(); handleVerify() }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <Logo size={44} />
        </div>

        {screen === 'email' && (
          <>
            <p className="auth-eyebrow">Platform admin</p>
            <h1 className="auth-title">Admin sign in</h1>
            <p className="auth-subtitle">Access the platform admin console</p>
            <form onSubmit={handleSendOtp} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="admin-email">Admin email</label>
                <input
                  id="admin-email"
                  className={`form-input${emailErr ? ' input-error' : ''}`}
                  type="email" value={email}
                  onChange={e => { setEmail(e.target.value); if (emailErr) setEmailErr('') }}
                  placeholder="you@company.com" autoComplete="email" autoFocus disabled={sending}
                  aria-invalid={!!emailErr}
                  aria-describedby={emailErr ? 'admin-email-err' : undefined}
                />
                {emailErr && (
                  <div className="field-error" id="admin-email-err" role="alert">
                    <span className="material-icons" aria-hidden="true" style={{ fontSize: 13 }}>error_outline</span>
                    {emailErr}
                  </div>
                )}
              </div>
              <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={sending} style={{ marginTop: 6 }}>
                {sending ? (
                  <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />Sending code…</>
                ) : (
                  <>Send verification code<span className="material-icons" aria-hidden="true">arrow_forward</span></>
                )}
              </button>
            </form>
          </>
        )}

        {screen === 'otp' && (
          <>
            <p className="auth-eyebrow">Platform admin</p>
            <h1 className="auth-title">Check your email</h1>
            <p className="auth-subtitle">We sent a 6-digit code to <strong>{email}</strong></p>
            <form onSubmit={onVerifySubmit} noValidate>
              <div className="otp-row" onPaste={handleOtpPaste} role="group" aria-label="6-digit verification code" style={{ marginBottom: otpErr ? 12 : 20 }}>
                {otp.map((v, i) => (
                  <input
                    key={i} ref={el => otpRefs.current[i] = el}
                    className={`otp-input${otpErr ? ' otp-input-error' : ''}`}
                    type="text" inputMode="numeric" maxLength={1} value={v}
                    onChange={e => handleOtpInput(i, e.target.value)}
                    onKeyDown={e => handleOtpKey(i, e)}
                    disabled={verifying} autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit ${i + 1}`}
                  />
                ))}
              </div>
              {otpErr && (
                <div className="otp-error-msg" role="alert">
                  <span className="material-icons" aria-hidden="true" style={{ fontSize: 14 }}>cancel</span>{otpErr}
                </div>
              )}
              <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={verifying || otp.join('').length < 6} style={{ marginTop: 8 }}>
                {verifying ? (
                  <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />Verifying…</>
                ) : (
                  <>Verify &amp; continue<span className="material-icons" aria-hidden="true">arrow_forward</span></>
                )}
              </button>
            </form>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <button type="button" className="btn btn-ghost" style={{ padding: '4px 0', fontSize: 13, color: 'var(--text-secondary)' }}
                onClick={() => { setScreen('email'); setOtp(Array(6).fill('')); setOtpErr('') }} disabled={verifying}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>arrow_back</span>Change email
              </button>
              <button type="button" className="btn btn-ghost" style={{ padding: '4px 0', fontSize: 13, color: 'var(--accent)', fontWeight: 600 }}
                onClick={async () => {
                  setSending(true); setOtpErr('')
                  try { await sendAdminOtp(email.trim()); setOtp(Array(6).fill('')); otpRefs.current[0]?.focus() }
                  catch (err) { setOtpErr(sendErrorMessage(err)) }
                  finally { setSending(false) }
                }}
                disabled={sending || verifying}>
                {sending ? 'Sending…' : 'Resend code'}
              </button>
            </div>
          </>
        )}

        <p className="auth-footer-note">
          <a href="/">Back to workspace login</a>
        </p>
      </div>
    </div>
  )
}
