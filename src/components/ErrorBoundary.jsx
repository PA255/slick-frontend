import React from 'react'

/* Catches render errors in a screen so one broken page doesn't blank the app.
   `resetKey` (e.g. the route path) clears the error when the user navigates away. */
export default class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) console.error('Screen crashed:', error, info?.componentStack)
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="state-screen" role="alert">
        <span className="material-icons state-screen-icon" aria-hidden="true">report</span>
        <h1 className="state-screen-title">Something went wrong on this page</h1>
        <p className="state-screen-text">
          The rest of Slick is fine. Try reloading — if it keeps happening, let your workspace admin know.
        </p>
        <div className="state-screen-actions">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            <span className="material-icons" aria-hidden="true">refresh</span>Reload
          </button>
          <a className="btn btn-secondary" href="/app/dashboard">Back to dashboard</a>
        </div>
      </div>
    )
  }
}
