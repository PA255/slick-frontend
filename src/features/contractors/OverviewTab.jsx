import React, { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../../lib/axios'
import { getOverview } from './api'
import { card, td, th, ComplianceChip, ContractChip, Empty, ErrorBar, Kpi, Loading, SectionHead, fmtDay, num, labelMap } from './shared'

const MIX_COLORS = ['#5b58e8', '#0891b2', '#16a34a', '#ea580c', '#9333ea', '#ca8a04', '#dc2626', '#2563eb', '#475569']

export default function OverviewTab({ opts, onGoTo }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    getOverview().then(r => setData(r.data)).catch(e => setError(friendlyError(e, "Couldn't load the overview")))
  }, [])
  useEffect(() => { load() }, [load])

  if (error) return <ErrorBar message={error} onRetry={load} />
  if (!data) return <Loading />

  const { mix, limit, compliance } = data
  const groups = mix?.groups || []
  const limitText = limit?.max == null ? `${limit?.used ?? 0} · No limit` : `${limit.used ?? 0} / ${limit.max}`
  const nearLimit = limit?.max != null && limit.used >= limit.max
  const compIssues = (compliance?.agencies || 0) + (compliance?.workers || 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: 12 }}>
        <Kpi icon="engineering" label="Active contract workers" value={data.active_workers} onClick={() => onGoTo('workers')} />
        <Kpi icon="how_to_reg" label="Present today" value={data.present_today} tone="#16a34a" onClick={() => onGoTo('attendance')} />
        <Kpi icon="badge" label="Plan allowance used" value={limitText} tone={nearLimit ? '#dc2626' : '#0891b2'} />
        <Kpi icon="gpp_maybe" label="Compliance issues" value={compIssues} tone={compIssues ? '#dc2626' : '#16a34a'} onClick={() => onGoTo('documents')} />
        <Kpi icon="receipt_long" label="Bills not yet approved" value={data.reports_pending} tone="#d97706" onClick={() => onGoTo('billing')} />
      </div>

      {nearLimit && (
        <div role="status" style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--warning-bg)', border: '1px solid var(--warning)', fontSize: 13, color: 'var(--text-primary)' }}>
          You've reached your plan's contract-worker allowance ({limit.max}). End deployments of workers who have left, or upgrade on the Billing page, to add more.
        </div>
      )}

      <section style={{ ...card, padding: 18 }}>
        <SectionHead title="Workforce mix" sub={`${mix?.total || 0} active people — permanent staff, each agency's workers and temporary staff.`} />
        {groups.length === 0 || !mix?.total ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No active people yet.</div>
        ) : (
          <>
            <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: 'var(--border)', marginBottom: 14 }} aria-hidden="true">
              {groups.map((g, i) => g.count > 0 && (
                <div key={g.key} title={`${g.label}: ${g.count}`} style={{ width: `${g.share}%`, background: MIX_COLORS[i % MIX_COLORS.length] }} />
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 10 }}>
              {groups.map((g, i) => (
                <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: MIX_COLORS[i % MIX_COLORS.length], flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--text-primary)' }}>{g.label}</span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{g.count}</strong>
                  <span style={{ color: 'var(--text-muted)', fontSize: 12, width: 48, textAlign: 'right' }}>{num(g.share)}%</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(420px,1fr))', gap: 20 }}>
        <section style={{ ...card, padding: 18 }}>
          <SectionHead title="Contract alerts" sub="Contracts ending within 30 days, and expired contracts that still have workers." />
          {data.contract_alerts?.length ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Agency</th><th style={th}>Contract</th><th style={th}>Ends</th><th style={th}>Workers</th><th style={th}>State</th></tr></thead>
                <tbody>
                  {data.contract_alerts.map(c => (
                    <tr key={c.id}>
                      <td style={td}>{c.contractor_name}</td>
                      <td style={td}>{c.contract_number || c.title || `#${c.id}`}</td>
                      <td style={td}>{fmtDay(c.end_date, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                      <td style={td}>{c.headcount}</td>
                      <td style={td}><ContractChip state={c.state} daysLeft={c.days_left} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No contracts need attention.</div>}
        </section>

        <section style={{ ...card, padding: 18 }}>
          <SectionHead title="Agencies today" sub="Who is on site from each agency." />
          {data.agencies?.length ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Agency</th><th style={th}>Workers</th><th style={th}>Present</th><th style={th}>Papers</th></tr></thead>
                <tbody>
                  {data.agencies.map(a => (
                    <tr key={a.id}>
                      <td style={td}>{a.name}{a.status !== 'active' && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--text-muted)' }}>(inactive)</span>}</td>
                      <td style={td}>{a.active_workers}</td>
                      <td style={td}>{a.present_today}</td>
                      <td style={td}><ComplianceChip compliance={a.compliance} labels={labelMap(opts.docTypes?.agency)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon="handshake" title="No agencies yet" sub="Add the labour agencies that supply your contract workers."
              action={<button type="button" className="btn btn-primary" onClick={() => onGoTo('agencies')}>Add an agency</button>} />
          )}
        </section>
      </div>
    </div>
  )
}
