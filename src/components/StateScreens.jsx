import React from 'react'
import { Link } from 'react-router-dom'
import Logo from './Logo'

export function PageLoader({ fullscreen = false, label = 'Loading' }) {
  return (
    <div className={`page-loader${fullscreen ? ' page-loader--full' : ''}`} role="status" aria-live="polite">
      {fullscreen && <Logo size={40} showName={false} />}
      <span className="spinner" aria-hidden="true" />
      <span className="sr-only">{label}…</span>
    </div>
  )
}

export function NotFound({ inApp = false }) {
  return (
    <div className={`state-screen${inApp ? '' : ' state-screen--full'}`}>
      {!inApp && <Logo size={40} />}
      <p className="state-screen-code">404</p>
      <h1 className="state-screen-title">We can't find that page</h1>
      <p className="state-screen-text">The link may be broken, or the page may have moved.</p>
      <div className="state-screen-actions">
        <Link className="btn btn-primary" to={inApp ? '/app/dashboard' : '/'}>
          {inApp ? 'Back to dashboard' : 'Go to sign in'}
        </Link>
      </div>
    </div>
  )
}
