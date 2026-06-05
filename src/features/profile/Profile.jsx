import React, { useState, useEffect, useCallback } from 'react'
import { getProfile, downloadDocument } from './api'
import { useAuth } from '../../context/AuthContext'

function initials(name) { return name?.split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()||'U' }
function docIcon(type='') {
  const t = type.toLowerCase()
  if (t.includes('identity'))   return { cls:'identity',   icon:'badge',           color:'var(--accent)',   bg:'var(--info-bg)' }
  if (t.includes('employment')) return { cls:'employment', icon:'work',            color:'var(--success)',  bg:'var(--success-bg)' }
  if (t.includes('financial'))  return { cls:'financial',  icon:'account_balance', color:'var(--warning)',  bg:'var(--warning-bg)' }
  if (t.includes('education'))  return { cls:'identity',   icon:'school',          color:'#8764b8',         bg:'#f0e6ff' }
  if (t.includes('medical'))    return { cls:'identity',   icon:'medical_services', color:'#d13438',        bg:'#fde7e9' }
  return                               { cls:'identity',   icon:'description',     color:'var(--accent)',   bg:'var(--info-bg)' }
}
const ROLE_LABEL = { ceo:'CEO', admin:'Admin', manager:'Manager', hr:'HR', member:'Team Member' }

