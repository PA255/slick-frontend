import React, { useState, useEffect, useCallback } from 'react'
import { jsPDF } from 'jspdf'
import { getDirectory } from './api'
import { friendlyError } from '../../lib/axios'

// Themed badge classes live in index.css (.role-*), so they follow light/dark mode
const ROLE_CLASSES = new Set(['admin', 'ceo', 'manager', 'hr', 'member'])

function getRoleBadge(m) {
  // Custom role takes precedence — display its name with a neutral badge style
  if (m.custom_role_name) return { label: m.custom_role_name, className: 'tag tag-neutral' }
  const role = ROLE_CLASSES.has(m.designation) ? m.designation : 'member'
  const label = m.designation
    ? m.designation.charAt(0).toUpperCase() + m.designation.slice(1)
    : 'Member'
  return { className: `tag role-${role}`, label }
}

const DEPT_COLORS = ['#2563eb','#16a34a','#8764b8','#dc2626','#b45309','#004e8c','#038387','#e3008c']
function deptColor(dept) {
  let h = 0
  for (let c of (dept || '')) h = (h * 31 + c.charCodeAt(0)) % DEPT_COLORS.length
  return DEPT_COLORS[h]
}

function initials(name) {
  return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U'
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return [r, g, b]
}

export default function Directory() {
  const [members, setMembers]   = useState([])
  const [loading, setLoading]   = useState(true)
  const [error,   setError]     = useState(null)
  const [search,  setSearch]    = useState('')
  const [dept,    setDept]      = useState('All')
  const [view,    setView]      = useState('grid') // grid | list

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const r = await getDirectory()
      setMembers(r.data || [])
    } catch (e) {
      // The API client already shows a toast; keep an inline error so the page doesn't look empty
      setError(friendlyError(e, 'Could not load the directory.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const departments = ['All', ...Array.from(new Set(members.map(m => m.department).filter(Boolean))).sort()]

  const filtered = members.filter(m => {
    const q = search.toLowerCase()
    const matchQ = !q || m.name?.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q) || m.department?.toLowerCase().includes(q)
    const matchD = dept === 'All' || m.department === dept
    return matchQ && matchD
  })

  function exportPDF() {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
    const pw = doc.internal.pageSize.getWidth()
    const ph = doc.internal.pageSize.getHeight()
    const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

    // Header band
    doc.setFillColor(0, 120, 212)
    doc.rect(0, 0, pw, 56, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(255, 255, 255)
    doc.text('Organisation Directory', 32, 34)

    const parts = []
    if (search) parts.push(`Search: "${search}"`)
    if (dept !== 'All') parts.push(`Dept: ${dept}`)
    const subtitle = parts.length ? parts.join(' · ') : 'All departments'

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(200, 225, 255)
    doc.text(subtitle, 32, 47)

    doc.setFontSize(9)
    doc.setTextColor(200, 225, 255)
    doc.text(`Exported ${today}  ·  ${filtered.length} member${filtered.length !== 1 ? 's' : ''}`, pw - 32, 34, { align: 'right' })

    const cols = [
      { label: 'Name',       w: 140 },
      { label: 'Email',      w: 170 },
      { label: 'Phone',      w: 100 },
      { label: 'Department', w: 110 },
      { label: 'Role',       w: 70  },
      { label: 'Emp ID',     w: 90  },
    ]

    const tableLeft = 32
    const rowH = 22
    const headerY = 72
    const bodyStartY = headerY + rowH

    // Column header row
    doc.setFillColor(240, 242, 245)
    doc.rect(tableLeft, headerY, pw - 64, rowH, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(60, 60, 80)
    let cx = tableLeft + 8
    for (const col of cols) {
      doc.text(col.label, cx, headerY + 14)
      cx += col.w
    }

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    let y = bodyStartY

    filtered.forEach((m, i) => {
      if (y + rowH > ph - 40) {
        doc.addPage()
        y = 40
        doc.setFillColor(240, 242, 245)
        doc.rect(tableLeft, y - rowH, pw - 64, rowH, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(60, 60, 80)
        let hx = tableLeft + 8
        for (const col of cols) {
          doc.text(col.label, hx, y - rowH + 14)
          hx += col.w
        }
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
      }

      if (i % 2 === 0) {
        doc.setFillColor(249, 250, 252)
        doc.rect(tableLeft, y, pw - 64, rowH, 'F')
      }

      // Avatar circle
      const color = deptColor(m.department)
      const [cr, cg, cb] = hexToRgb(color)
      doc.setFillColor(cr, cg, cb)
      doc.circle(tableLeft + 14, y + rowH / 2, 6, 'F')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(5.5)
      doc.setTextColor(255, 255, 255)
      doc.text(initials(m.name), tableLeft + 14, y + rowH / 2 + 2, { align: 'center' })

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(30, 30, 50)

      const values = [
        m.name || '—',
        m.email || '—',
        m.phone || '—',
        m.department || '—',
        getRoleBadge(m).label,
        m.employee_id || '—',
      ]

      let vx = tableLeft + 8
      values.forEach((val, vi) => {
        const maxW = cols[vi].w - 10
        const xOff = vi === 0 ? 15 : 0
        val = String(val ?? '')
        const tw = doc.getTextWidth(val)
        const truncated = tw > maxW - xOff
          ? val.slice(0, Math.floor(val.length * (maxW - xOff) / tw) - 1) + '…'
          : val
        doc.text(truncated, vx + xOff, y + 14)
        vx += cols[vi].w
      })

      doc.setDrawColor(220, 220, 230)
      doc.setLineWidth(0.3)
      doc.line(tableLeft, y + rowH, tableLeft + (pw - 64), y + rowH)

      y += rowH
    })

    // Footer on every page
    const totalPages = doc.getNumberOfPages()
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      doc.setTextColor(160, 160, 180)
      doc.text('Confidential — Organisation use only', tableLeft, ph - 18)
      doc.text(`Page ${p} of ${totalPages}`, pw - 32, ph - 18, { align: 'right' })
    }

    const deptPart = dept !== 'All' ? `_${dept.replace(/\s+/g, '')}` : ''
    doc.save(`Directory${deptPart}_${today.replace(/ /g, '')}.pdf`)
  }

  return (
    <div>
      <div className="cmd-bar">
        <div style={{ position: 'relative' }}>
          <span className="material-icons" aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 18, color: 'var(--text-muted)', pointerEvents: 'none' }}>search</span>
          <input
            style={{ paddingLeft: 36, height: 34, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface-alt)', color: 'var(--text-primary)', fontSize: 13, width: 220, outline: 'none' }}
            placeholder="Search name, email, dept…"
            aria-label="Search members by name, email or department"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          className="form-select"
          style={{ height: 34, fontSize: 13, padding: '0 10px', width: 'auto', minWidth: 140 }}
          value={dept}
          onChange={e => setDept(e.target.value)}
          aria-label="Filter by department"
        >
          {departments.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <div className="cmd-separator" />
        <button className="cmd-btn" onClick={() => setView(v => v === 'grid' ? 'list' : 'grid')}>
          <span className="material-icons" aria-hidden="true">{view === 'grid' ? 'view_list' : 'grid_view'}</span>
          {view === 'grid' ? 'List' : 'Grid'}
        </button>
        <button className="cmd-btn" onClick={load} disabled={loading}><span className="material-icons" aria-hidden="true">refresh</span>Refresh</button>
        <button
          className="cmd-btn primary"
          onClick={exportPDF}
          disabled={filtered.length === 0}
        >
          <span className="material-icons" aria-hidden="true">picture_as_pdf</span>
          Export PDF
          {filtered.length > 0 && (
            <span style={{ background: 'rgba(255,255,255,.25)', color: 'inherit', borderRadius: 10, fontSize: 10, padding: '1px 6px', marginLeft: 2 }}>
              {filtered.length}
            </span>
          )}
        </button>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>{filtered.length} member{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      <div className="page-content">
        <div style={{ padding: '0 24px 16px' }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
            Organisation Directory
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            All active members — name, contact & department
          </p>
        </div>

        {loading ? (
          <div className="loading-spinner"><div className="spinner" /></div>
        ) : error ? (
          <div className="empty-state" role="alert">
            <span className="material-icons" aria-hidden="true">error_outline</span>
            <p>{error}</p>
            <button className="btn btn-secondary btn-sm" onClick={load}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize: 16 }}>refresh</span>
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <span className="material-icons" aria-hidden="true">person_search</span>
            <p>{members.length === 0
              ? 'No members in the directory yet'
              : (search || dept !== 'All') ? 'No members match your search or filter' : 'No members to show'}</p>
          </div>
        ) : view === 'grid' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14, padding: '0 24px 24px' }}>
            {filtered.map(m => {
              const badge = getRoleBadge(m)
              const color = deptColor(m.department)
              return (
                <div key={m.id} className="card" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 44, height: 44, borderRadius: '50%', background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 16, flexShrink: 0 }}>
                      {initials(m.name)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
                      <span className={badge.className} style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', textTransform: 'uppercase' }}>{badge.label}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {m.department && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color }}>domain</span>
                        {m.department}
                      </div>
                    )}
                    {m.email && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)' }}>mail</span>
                        <a href={`mailto:${m.email}`} style={{ color: 'var(--accent)', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.email}</a>
                      </div>
                    )}
                    {m.phone && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize: 14, color: 'var(--text-muted)' }}>phone</span>
                        <a href={`tel:${m.phone}`} style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>{m.phone}</a>
                      </div>
                    )}
                  </div>

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                    {m.employee_id}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ padding: '0 24px 24px' }}>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Department</th>
                    <th>Role</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Emp ID</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(m => {
                    const badge = getRoleBadge(m)
                    const color = deptColor(m.department)
                    return (
                      <tr key={m.id}>
                        <td>
                          <div className="member-cell">
                            <div style={{ width: 32, height: 32, borderRadius: '50%', background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
                              {initials(m.name)}
                            </div>
                            <span style={{ fontWeight: 600 }}>{m.name}</span>
                          </div>
                        </td>
                        <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{m.department || '—'}</td>
                        <td><span className={badge.className} style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', textTransform: 'uppercase' }}>{badge.label}</span></td>
                        <td>{m.email
                          ? <a href={`mailto:${m.email}`} style={{ color: 'var(--accent)', fontSize: 13, textDecoration: 'none' }}>{m.email}</a>
                          : <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>—</span>}</td>
                        <td style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{m.phone || '—'}</td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.employee_id}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
