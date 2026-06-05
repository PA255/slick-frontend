import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminSendOtp, adminVerifyOtp } from '../api/client'

export default function AdminLogin() {
  const navigate = useNavigate()
  const [screen, setScreen] = useState('email') // email | otp | loading
  const [email, setEmail] = useState('admin@example.com')
  const [otp, setOtp] = useState(['','','','','',''])
  const [emailErr, setEmailErr] = useState('')
  const [otpErr, setOtpErr] = useState('')
  const [demoOtp, setDemoOtp] = useState('')
  const otpRefs = useRef([])

  useEffect(() => {
    const admin = localStorage.getItem('vyom_admin')
    if (admin) navigate('/admin/dashboard', { replace: true })
  }, [])

  const handleSendOtp = async () => {
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setEmailErr('Please enter a valid email address.')
      return
    }
    setEmailErr('')
    try {
      const res = await adminSendOtp(email)
      setDemoOtp(res.data.demo_otp || '')
      setScreen('otp')
      setTimeout(() => otpRefs.current[0]?.focus(), 100)
    } catch (err) {
      setEmailErr(err.response?.data?.detail || 'Not authorized as platform admin.')
    }
  }

  const handleOtpInput = (i, val) => {
    const newOtp = [...otp]
    newOtp[i] = val.replace(/\D/g, '').slice(0, 1)
    setOtp(newOtp)
    if (newOtp[i] && i < 5) otpRefs.current[i + 1]?.focus()
  }

  const handleOtpKey = (i, e) => {
    if (e.key === 'Backspace' && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus()
  }

  const handleVerify = async () => {
    const code = otp.join('')
    if (code.length !== 6) { setOtpErr('Please enter all 6 digits.'); return }
    setOtpErr('')
    setScreen('loading')
    try {
      const res = await adminVerifyOtp(email, code)
      // Store admin data AND token together so the request interceptor can find it
      localStorage.setItem('vyom_admin', JSON.stringify({ ...res.data.admin, token: res.data.token }))
      navigate('/admin/dashboard', { replace: true })
    } catch (err) {
      setOtpErr(err.response?.data?.detail || 'Verification failed.')
      setScreen('otp')
    }
  }

  return (
    <div className="auth-screen active">
      {screen === 'loading' && (
        <div className="auth-card">
          <div className="auth-loading">
            <div className="spinner" />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>Verifying admin session…</div>
              <div style={{ color: '#6b7593', fontSize: 13, marginTop: 4 }}>Loading admin console</div>
            </div>
          </div>
        </div>
      )}

      {screen === 'email' && (
        <div className="auth-card">
          <div className="auth-logo">
            <img src="/logo.png" alt="Slick" style={{ width:40, height:40, objectFit:'contain' }} />
            <div>
              <div className="auth-logo-text">Slick</div>
              <div className="auth-logo-sub">Platform Admin Console</div>
            </div>
          </div>
          <div className="auth-title">Admin sign in</div>
          <div className="auth-subtitle">Access the platform admin console</div>
          <div className="field">
            <label>Admin email</label>
            <input
              type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSendOtp()}
              placeholder="admin@example.com"
            />
            {emailErr && <div className="err">{emailErr}</div>}
          </div>
          <button className="auth-btn" style={{ background: '#1e1b4b' }} onClick={handleSendOtp}>
            Send verification code →
          </button>
          <div className="auth-foot" style={{ marginTop: 16 }}>
            <a href="/" style={{ color: '#0078d4' }}>← Back to workspace login</a>
          </div>
        </div>
      )}

      {screen === 'otp' && (
        <div className="auth-card">
          <div className="auth-logo">
            <img src="/logo.png" alt="Slick" style={{ width:40, height:40, objectFit:'contain' }} />
            <div>
              <div className="auth-logo-text">Slick</div>
              <div className="auth-logo-sub">Platform Admin Console</div>
            </div>
          </div>
          <div className="auth-title">Check your email</div>
          <div className="auth-subtitle">
            We sent a 6-digit code to <b>{email}</b>
          </div>
          <div className="otp-inputs">
            {otp.map((v, i) => (
              <input
                key={i} ref={el => otpRefs.current[i] = el}
                maxLength={1} value={v}
                onChange={e => handleOtpInput(i, e.target.value)}
                onKeyDown={e => handleOtpKey(i, e)}
              />
            ))}
          </div>
          {otpErr && <div className="err">{otpErr}</div>}
          <button className="auth-btn" style={{ background: '#1e1b4b' }} onClick={handleVerify}>
            Verify &amp; continue →
          </button>
          <div className="otp-resend">
            <a onClick={() => setScreen('email')} style={{ cursor: 'pointer' }}>Change email</a>
          </div>
          {demoOtp && (
            <div style={{ marginTop: 14, padding: '8px 12px', background: '#fef3c7', borderRadius: 8, fontSize: 11, color: '#92400e', textAlign: 'center' }}>
              Demo OTP: <b>{demoOtp}</b>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