export default function Profile() {
  const { user } = useAuth()
  const [profile,     setProfile]     = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState(null)
  const [downloading, setDownloading] = useState(null) // doc id being downloaded

  const load = useCallback(async () => {
    if (!user?.id) return
    setLoading(true); setError(null)
    try { const r = await getProfile(user.id); setProfile(r.data) }
    catch (e) { setError(e?.response?.data?.detail||'Failed to load profile.') }
    finally { setLoading(false) }
  }, [user?.id])

  useEffect(() => { load() }, [load])

  const handleDownload = async (doc) => {
    if (!doc.has_file) {
      alert('This document was added as a record only — no actual file was uploaded.')
      return
    }
    setDownloading(doc.id)
    try {
      const r = await downloadDocument(profile.id, doc.id)
      const url = URL.createObjectURL(r.data)
      const a = document.createElement('a')
      a.href = url; a.download = doc.doc_name
      document.body.appendChild(a); a.click()
      document.body.removeChild(a); URL.revokeObjectURL(url)
    } catch (e) {
      alert(e?.response?.data?.detail || 'Download failed.')
    } finally {
      setDownloading(null)
    }
  }

  if (loading) return <div className="loading-spinner" style={{ paddingTop:80 }}><div className="spinner"/><p>Loading profile…</p></div>
  if (error) return (
    <div className="page-content" style={{ display:'flex', justifyContent:'center', paddingTop:60 }}>
      <div className="card" style={{ maxWidth:380, padding:32, textAlign:'center' }}>
        <span className="material-icons" style={{ fontSize:44, color:'var(--danger)', marginBottom:10 }}>error_outline</span>
        <div style={{ fontWeight:700, fontSize:15, marginBottom:8 }}>Could not load profile</div>
        <div style={{ color:'var(--text-secondary)', fontSize:13, marginBottom:20 }}>{error}</div>
        <button className="btn btn-primary" onClick={load}><span className="material-icons">refresh</span> Retry</button>
      </div>
    </div>
  )
  if (!profile) return null

  const lb = profile.leave_balance

  return (
    <div>
      <div className="cmd-bar">
        <button className="cmd-btn primary"><span className="material-icons">edit</span> Edit Profile</button>
        <div className="cmd-separator"/>
        <button className="cmd-btn"><span className="material-icons">download</span> Export PDF</button>
        <button className="cmd-btn" style={{ marginLeft:'auto' }} onClick={load}><span className="material-icons">refresh</span></button>
      </div>
      <div className="page-content">
        {/* Profile hero */}
        <div className="profile-hero">
          <div className="profile-banner"/>
          <div className="profile-meta">
            <div className="profile-avatar-wrap">
              <div className="profile-avatar-large" style={{ background:profile.role==='admin'?'#107c41':'#0078d4' }}>{initials(profile.name)}</div>
            </div>
            <div className="profile-name">{profile.name}</div>
            <div className="profile-role-dept">
              <span className={`tag role-${profile.role}`}>{ROLE_LABEL[profile.role]||profile.role}</span>
              {profile.department&&<span style={{ color:'var(--text-secondary)',fontSize:13 }}>· {profile.department}</span>}
              <span className={`tag ${profile.status==='active'?'tag-success':'tag-warning'}`}>{profile.status}</span>
            </div>
            <div className="profile-meta-row">
              <div className="profile-meta-item"><span className="material-icons">email</span>{profile.email}</div>
              {profile.phone&&<div className="profile-meta-item"><span className="material-icons">phone</span>{profile.phone}</div>}
              {profile.address&&<div className="profile-meta-item"><span className="material-icons">location_on</span>{profile.address.split(',').slice(-2).join(',').trim()}</div>}
              <div className="profile-meta-item"><span className="material-icons">badge</span>{profile.employee_id}</div>
            </div>
          </div>
        </div>

        <div className="profile-grid">
          {/* Personal info */}
          <div className="card">
            <div className="card-header">
              <span className="material-icons" style={{ color:'var(--accent)' }}>person</span>
              <span className="card-title">Personal Information</span>
              <span style={{ marginLeft:'auto', fontSize:11, color:'var(--text-muted)' }}>Visible to HR and managers</span>
            </div>
            <div className="card-body" style={{ padding:'0 20px' }}>
              {[
                ['Full Name',    profile.name],
                ['Employee ID',  profile.employee_id],
                ['Email',        profile.email],
                ['Phone',        profile.phone||'—'],
                ['Department',   profile.department||'—'],
                ['Role',         ROLE_LABEL[profile.role]||profile.role],
                ['Status',       profile.status],
                ['Joined',       profile.join_date?new Date(profile.join_date).toLocaleDateString('en-IN',{year:'numeric',month:'long',day:'numeric'}):'—'],
                ['Address',      profile.address||'—'],
                ['PAN',          profile.pan||'—'],
                ['Aadhaar',      profile.aadhaar_masked||'—'],
                ['Bank Account', profile.bank_account_masked||'—'],
              ].map(([label,value])=>(
                <div key={label} className="info-row"><div className="info-label">{label}</div><div className="info-value">{value}</div></div>
              ))}
            </div>
          </div>

          {/* Right column */}
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

            {/* Documents */}
            <div className="card">
              <div className="card-header">
                <span className="material-icons" style={{ color:'var(--accent)' }}>folder</span>
                <span className="card-title">My Documents</span>
                <span className="tag tag-info" style={{ marginLeft:'auto' }}>{profile.documents?.length||0} uploaded</span>
              </div>
              <div className="card-body">
                {!profile.documents?.length ? (
                  <div className="empty-state" style={{ padding:24 }}>
                    <span className="material-icons">folder_open</span>
                    <p>No documents yet — ask HR or your manager to upload them.</p>
                  </div>
                ) : profile.documents.map(doc => {
                  const di = docIcon(doc.doc_type)
                  const isDownloading = downloading===doc.id
                  return (
                    <div key={doc.id} className="doc-item">
                      <div className={`doc-icon ${di.cls}`} style={{ background:di.bg, color:di.color }}>
                        <span className="material-icons" style={{ fontSize:18 }}>{di.icon}</span>
                      </div>
                      <div style={{ flex:1 }}>
                        <div className="doc-name">{doc.doc_name}</div>
                        <div className="doc-meta">
                          {[doc.doc_type, doc.file_size, doc.upload_date?new Date(doc.upload_date).toLocaleDateString('en-IN',{month:'short',day:'numeric',year:'numeric'}):null].filter(Boolean).join(' · ')}
                        </div>
                        <div style={{ display:'flex', gap:6, marginTop:3, flexWrap:'wrap' }}>
                          {doc.verified && <span className="doc-verified"><span className="material-icons" style={{ fontSize:12 }}>verified</span> Verified</span>}
                          <span style={{ fontSize:10, padding:'1px 6px', borderRadius:8, background: doc.has_file?'#e8f5e9':'#f3f2f1', color: doc.has_file?'#107c41':'#a19f9d', fontWeight:600 }}>
                            {doc.has_file ? 'File available' : 'Record only'}
                          </span>
                        </div>
                      </div>
                      <button
                        className="icon-btn"
                        title={doc.has_file ? `Download ${doc.doc_name}` : 'No file uploaded yet'}
                        onClick={() => handleDownload(doc)}
                        disabled={isDownloading}
                        style={{ opacity: doc.has_file ? 1 : 0.35 }}
                      >
                        {isDownloading
                          ? <span className="spinner" style={{ width:14, height:14, borderWidth:2 }}/>
                          : <span className="material-icons">download</span>}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Leave Balance */}
            {lb && (
              <div className="card">
                <div className="card-header">
                  <span className="material-icons" style={{ color:'var(--accent)' }}>account_balance_wallet</span>
                  <span className="card-title">Leave Balance — FY 2025-26</span>
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, padding:16 }}>
                  {[
                    {type:'Casual', value:lb.casual, color:'var(--accent)',  bg:'var(--info-bg)'},
                    {type:'Sick',   value:lb.sick,   color:'var(--success)', bg:'var(--success-bg)'},
                    {type:'Earned', value:lb.earned, color:'var(--warning)', bg:'var(--warning-bg)'},
                    {type:'Unpaid', value:lb.unpaid, color:'var(--danger)',  bg:'var(--danger-bg)'},
                  ].map(item=>(
                    <div key={item.type} style={{ background:item.bg, borderRadius:8, padding:'14px 16px' }}>
                      <div style={{ fontSize:28, fontWeight:700, color:item.color, lineHeight:1 }}>{item.value}</div>
                      <div style={{ fontSize:11, fontWeight:600, marginTop:4, opacity:0.75, textTransform:'uppercase', letterSpacing:'0.04em' }}>{item.type} Leave</div>
                    </div>
                  ))}
                </div>
                <div style={{ padding:'0 16px 14px', fontSize:12, color:'var(--text-muted)' }}>
                  Total: {(lb.casual||0)+(lb.sick||0)+(lb.earned||0)} days remaining
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
