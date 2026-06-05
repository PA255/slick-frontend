import React, { useState, useEffect, useCallback, useRef } from 'react'
import { getUsers, createUser, updateUser, deleteUser } from './api'
import { getDocuments, uploadDocument, downloadDocument, deleteDocument } from '../profile/api'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'

// ─── helpers ─────────────────────────────────────────────────────────────────
function initials(name) { return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U' }
function hashColor(name) {
  const c = ['#0078d4','#107c41','#8764b8','#d13438','#835c00','#004e8c','#038387']
  let h = 0; for (let ch of (name||'')) h = (h*31+ch.charCodeAt(0))%c.length; return c[h]
}
function docIcon(type='') {
  const t = type.toLowerCase()
  if (t.includes('identity'))   return { icon:'badge',            color:'#0078d4', bg:'#deeeff' }
  if (t.includes('employment')) return { icon:'work',             color:'#107c41', bg:'#e8f5e9' }
  if (t.includes('financial'))  return { icon:'account_balance',  color:'#835c00', bg:'#fff4ce' }
  return                               { icon:'description',      color:'#8764b8', bg:'#f0e6ff' }
}

const ROLE_OPTIONS_ADMIN = ['admin','ceo','manager','hr','member']
const ROLE_OPTIONS_HR    = ['manager','hr','member']
const ROLE_LABELS = { admin:'Admin', ceo:'CEO', manager:'Manager', hr:'HR', member:'Team Member' }
const DOC_TYPES   = ['Identity','Employment','Financial','Education','Medical','Other']
const EMPTY_FORM  = {
  name:'', email:'', role:'member', department:'', status:'active',
  phone:'', employee_id:'', reporting_to:'',
  address:'', pan:'', aadhaar_masked:'', bank_account_masked:'',
}

// ─── Documents Modal ──────────────────────────────────────────────────────────
function DocumentsModal({ targetUser, onClose }) {
  const [docs,        setDocs]        = useState([])
  const [loading,     setLoading]     = useState(true)
  const [uploading,   setUploading]   = useState(false)
  const [deleting,    setDeleting]    = useState(null)
  const [file,        setFile]        = useState(null)
  const [docType,     setDocType]     = useState('Identity')
  const [uploadErr,   setUploadErr]   = useState('')
  const [uploadOk,    setUploadOk]    = useState('')
  const [downloading, setDownloading] = useState(null)
  const fileRef = useRef()

  const loadDocs = useCallback(async () => {
    setLoading(true)
    try { const r = await getDocuments(targetUser.id); setDocs(r.data || []) }
    catch { setDocs([]) } finally { setLoading(false) }
  }, [targetUser.id])

  useEffect(() => { loadDocs() }, [loadDocs])

  const handleUpload = async () => {
    if (!file) { setUploadErr('Please choose a file first.'); return }
    setUploading(true); setUploadErr(''); setUploadOk('')
    try {
      await uploadDocument(targetUser.id, file, docType)
      setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      setUploadOk(`"${file.name}" uploaded successfully.`)
      await loadDocs()
    } catch (e) {
      setUploadErr(e?.response?.data?.detail || 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleDownload = async (doc) => {
    if (!doc.has_file) { alert('This document was seeded and has no actual file on the server.'); return }
    setDownloading(doc.id)
    try {
      const r = await downloadDocument(targetUser.id, doc.id)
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

  const handleDelete = async (doc) => {
    if (!window.confirm(`Delete "${doc.doc_name}"?`)) return
    setDeleting(doc.id)
    try { await deleteDocument(targetUser.id, doc.id); await loadDocs() }
    catch (e) { alert(e?.response?.data?.detail || 'Delete failed.') }
    finally { setDeleting(null) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 600, width: '95vw' }}>

        {/* Header */}
        <div className="modal-header">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:34, height:34, borderRadius:'50%', background:hashColor(targetUser.name), display:'flex', alignItems:'center', justifyContent:'center', color:'white', fontWeight:700, fontSize:13 }}>
              {initials(targetUser.name)}
            </div>
            <div>
              <div style={{ fontWeight:700, fontSize:15 }}>{targetUser.name}</div>
              <div style={{ fontSize:12, color:'var(--text-muted)' }}>{ROLE_LABELS[targetUser.role] || targetUser.role} · {targetUser.department || 'No dept'}</div>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}><span className="material-icons">close</span></button>
        </div>

        <div className="modal-body" style={{ padding: '20px 24px', display:'flex', flexDirection:'column', gap:20 }}>

          {/* Upload section */}
          <div style={{ background:'var(--surface-alt, #f8f9fa)', borderRadius:10, padding:16, border:'1px solid var(--border)' }}>
            <div style={{ fontWeight:600, fontSize:13, marginBottom:12, display:'flex', alignItems:'center', gap:6 }}>
              <span className="material-icons" style={{ fontSize:16, color:'var(--accent)' }}>upload_file</span>
              Upload New Document
            </div>
            <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'flex-end' }}>
              {/* File picker */}
              <div style={{ flex:2, minWidth:180 }}>
                <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>File *</div>
                <label style={{ display:'flex', alignItems:'center', gap:8, background:'white', border:'1px solid var(--border)', borderRadius:6, padding:'7px 12px', cursor:'pointer', fontSize:13, color: file ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  <span className="material-icons" style={{ fontSize:16, color:'var(--accent)' }}>attach_file</span>
                  <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    {file ? file.name : 'Choose file…'}
                  </span>
                  <input ref={fileRef} type="file" style={{ display:'none' }} onChange={e => { setFile(e.target.files[0] || null); setUploadErr(''); setUploadOk('') }} />
                </label>
              </div>

              {/* Doc type */}
              <div style={{ flex:1, minWidth:120 }}>
                <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>Document Type</div>
                <select className="form-select" value={docType} onChange={e => setDocType(e.target.value)} style={{ height:36 }}>
                  {DOC_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>

              {/* Upload button */}
              <button
                className="btn btn-primary"
                onClick={handleUpload}
                disabled={uploading || !file}
                style={{ height:36, whiteSpace:'nowrap', flexShrink:0 }}
              >
                {uploading
                  ? <><span className="spinner" style={{ width:14, height:14, borderWidth:2 }} />Uploading…</>
                  : <><span className="material-icons" style={{ fontSize:16 }}>cloud_upload</span>Upload</>}
              </button>
            </div>

            {uploadErr && <div style={{ marginTop:8, fontSize:12, color:'var(--danger)', display:'flex', gap:4, alignItems:'center' }}><span className="material-icons" style={{ fontSize:14 }}>error_outline</span>{uploadErr}</div>}
            {uploadOk  && <div style={{ marginTop:8, fontSize:12, color:'var(--success)', display:'flex', gap:4, alignItems:'center' }}><span className="material-icons" style={{ fontSize:14 }}>check_circle</span>{uploadOk}</div>}
          </div>

          {/* Documents list */}
          <div>
            <div style={{ fontWeight:600, fontSize:13, marginBottom:10, display:'flex', alignItems:'center', gap:6 }}>
              <span className="material-icons" style={{ fontSize:16, color:'var(--accent)' }}>folder_open</span>
              Documents
              <span className="tag tag-info" style={{ marginLeft:4 }}>{docs.length}</span>
            </div>

            {loading ? (
              <div className="loading-spinner" style={{ padding:'24px 0' }}><div className="spinner" /></div>
            ) : docs.length === 0 ? (
              <div className="empty-state" style={{ padding:'28px 0' }}>
                <span className="material-icons">folder_open</span>
                <p>No documents yet. Upload the first one above.</p>
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {docs.map(doc => {
                  const di = docIcon(doc.doc_type)
                  return (
                    <div key={doc.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 14px', background:'white', border:'1px solid var(--border)', borderRadius:8 }}>
                      {/* Icon */}
                      <div style={{ width:36, height:36, borderRadius:8, background:di.bg, color:di.color, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                        <span className="material-icons" style={{ fontSize:18 }}>{di.icon}</span>
                      </div>

                      {/* Info */}
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontWeight:600, fontSize:13, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{doc.doc_name}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>
                          {[doc.doc_type, doc.file_size, doc.upload_date].filter(Boolean).join(' · ')}
                          {doc.verified && <span style={{ marginLeft:8, color:'#107c41', fontWeight:600 }}>✓ Verified</span>}
                        </div>
                      </div>

                      {/* File status chip */}
                      <span style={{ fontSize:10, padding:'2px 8px', borderRadius:10, background: doc.has_file ? '#e8f5e9' : '#f3f2f1', color: doc.has_file ? '#107c41' : '#a19f9d', fontWeight:600, flexShrink:0 }}>
                        {doc.has_file ? 'File ready' : 'No file'}
                      </span>

                      {/* Actions */}
                      <div style={{ display:'flex', gap:4, flexShrink:0 }}>
                        <button
                          className="icon-btn"
                          title={doc.has_file ? 'Download' : 'No file to download'}
                          onClick={() => handleDownload(doc)}
                          disabled={downloading === doc.id}
                          style={{ opacity: doc.has_file ? 1 : 0.35 }}
                        >
                          {downloading === doc.id
                            ? <span className="spinner" style={{ width:14, height:14, borderWidth:2 }} />
                            : <span className="material-icons">download</span>}
                        </button>
                        <button className="icon-btn danger" title="Delete" onClick={() => handleDelete(doc)} disabled={deleting === doc.id}>
                          {deleting === doc.id
                            ? <span className="spinner" style={{ width:14, height:14, borderWidth:2 }} />
                            : <span className="material-icons">delete</span>}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

// ─── Main component ────────────────────────────────────────────────────────────
export default function UserManagement() {
  const { user } = useAuth()
  const perms = usePermissions()
  const [users,        setUsers]        = useState([])
  const [filter,       setFilter]       = useState('all')
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [showModal,    setShowModal]    = useState(false)
  const [editUser,     setEditUser]     = useState(null)
  const [form,         setForm]         = useState(EMPTY_FORM)
  const [saving,       setSaving]       = useState(false)
  const [formErr,      setFormErr]      = useState('')
  const [selected,     setSelected]     = useState([])
  const [viewMode,     setViewMode]     = useState('grid')
  const [selectedUser, setSelectedUser] = useState(null)
  const [searchQuery,  setSearchQuery]  = useState('')
  const [selectedDept, setSelectedDept] = useState('all')
  const [selectedRole, setSelectedRole] = useState('all')
  const [menuOpenId,   setMenuOpenId]   = useState(null)
  const [docsUser,     setDocsUser]     = useState(null)   // user whose docs modal is open

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try { const r = await getUsers(); setUsers(r.data || []) }
    catch (e) { setError(e?.response?.data?.detail || 'Failed to load users') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  if (!perms.canViewUsers) {
    return (
      <div className="page-content" style={{ display:'flex', justifyContent:'center', paddingTop:60 }}>
        <div className="card" style={{ maxWidth:380, padding:32, textAlign:'center' }}>
          <span className="material-icons" style={{ fontSize:48, color:'var(--warning)', marginBottom:12 }}>lock</span>
          <div style={{ fontWeight:700, fontSize:16, marginBottom:8 }}>Access Restricted</div>
          <div style={{ color:'var(--text-secondary)', fontSize:13 }}>You don't have permission to view User Management.</div>
        </div>
      </div>
    )
  }

  // ── helpers ──────────────────────────────────────────────────────────────────
  const getProgressVal = (u) => {
    if (!u) return 74
    const fixed = { 'Anita Verma':100,'Pankaj Rana':88,'Riya Mehta':82,'Vikram Singh':74,'Aisha Khan':90,'Raj Khanna':66,'Sneha Iyer':100,'Karan Joshi':74,'Priya Nair':48,'Dev Patel':33 }
    if (fixed[u.name]) return fixed[u.name]
    // Deterministic value from employee_id for new users
    if (u.employee_id) {
      const n = parseInt(u.employee_id.replace(/\D/g,'')) || 0
      return 50 + (n % 45)  // range 50-94
    }
    return 65
  }
  const getRoleDisplay = (u) => {
    if (!u) return ''
    // Show "Role · Dept" or just role if no dept
    const label = ROLE_LABELS[u.role] || u.role || ''
    return u.department ? `${label} · ${u.department.split('·')[0].trim()}` : label
  }
  const getStatusColorClass = s => s === 'active' ? 'active' : s === 'pending' ? 'pending' : 'inactive'

  const filtered = users.filter(u => {
    if (filter !== 'all' && u.status !== filter) return false
    if (selectedDept !== 'all' && u.department !== selectedDept) return false
    if (selectedRole !== 'all' && u.role !== selectedRole) return false
    if (searchQuery) { const q = searchQuery.toLowerCase(); return u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) }
    return true
  })
  const uniqueDepts = ['all', ...new Set(users.map(u => u.department).filter(Boolean))]
  const uniqueRoles = ['all', ...new Set(users.map(u => u.role).filter(Boolean))]

  // ── handlers ─────────────────────────────────────────────────────────────────
  const openCreate = () => {
    setEditUser(null)
    setForm({ ...EMPTY_FORM, reporting_to: perms.isManager ? String(user?.id??'') : '' })
    setFormErr(''); setShowModal(true)
  }
  const openEdit = (u) => {
    setEditUser(u)
    setForm({
      name: u.name, email: u.email, role: u.role,
      department: u.department||'', status: u.status,
      phone: u.phone||'', employee_id: u.employee_id||'',
      reporting_to: u.reporting_to?.toString()||'',
      address: u.address||'',
      pan: u.pan||'',
      aadhaar_masked: u.aadhaar_masked||'',
      bank_account_masked: u.bank_account_masked||'',
    })
    setFormErr(''); setShowModal(true)
  }
  const openDocuments = (u) => { setDocsUser(u); setMenuOpenId(null) }

  const handleSave = async () => {
    if (!form.name || !form.email) { setFormErr('Name and email are required'); return }
    setSaving(true); setFormErr('')
    try {
      const payload = {
        name: form.name, email: form.email, role: form.role,
        department: form.department || undefined,
        status: form.status, phone: form.phone || undefined,
        employee_id: form.employee_id || undefined,
        reporting_to: form.reporting_to ? parseInt(form.reporting_to) : undefined,
        address: form.address || undefined,
        pan: form.pan || undefined,
        aadhaar_masked: form.aadhaar_masked || undefined,
        bank_account_masked: form.bank_account_masked || undefined,
      }
      if (editUser) await updateUser(editUser.id, payload)
      else await createUser(payload)
      setShowModal(false); load()
    } catch (e) { setFormErr(e?.response?.data?.detail||'Save failed') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this user? This cannot be undone.')) return
    try { await deleteUser(id); load() } catch (e) { alert(e?.response?.data?.detail||'Delete failed') }
  }

  const roleOpts   = perms.isAdmin ? ROLE_OPTIONS_ADMIN : ROLE_OPTIONS_HR
  const toggleMenu = (e, uid) => { e.stopPropagation(); setMenuOpenId(menuOpenId===uid?null:uid) }
  const handlePrevUser = () => { if (filtered.length<=1) return; const i=filtered.findIndex(u=>u.id===(selectedUser||filtered[0])?.id); setSelectedUser(filtered[(i-1+filtered.length)%filtered.length]) }
  const handleNextUser = () => { if (filtered.length<=1) return; const i=filtered.findIndex(u=>u.id===(selectedUser||filtered[0])?.id); setSelectedUser(filtered[(i+1)%filtered.length]) }

  const activeSelectedUser = selectedUser || filtered[0] || user
  const pct = getProgressVal(activeSelectedUser)

  // ── shared dots-menu renderer ────────────────────────────────────────────────
  const DotsMenu = ({ u }) => {
    const isMe = u.id === user?.id
    const canEdit = perms.canEditAnyUser || (perms.isManager && u.reporting_to === user?.id) || isMe
    const canDocs = perms.isAdmin || perms.isHR || perms.isManager
    if (!canEdit && !canDocs && !(perms.canDeleteUser && !isMe)) return null
    return (
      <div style={{ position:'absolute', top:40, right:12, background:'white', border:'1px solid var(--border-strong)', borderRadius:8, boxShadow:'0 4px 12px rgba(0,0,0,0.1)', zIndex:10, display:'flex', flexDirection:'column', overflow:'hidden', minWidth:140 }} onClick={e=>e.stopPropagation()}>
        {canEdit && (
          <button style={{ background:'none', border:'none', padding:'9px 14px', fontSize:13, textAlign:'left', cursor:'pointer', color:'var(--text-primary)', display:'flex', alignItems:'center', gap:8 }} onClick={()=>{setMenuOpenId(null);openEdit(u)}}>
            <span className="material-icons" style={{ fontSize:15, color:'var(--text-muted)' }}>edit</span>Edit Member
          </button>
        )}
        {canDocs && (
          <button style={{ background:'none', border:'none', padding:'9px 14px', fontSize:13, textAlign:'left', cursor:'pointer', color:'var(--text-primary)', display:'flex', alignItems:'center', gap:8 }} onClick={()=>openDocuments(u)}>
            <span className="material-icons" style={{ fontSize:15, color:'var(--accent)' }}>folder_open</span>Manage Documents
          </button>
        )}
        {perms.canDeleteUser && !isMe && (
          <>
            <div style={{ height:1, background:'var(--border)', margin:'2px 0' }} />
            <button style={{ background:'none', border:'none', padding:'9px 14px', fontSize:13, textAlign:'left', cursor:'pointer', color:'var(--danger)', display:'flex', alignItems:'center', gap:8 }} onClick={()=>{setMenuOpenId(null);handleDelete(u.id)}}>
              <span className="material-icons" style={{ fontSize:15, color:'var(--danger)' }}>delete</span>Remove
            </button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="people-dashboard-layout" onClick={() => setMenuOpenId(null)}>
      <div className="people-main">

        {/* Header */}
        <div className="people-header-row">
          <div className="people-title-wrap"><h1 className="people-title">People</h1></div>
          {perms.canAddUsers && (
            <button className="cmd-btn primary" onClick={openCreate} style={{ borderRadius:8, padding:'8px 16px' }}>
              <span className="material-icons">person_add</span>
              {perms.isManager ? 'Add Team Member' : 'Invite Member'}
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="people-tabs">
          <button className={`people-tab ${filter==='all'&&selectedDept==='all'?'active':''}`} onClick={()=>{setFilter('all');setSelectedDept('all')}}>All</button>
          <button className={`people-tab ${selectedDept!=='all'?'active':''}`} onClick={()=>{setFilter('all');setSelectedDept(uniqueDepts[1]||'Design')}}>Organization</button>
        </div>

        {/* Controls */}
        <div className="people-controls-bar">
          <div className="people-search-box">
            <span className="material-icons">search</span>
            <input type="text" placeholder="Search by name" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} />
          </div>
          <div className="people-select-container">
            <select className="people-select" value={selectedDept} onChange={e=>setSelectedDept(e.target.value)}>
              <option value="all">Department</option>
              {uniqueDepts.filter(d=>d!=='all').map(d=><option key={d} value={d}>{d}</option>)}
            </select>
            <select className="people-select" value={selectedRole} onChange={e=>setSelectedRole(e.target.value)}>
              <option value="all">Role</option>
              {uniqueRoles.filter(r=>r!=='all').map(r=><option key={r} value={r}>{ROLE_LABELS[r]||r}</option>)}
            </select>
          </div>
          <div className="view-toggles">
            <button className={`view-toggle-btn ${viewMode==='grid'?'active':''}`} onClick={e=>{e.stopPropagation();setViewMode('grid')}} title="Grid"><span className="material-icons">grid_view</span></button>
            <button className={`view-toggle-btn ${viewMode==='list'?'active':''}`} onClick={e=>{e.stopPropagation();setViewMode('list')}} title="List"><span className="material-icons">view_list</span></button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="loading-spinner" style={{ flex:1 }}><div className="spinner" /><span>Loading members…</span></div>
        ) : error ? (
          <div className="empty-state"><span className="material-icons" style={{ color:'var(--danger)' }}>error</span><p>{error}</p><button className="btn btn-primary" onClick={load}>Retry</button></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state"><span className="material-icons">group_off</span><p>No members found</p></div>
        ) : viewMode === 'list' ? (
          /* ── List view ── */
          <div className="table-container" style={{ width:'100%' }}>
            <table>
              <thead><tr>
                <th style={{ width:40 }}><input type="checkbox" onChange={e=>setSelected(e.target.checked?filtered.map(u=>u.id):[])} checked={selected.length===filtered.length&&filtered.length>0}/></th>
                <th>Member</th><th>Role</th><th>Department</th><th>Status</th><th>Joined</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map(u => {
                  const isMe = u.id===user?.id
                  const canEdit = perms.canEditAnyUser||(perms.isManager&&u.reporting_to===user?.id)||isMe
                  return (
                    <tr key={u.id} style={{ background:isMe?'#f8fafc':undefined, cursor:'pointer' }} className={activeSelectedUser?.id===u.id?'active-row':''} onClick={()=>setSelectedUser(u)}>
                      <td onClick={e=>e.stopPropagation()}><input type="checkbox" checked={selected.includes(u.id)} onChange={()=>setSelected(p=>p.includes(u.id)?p.filter(x=>x!==u.id):[...p,u.id])}/></td>
                      <td>
                        <div className="member-cell">
                          <div className="member-avatar" style={{ background:hashColor(u.name),width:30,height:30,fontSize:11 }}>{initials(u.name)}</div>
                          <div>
                            <div className="member-name">{u.name}{isMe&&<span style={{ marginLeft:6,fontSize:8,background:'#e0e7ff',color:'#4f46e5',padding:'1px 6px',borderRadius:10,fontWeight:700 }}>YOU</span>}</div>
                            <div className="member-email">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className={`tag role-${u.role}`}>{ROLE_LABELS[u.role]||u.role}</span></td>
                      <td style={{ color:'var(--text-secondary)',fontSize:12 }}>{u.department||'—'}</td>
                      <td><span className={`tag ${u.status==='active'?'tag-success':u.status==='pending'?'tag-warning':'tag-neutral'}`}>{u.status}</span></td>
                      <td style={{ color:'var(--text-muted)',fontSize:12 }}>{u.join_date?new Date(u.join_date).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—'}</td>
                      <td onClick={e=>e.stopPropagation()}>
                        <div className="action-btns">
                          {canEdit&&<button className="icon-btn" title="Edit" onClick={()=>openEdit(u)}><span className="material-icons">edit</span></button>}
                          {(perms.isAdmin||perms.isHR||perms.isManager)&&<button className="icon-btn" title="Documents" onClick={()=>openDocuments(u)} style={{ color:'var(--accent)' }}><span className="material-icons">folder_open</span></button>}
                          {perms.canDeleteUser&&!isMe&&<button className="icon-btn danger" title="Delete" onClick={()=>handleDelete(u.id)}><span className="material-icons">delete</span></button>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* ── Grid view ── */
          <div className="people-card-grid">
            {filtered.map((u, idx) => {
              const isMe = u.id===user?.id
              const cardPct = getProgressVal(u)
              const isCardSelected = activeSelectedUser?.id===u.id
              return (
                <div key={u.id} className={`people-3d-card ${isCardSelected?'selected':''}`} onClick={()=>setSelectedUser(u)} style={{ animationDelay:`${idx*0.04}s` }}>
                  <button className="card-dots-btn" onClick={e=>toggleMenu(e,u.id)}><span className="material-icons">more_vert</span></button>
                  {menuOpenId===u.id && <DotsMenu u={u} />}

                  <div className={`people-avatar-container ${getStatusColorClass(u.status)}`}>
                    <div className="people-avatar-ring" /><div className="people-avatar-indicator" />
                    <div className="people-3d-card-avatar" style={{ background:hashColor(u.name) }}>{initials(u.name)}</div>
                  </div>
                  <div className="people-card-name">{u.name}{isMe&&<span style={{ marginLeft:6,fontSize:8,background:'#e0e7ff',color:'#4f46e5',padding:'1px 5px',borderRadius:10,fontWeight:700 }}>YOU</span>}</div>
                  <div className="people-card-email">{u.email}</div>
                  <div className="people-card-progress-section">
                    <div className="people-card-progress-track"><div className="people-card-progress-fill" style={{ width:`${cardPct}%` }} /></div>
                    <span className="people-card-progress-val">{cardPct}%</span>
                  </div>
                  <div className="people-card-role-label">{getRoleDisplay(u)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Right sidebar ── */}
      <div className="details-sidebar">

        {/* ── Name + role ── */}
        <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
          <span className="sidebar-section-title">Selected Member</span>
          <h2 className="sidebar-main-title" style={{ marginBottom:0 }}>{activeSelectedUser?.name||'—'}</h2>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
            {activeSelectedUser?.role && (
              <span className={`tag role-${activeSelectedUser.role}`} style={{ fontSize:10 }}>
                {ROLE_LABELS[activeSelectedUser.role]||activeSelectedUser.role}
              </span>
            )}
            {activeSelectedUser?.status && (
              <span className={`tag ${activeSelectedUser.status==='active'?'tag-success':activeSelectedUser.status==='pending'?'tag-warning':'tag-neutral'}`} style={{ fontSize:10 }}>
                {activeSelectedUser.status}
              </span>
            )}
          </div>
        </div>

        {/* ── Time log gauge ── */}
        <div className="time-log-gauge-container">
          <div className="gauge-svg-wrap">
            <svg width="160" height="160" viewBox="0 0 160 160">
              <defs><linearGradient id="gaugeGradient" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#4f46e5"/><stop offset="100%" stopColor="#6366f1"/></linearGradient></defs>
              <circle cx="80" cy="80" r="65" className="gauge-bg"/>
              <circle cx="80" cy="80" r="65" className="gauge-fill" strokeDasharray="408.4" strokeDashoffset={408.4-(pct/100)*408.4}/>
            </svg>
            <div className="gauge-center-text">
              <span className="gauge-percentage">{pct}%</span>
              <span className="gauge-label">Attendance</span>
            </div>
          </div>
          <div className="gauge-nav-row">
            <button className="gauge-nav-btn" onClick={handlePrevUser}><span className="material-icons">chevron_left</span></button>
            <button className="gauge-nav-btn" onClick={handleNextUser}><span className="material-icons">chevron_right</span></button>
          </div>
        </div>

        {/* ── Employee Info ── */}
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <span className="sidebar-section-title">Employee Info</span>

          {/* Employee ID */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt,#f8f9fa)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'#e0e7ff', color:'#4f46e5', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:15 }}>badge</span>
            </div>
            <div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Employee ID</div>
              <div style={{ fontSize:13, fontWeight:700, fontFamily:'monospace', color:'var(--text-primary)', letterSpacing:'0.04em' }}>
                {activeSelectedUser?.employee_id||'—'}
              </div>
            </div>
          </div>

          {/* Joining Date + Tenure */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt,#f8f9fa)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'#e8f5e9', color:'#107c41', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:15 }}>event</span>
            </div>
            <div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Joined</div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>
                {activeSelectedUser?.join_date
                  ? new Date(activeSelectedUser.join_date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
                  : '—'}
              </div>
              {activeSelectedUser?.join_date && (() => {
                const months = Math.floor((Date.now() - new Date(activeSelectedUser.join_date)) / (1000*60*60*24*30.5))
                const y = Math.floor(months/12), m = months%12
                return <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:1 }}>{y>0?`${y}y `:''}{ m>0?`${m}mo `:''}tenure</div>
              })()}
            </div>
          </div>

          {/* Avg Hours */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt,#f8f9fa)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'#fff4ce', color:'#835c00', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:15 }}>schedule</span>
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Avg Daily Hours</div>
              <div style={{ display:'flex', alignItems:'baseline', gap:4 }}>
                <span style={{ fontSize:16, fontWeight:700, color:'var(--text-primary)' }}>{((pct/100)*8.5).toFixed(1)}h</span>
                <span style={{ fontSize:11, color:'var(--text-muted)' }}>/ 8.5h target</span>
              </div>
              {/* mini progress bar */}
              <div style={{ height:3, background:'var(--border)', borderRadius:4, marginTop:4 }}>
                <div style={{ height:'100%', width:`${Math.min(pct,100)}%`, background: pct>=90?'#107c41':pct>=70?'#835c00':'#d13438', borderRadius:4, transition:'width .3s' }}/>
              </div>
            </div>
          </div>

          {/* Department */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt,#f8f9fa)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'#fde7e9', color:'#d13438', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:15 }}>domain</span>
            </div>
            <div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Department</div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{activeSelectedUser?.department||'—'}</div>
            </div>
          </div>
        </div>

        {/* ── Quick Actions ── */}
        {activeSelectedUser && (perms.isAdmin||perms.isHR||perms.isManager) && activeSelectedUser.id !== user?.id && (
          <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
            <span className="sidebar-section-title">Quick Actions</span>
            <button className="btn btn-secondary btn-sm" style={{ justifyContent:'flex-start', gap:8 }} onClick={()=>openEdit(activeSelectedUser)}>
              <span className="material-icons" style={{ fontSize:15 }}>edit</span>Edit Role &amp; Details
            </button>
            <button className="btn btn-secondary btn-sm" style={{ justifyContent:'flex-start', gap:8, color:'var(--accent)' }} onClick={()=>openDocuments(activeSelectedUser)}>
              <span className="material-icons" style={{ fontSize:15 }}>folder_open</span>Manage Documents
            </button>
          </div>
        )}

        <div className="declaration-card">
          <div className="declaration-icon"><span className="material-icons" style={{ fontSize:18 }}>chat_bubble</span></div>
          <div className="declaration-text"><span className="sidebar-section-title" style={{ color:'#4f46e5', fontSize:9 }}>Declaration Center</span>Internal messages</div>
          <span className="material-icons declaration-arrow" style={{ fontSize:18 }}>expand_more</span>
        </div>
      </div>

      {/* ── Add/Edit Member Modal ── */}
      {showModal && (
        <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&setShowModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h3>{editUser ? 'Edit Member' : perms.isManager ? 'Add Team Member' : 'Invite New Member'}</h3>
              <button className="modal-close" onClick={()=>setShowModal(false)}><span className="material-icons">close</span></button>
            </div>
            <div className="modal-body">
              <div className="form-group"><label className="form-label">Full Name *</label><input className="form-input" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Full name"/></div>
              <div className="form-group"><label className="form-label">Work Email *</label><input className="form-input" type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="email@company.com" disabled={!!editUser}/></div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                {!perms.isManager && (
                  <div className="form-group">
                    <label className="form-label">
                      Role{' '}
                      {editUser && <span style={{ fontSize:10, background:'#e0e7ff', color:'#4f46e5', padding:'1px 6px', borderRadius:8, marginLeft:4 }}>Changing role updates permissions instantly</span>}
                    </label>
                    <select className="form-select" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>
                      {roleOpts.map(r=><option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  </div>
                )}
                <div className="form-group"><label className="form-label">Status</label><select className="form-select" value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="pending">Pending</option><option value="inactive">Inactive</option></select></div>
              </div>
              <div className="form-group"><label className="form-label">Department</label><input className="form-input" value={form.department} onChange={e=>setForm({...form,department:e.target.value})} placeholder="e.g. Engineering · Platform"/></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="+91 98765 43210"/></div>
              {(perms.isAdmin||perms.isHR) && <div className="form-group"><label className="form-label">Reporting To (User ID)</label><input className="form-input" value={form.reporting_to} onChange={e=>setForm({...form,reporting_to:e.target.value})} placeholder="Manager's user ID" type="number"/></div>}

              {/* ── Personal & Legal ─────────────────────────────────── */}
              <div style={{ margin:'8px 0 4px', paddingTop:12, borderTop:'1px solid var(--border)', display:'flex', alignItems:'center', gap:8 }}>
                <span className="material-icons" style={{ fontSize:15, color:'var(--text-muted)' }}>shield</span>
                <span style={{ fontSize:12, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em' }}>Personal &amp; Legal Information</span>
                <span style={{ fontSize:11, color:'var(--text-muted)', fontStyle:'italic' }}>· visible to HR &amp; Admin only</span>
              </div>

              <div className="form-group">
                <label className="form-label">Address</label>
                <textarea
                  className="form-input"
                  style={{ minHeight:64, resize:'vertical', fontSize:13 }}
                  value={form.address}
                  onChange={e=>setForm({...form,address:e.target.value})}
                  placeholder="Full residential address"
                />
              </div>

              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div className="form-group">
                  <label className="form-label">PAN Number</label>
                  <input
                    className="form-input"
                    value={form.pan}
                    onChange={e=>setForm({...form,pan:e.target.value.toUpperCase()})}
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    style={{ fontFamily:'monospace', letterSpacing:'0.08em' }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Aadhaar (masked)</label>
                  <input
                    className="form-input"
                    value={form.aadhaar_masked}
                    onChange={e=>setForm({...form,aadhaar_masked:e.target.value})}
                    placeholder="XXXX XXXX 1234"
                    maxLength={14}
                    style={{ fontFamily:'monospace', letterSpacing:'0.08em' }}
                  />
                  <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:3 }}>Store last 4 digits only</div>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Bank Account (masked)</label>
                <input
                  className="form-input"
                  value={form.bank_account_masked}
                  onChange={e=>setForm({...form,bank_account_masked:e.target.value})}
                  placeholder="XXXX XXXX 7890"
                  style={{ fontFamily:'monospace', letterSpacing:'0.08em' }}
                />
                <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:3 }}>Store last 4 digits only — never store full account numbers</div>
              </div>

              {formErr&&<p style={{ color:'var(--danger)',fontSize:13,marginTop:4 }}>{formErr}</p>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={()=>setShowModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving?'Saving…':editUser?'Save Changes':perms.isManager?'Add to Team':'Send Invite'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Documents Modal ── */}
      {docsUser && <DocumentsModal targetUser={docsUser} onClose={()=>setDocsUser(null)} />}
    </div>
  )
}
