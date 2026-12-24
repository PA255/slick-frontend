import AvatarFill from '../../components/AvatarFill'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { getUsers, updateOrgRolePermissions, createUser, updateUser, deleteUser, exportTeamPdf, createOrgRole, updateOrgRole, deleteOrgRole, bulkAssignRole } from './api'
import { getDocuments, uploadDocument, downloadDocument, deleteDocument, uploadProfilePicture, listChangeRequests, approveChangeRequest, rejectChangeRequest } from '../profile/api'
import { useAuth } from '../../context/AuthContext'
import { usePermissions } from '../../hooks/usePermissions'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../../context/ConfirmContext'
import { friendlyError } from '../../lib/axios'

// ─── helpers ─────────────────────────────────────────────────────────────────
function initials(name) { return name?.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'U' }
function hashColor(name) {
  const c = ['#2563eb','#16a34a','#8764b8','#dc2626','#b45309','#004e8c','#038387']
  let h = 0; for (let ch of (name||'')) h = (h*31+ch.charCodeAt(0))%c.length; return c[h]
}
function docIcon(type='') {
  const t = type.toLowerCase()
  if (t.includes('identity'))   return { icon:'badge',            color:'#2563eb', bg:'rgba(37,99,235,.12)' }
  if (t.includes('employment')) return { icon:'work',             color:'#16a34a', bg:'rgba(22,163,74,.12)' }
  if (t.includes('financial'))  return { icon:'account_balance',  color:'#b45309', bg:'rgba(180,83,9,.12)' }
  return                               { icon:'description',      color:'#8764b8', bg:'rgba(135,100,184,.14)' }
}

// Keyboard activation for non-button clickable elements (role="button")
const onActivateKey = (fn) => (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() }
}
// PAN shown as first 2 + last 2 characters only
const maskPan = (pan = '') => pan.length > 4 ? pan.slice(0, 2) + '•'.repeat(pan.length - 4) + pan.slice(-2) : pan
const last4Digits = (v) => (v || '').replace(/\D/g, '').slice(-4)
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const LAST4_RE = /^\d{4}$/

const getRoleLabel = (u) => u?.custom_role_name || u?.role || ''
const DOC_TYPES   = ['Identity','Employment','Financial','Education','Medical','Other']
const WIZARD_DOCS = [
  { key:'offer_letter', label:'Offer Letter',           mandatory:true  },
  { key:'pan_card',     label:'PAN Card',               mandatory:true  },
  { key:'aadhaar',      label:'Aadhaar Card',           mandatory:true  },
  { key:'education',    label:'Education Certificate',  mandatory:true  },
  { key:'bank_details', label:'Bank Details / Passbook',mandatory:true  },
  { key:'experience',   label:'Experience Certificate', mandatory:false },
  { key:'identity',     label:'Other Identity Proof',   mandatory:false },
]
function matchDoc(doc, key) {
  const text = ((doc.doc_type||'')+' '+(doc.doc_name||'')).toLowerCase()
  if (key==='offer_letter') return text.includes('offer')
  if (key==='pan_card')     return text.includes('pan')
  if (key==='aadhaar')      return text.includes('aadhaar')||text.includes('aadhar')
  if (key==='education')    return text.includes('education')
  if (key==='bank_details') return text.includes('bank')||text.includes('financial')
  if (key==='experience')   return text.includes('experience')||text.includes('employment')
  if (key==='identity')     return text.includes('identity')
  return false
}
const EMPTY_FORM  = {
  name:'', email:'', role:'member', designation:'', department:'', status:'active',
  phone:'', employee_id:'', reporting_to:'',
  birthdate:'', join_date:'', experience_years:'',
  address:'', pan:'', aadhaar_masked:'', bank_account_masked:'',
  bank_name:'', ifsc_code:'',
  custom_role_id: null,
}

// ─── Documents Modal ──────────────────────────────────────────────────────────
function DocumentsModal({ targetUser, onClose, onPictureUploaded }) {
  const toast   = useToast()
  const confirm = useConfirm()
  const [docs,           setDocs]           = useState([])
  const [loading,        setLoading]        = useState(true)
  const [loadErr,        setLoadErr]        = useState('')
  const [uploading,      setUploading]      = useState(false)
  const [deleting,       setDeleting]       = useState(null)
  const [file,           setFile]           = useState(null)
  const [docType,        setDocType]        = useState('Identity')
  const [uploadErr,      setUploadErr]      = useState('')
  const [uploadOk,       setUploadOk]       = useState('')
  const [picUploading,   setPicUploading]   = useState(false)
  const [picUrl,         setPicUrl]         = useState(targetUser.profile_picture_url || null)
  const fileRef    = useRef()
  const picFileRef = useRef()

  const loadDocs = useCallback(async () => {
    setLoading(true); setLoadErr('')
    try { const r = await getDocuments(targetUser.id); setDocs(r.data || []) }
    catch (e) { setDocs([]); setLoadErr(friendlyError(e, 'Could not load documents.')) }
    finally { setLoading(false) }
  }, [targetUser.id])

  useEffect(() => { loadDocs() }, [loadDocs])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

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
      setUploadErr(friendlyError(e, 'Upload failed.'))
    } finally {
      setUploading(false)
    }
  }

  // S3 docs: open presigned URL directly in new tab — no blob download needed
  const handleDownload = (doc) => {
    if (!doc.has_file) { toast.warning('This document has no file attached.'); return }
    if (doc.file_url) { window.open(doc.file_url, '_blank', 'noopener'); return }
    // legacy local file fallback
    downloadDocument(targetUser.id, doc.id).then(r => {
      const url = URL.createObjectURL(r.data)
      const a = document.createElement('a')
      a.href = url; a.download = doc.doc_name
      document.body.appendChild(a); a.click()
      document.body.removeChild(a); URL.revokeObjectURL(url)
    }).catch(() => { /* API client already shows an error toast */ })
  }

  const handleDelete = async (doc) => {
    if (deleting) return
    if (!(await confirm({ title: 'Delete document?', message: `"${doc.doc_name}" will be permanently deleted.`, confirmLabel: 'Delete', danger: true }))) return
    setDeleting(doc.id)
    try { await deleteDocument(targetUser.id, doc.id); await loadDocs() }
    catch { /* API client already shows an error toast */ }
    finally { setDeleting(null) }
  }

  const handlePicUpload = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    setPicUploading(true)
    try {
      const r = await uploadProfilePicture(targetUser.id, f)
      setPicUrl(r.data.profile_picture_url)
      if (onPictureUploaded) onPictureUploaded(targetUser.id, r.data.profile_picture_url)
    } catch {
      // API client already shows an error toast
    } finally {
      setPicUploading(false)
      if (picFileRef.current) picFileRef.current.value = ''
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 600, width: '95vw' }} role="dialog" aria-modal="true" aria-labelledby="user-docs-title">

        {/* Header */}
        <div className="modal-header">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            {/* Avatar with picture-upload on hover */}
            <label style={{ position:'relative', cursor:'pointer', flexShrink:0 }} title="Change profile picture">
              <div style={{ width:40, height:40, borderRadius:'50%', overflow:'hidden', background:hashColor(targetUser.name), display:'flex', alignItems:'center', justifyContent:'center', color:'white', fontWeight:700, fontSize:14 }}>
                {picUrl
                  ? <img src={picUrl} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} />
                  : initials(targetUser.name)}
              </div>
              {picUploading
                ? <div style={{ position:'absolute', inset:0, borderRadius:'50%', background:'rgba(0,0,0,.45)', display:'flex', alignItems:'center', justifyContent:'center' }}><span className="spinner" style={{ width:14, height:14, borderWidth:2, borderColor:'white', borderTopColor:'transparent' }} /></div>
                : <div style={{ position:'absolute', inset:0, borderRadius:'50%', background:'rgba(0,0,0,.35)', display:'flex', alignItems:'center', justifyContent:'center', opacity:0, transition:'opacity .2s' }} onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=0}><span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'white' }}>photo_camera</span></div>}
              <input ref={picFileRef} type="file" accept="image/*" className="sr-only" aria-label={`Change profile picture for ${targetUser.name}`} disabled={picUploading} onChange={handlePicUpload} />
            </label>
            <div>
              <div id="user-docs-title" style={{ fontWeight:700, fontSize:15 }}>{targetUser.name}</div>
              <div style={{ fontSize:12, color:'var(--text-muted)' }}>{getRoleLabel(targetUser)} · {targetUser.department || 'No dept'}</div>
            </div>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close documents"><span className="material-icons" aria-hidden="true">close</span></button>
        </div>

        <div className="modal-body" style={{ padding: '20px 24px', display:'flex', flexDirection:'column', gap:20 }}>

          {/* Upload section */}
          <div style={{ background:'var(--surface-alt)', borderRadius:10, padding:16, border:'1px solid var(--border)' }}>
            <div style={{ fontWeight:600, fontSize:13, marginBottom:12, display:'flex', alignItems:'center', gap:6 }}>
              <span className="material-icons" style={{ fontSize:16, color:'var(--accent)' }}>upload_file</span>
              Upload New Document
            </div>
            <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'flex-end' }}>
              {/* File picker */}
              <div style={{ flex:2, minWidth:180 }}>
                <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>File *</div>
                <label style={{ display:'flex', alignItems:'center', gap:8, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:6, padding:'7px 12px', cursor:'pointer', fontSize:13, color: file ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color:'var(--accent)' }}>attach_file</span>
                  <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    {file ? file.name : 'Choose file…'}
                  </span>
                  <input ref={fileRef} type="file" className="sr-only" aria-label="Choose document file" onChange={e => { setFile(e.target.files[0] || null); setUploadErr(''); setUploadOk('') }} />
                </label>
              </div>

              {/* Doc type */}
              <div style={{ flex:1, minWidth:120 }}>
                <label htmlFor="user-doc-type" style={{ display:'block', fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>Document Type</label>
                <select id="user-doc-type" className="form-select" value={docType} onChange={e => setDocType(e.target.value)} style={{ height:36 }}>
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
            ) : loadErr ? (
              <div className="empty-state" role="alert" style={{ padding:'28px 0' }}>
                <span className="material-icons" aria-hidden="true" style={{ color:'var(--danger)' }}>error_outline</span>
                <p>{loadErr}</p>
                <button className="btn btn-secondary btn-sm" onClick={loadDocs}>Retry</button>
              </div>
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
                    <div key={doc.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 14px', background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8 }}>
                      {/* Icon */}
                      <div style={{ width:36, height:36, borderRadius:8, background:di.bg, color:di.color, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                        <span className="material-icons" style={{ fontSize:18 }}>{di.icon}</span>
                      </div>

                      {/* Info */}
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontWeight:600, fontSize:13, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{doc.doc_name}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>
                          {[doc.doc_type, doc.file_size, doc.upload_date].filter(Boolean).join(' · ')}
                          {doc.verified && (
                            <span style={{ marginLeft:8, color:'var(--success)', fontWeight:600, display:'inline-flex', alignItems:'center', gap:2, verticalAlign:'middle' }}>
                              <span className="material-icons" aria-hidden="true" style={{ fontSize:13 }}>verified</span>Verified
                            </span>
                          )}
                        </div>
                      </div>

                      {/* File status chip */}
                      <span className={`tag ${doc.has_file ? 'tag-success' : 'tag-neutral'}`} style={{ fontSize:10, flexShrink:0 }}>
                        {doc.has_file ? 'File ready' : 'No file'}
                      </span>

                      {/* Actions */}
                      <div style={{ display:'flex', gap:4, flexShrink:0 }}>
                        <button
                          className="icon-btn"
                          title={doc.has_file ? 'Open / Download' : 'No file to download'}
                          aria-label={`Open ${doc.doc_name}`}
                          onClick={() => handleDownload(doc)}
                          disabled={!doc.has_file}
                          style={{ opacity: doc.has_file ? 1 : 0.35 }}
                        >
                          <span className="material-icons" aria-hidden="true">open_in_new</span>
                        </button>
                        <button className="icon-btn danger" title="Delete" aria-label={`Delete ${doc.doc_name}`} onClick={() => handleDelete(doc)} disabled={deleting !== null}>
                          {deleting === doc.id
                            ? <span className="spinner" style={{ width:14, height:14, borderWidth:2 }} />
                            : <span className="material-icons" aria-hidden="true">delete</span>}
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
/** Small tag for non-permanent staff: "Contract · Agency" or "Temporary". */
function WorkerChip({ u }) {
  const contract = u.worker_type === 'contract'
  const label = contract ? `Contract${u.contractor_name ? ` · ${u.contractor_name}` : ''}` : 'Temporary'
  return (
    <span title={label} style={{ marginLeft:6, fontSize:9, fontWeight:700, padding:'1px 6px', borderRadius:10, whiteSpace:'nowrap',
      background: contract ? 'rgba(8,145,178,.12)' : 'rgba(202,138,4,.14)', color: contract ? '#0e7490' : '#a16207' }}>
      {label}
    </span>
  )
}

export default function UserManagement() {
  const { user, refreshPermissions, permissions } = useAuth()
  const perms = usePermissions()
  // Seats come from the plan; the server enforces the limit, this just explains it up front
  const seatInfo = permissions?.subscription
  const seatsFull = !!(seatInfo?.max_members && seatInfo.seats_left === 0)
  const addBlockedReason = seatInfo?.status === 'expired'
    ? 'Your subscription has expired. Renew it on the Billing page to add employees.'
    : seatsFull
      ? `All ${seatInfo.max_members} seats on your ${seatInfo.plan_name || ''} plan are in use. Upgrade the plan or deactivate employees who have left.`
      : ''
  const toast   = useToast()
  const confirm = useConfirm()
  const orgRoles = perms.customRoles   // from /auth/permissions — no separate API call
  const [users,        setUsers]        = useState([])
  const [filter,       setFilter]       = useState('all')
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState(null)
  const [showModal,    setShowModal]    = useState(false)
  const [editUser,     setEditUser]     = useState(null)
  const [form,         setForm]         = useState(EMPTY_FORM)
  const [saving,       setSaving]       = useState(false)
  const [formErr,      setFormErr]      = useState('')
  const [wizardStep,   setWizardStep]   = useState(1)
  const [fieldErrors,  setFieldErrors]  = useState({})
  const [viewMode,     setViewMode]     = useState('grid')
  const [selectedUser, setSelectedUser] = useState(null)
  const [searchQuery,  setSearchQuery]  = useState('')
  const [selectedDept, setSelectedDept] = useState('all')
  const [selectedRole, setSelectedRole] = useState('all')
  const [menuOpenId,   setMenuOpenId]   = useState(null)
  const [docsUser,     setDocsUser]     = useState(null)   // user whose docs modal is open
  const [pdfExporting, setPdfExporting] = useState(false)
  const [activeTab,       setActiveTab]       = useState('all')  // 'all' | 'org' | 'permissions' | 'profile-requests'
  const [rolePerms,       setRolePerms]       = useState({})
  const [permsSaving,     setPermsSaving]     = useState({})
  const [permsErr,        setPermsErr]        = useState('')
  // Role CRUD
  const [roleModal,       setRoleModal]       = useState(null)   // null | { mode:'create' } | { mode:'edit', role }
  const [roleForm,        setRoleForm]        = useState({ name:'', color:'#5b58e8', description:'' })
  const [roleSaving,      setRoleSaving]      = useState(false)
  const [roleErr,         setRoleErr]         = useState('')
  const [deleteConfirm,   setDeleteConfirm]   = useState(null)   // role object to confirm deletion
  const [profileRequests, setProfileRequests] = useState([])
  const [reqsLoading,     setReqsLoading]     = useState(false)
  const [reqsErr,         setReqsErr]         = useState('')
  const [deletingUserId,  setDeletingUserId]  = useState(null)
  const [panEditing,      setPanEditing]      = useState(false)  // edit mode: PAN stays masked until "Change"
  const initialFormRef = useRef(EMPTY_FORM)   // snapshot to detect unsaved wizard input
  const closingWizardRef = useRef(false)
  const closeWizardRef   = useRef(null)
  const [rejectModal,     setRejectModal]     = useState(null)  // { id, reason }
  const [reviewingId,     setReviewingId]     = useState(null)
  const [orgView,         setOrgView]         = useState('dept')  // 'dept' | 'tree'
  const [deptBulkAssign, setDeptBulkAssign]   = useState(null)   // { dept, roleId, saving, err }
  const [step3Docs,      setStep3Docs]       = useState([])
  const [step3Loading,   setStep3Loading]    = useState(false)
  const [step3Uploading, setStep3Uploading]  = useState(null)   // key of doc being uploaded
  const [step3Deleting,  setStep3Deleting]   = useState(null)   // doc.id being deleted


  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try { const r = await getUsers(); setUsers(r.data || []) }
    catch (e) { setError(e?.response?.data?.message || 'Failed to load users') }
    finally { setLoading(false) }
  }, [])

  const handleBulkAssign = useCallback(async () => {
    if (!deptBulkAssign) return
    const { dept, roleId } = deptBulkAssign
    const ids = users.filter(u => (u.department || 'General') === dept).map(u => u.id)
    if (!ids.length) return
    const roleName = roleId ? (perms.customRoles.find(r => String(r.id) === String(roleId))?.name || 'the selected role') : null
    const ok = await confirm({
      title: `Change role for ${dept}?`,
      message: roleName
        ? `Assign "${roleName}" to all ${ids.length} member${ids.length !== 1 ? 's' : ''} in ${dept}? Their current roles will be replaced.`
        : `Clear the custom role for all ${ids.length} member${ids.length !== 1 ? 's' : ''} in ${dept}? They will fall back to their base role.`,
      confirmLabel: 'Apply to all',
      danger: true,
    })
    if (!ok) return
    setDeptBulkAssign(p => ({ ...p, saving: true, err: '' }))
    try {
      await bulkAssignRole({ user_ids: ids, custom_role_id: roleId ? parseInt(roleId) : null })
      setDeptBulkAssign(null)
      load()
    } catch(e) {
      setDeptBulkAssign(p => ({ ...p, saving: false, err: friendlyError(e, 'Failed to assign role') }))
    }
  }, [deptBulkAssign, users, load, confirm, perms.customRoles])

  const loadProfileRequests = useCallback(async () => {
    setReqsLoading(true); setReqsErr('')
    try { const r = await listChangeRequests(); setProfileRequests(r.data || []) }
    catch (e) { setReqsErr(friendlyError(e, 'Could not load profile change requests.')) }
    finally { setReqsLoading(false) }
  }, [])

  const handleApproveRequest = async (id) => {
    setReviewingId(id)
    try { await approveChangeRequest(id); await loadProfileRequests() }
    catch { /* API client already shows an error toast */ }
    finally { setReviewingId(null) }
  }

  const handleRejectRequest = async () => {
    if (!rejectModal) return
    setReviewingId(rejectModal.id)
    try {
      await rejectChangeRequest(rejectModal.id, rejectModal.reason)
      setRejectModal(null)
      await loadProfileRequests()
    } catch { /* API client already shows an error toast */ }
    finally { setReviewingId(null) }
  }

  // Build rolePerms keyed by role id from org custom roles
  useEffect(() => {
    const rp = {}
    perms.customRoles.forEach(r => { rp[r.id] = r.permissions || { nav: {}, actions: {} } })
    setRolePerms(rp)
  }, [perms.customRoles])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (activeTab === 'profile-requests' && perms.canApproveProfileRequests) {
      loadProfileRequests()
    }
  }, [activeTab, perms.canApproveProfileRequests, loadProfileRequests])

  useEffect(() => {
    if (wizardStep === 3 && editUser) {
      setStep3Loading(true)
      getDocuments(editUser.id)
        .then(r => setStep3Docs(r.data || []))
        .catch(() => setStep3Docs([]))
        .finally(() => setStep3Loading(false))
    } else if (wizardStep !== 3) {
      setStep3Docs([])
    }
  }, [wizardStep, editUser])

  // Escape closes the add/edit wizard (with the same unsaved-changes check as the overlay)
  useEffect(() => {
    if (!showModal) return
    const onKey = e => { if (e.key === 'Escape') closeWizardRef.current?.() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showModal])

  // ── helpers ──────────────────────────────────────────────────────────────────
  const getRoleDisplay = (u) => {
    if (!u) return ''
    const label = getRoleLabel(u)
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
    const initial = { ...EMPTY_FORM, reporting_to: perms.isManager ? String(user?.id??'') : '' }
    setEditUser(null)
    setForm(initial); initialFormRef.current = initial; setPanEditing(false)
    setFormErr(''); setFieldErrors({}); setWizardStep(1); setShowModal(true)
  }
  const openEdit = (u) => {
    setEditUser(u)
    const initial = {
      name: u.name, email: u.email, role: u.role,
      designation: u.designation||'',
      department: u.department||'', status: u.status,
      phone: u.phone||'', employee_id: u.employee_id||'',
      reporting_to: u.reporting_to?.toString()||'',
      birthdate: u.birthdate||'',
      join_date: u.join_date||'',
      experience_years: u.experience_years!=null ? String(u.experience_years) : '',
      address: u.address||'',
      pan: u.pan||'',
      // Only the last 4 digits are ever kept client-side (legacy values may hold more)
      aadhaar_masked: last4Digits(u.aadhaar_masked),
      bank_account_masked: last4Digits(u.bank_account_masked),
      bank_name: u.bank_name||'',
      ifsc_code: u.ifsc_code||'',
      custom_role_id: u.custom_role_id || null,
    }
    setForm(initial); initialFormRef.current = initial; setPanEditing(false)
    setFormErr(''); setFieldErrors({}); setWizardStep(1); setShowModal(true)
  }
  const openDocuments = (u) => { setDocsUser(u); setMenuOpenId(null) }

  const handleSave = async () => {
    if (!form.name || !form.email) { setFormErr('Name and email are required'); setWizardStep(1); return }
    setSaving(true); setFormErr('')
    try {
      const payload = {
        name: form.name, email: form.email,
        role: form.custom_role_id ? 'member' : form.role,
        custom_role_id: form.custom_role_id || null,
        designation: form.designation || undefined,
        department: form.department || undefined,
        status: form.status, phone: form.phone || undefined,
        employee_id: form.employee_id || undefined,
        reporting_to: form.reporting_to ? parseInt(form.reporting_to) : undefined,
        birthdate: form.birthdate || undefined,
        join_date: form.join_date || undefined,
        experience_years: form.experience_years ? parseInt(form.experience_years) : undefined,
        address: form.address || undefined,
        pan: (!editUser || panEditing) ? (form.pan || undefined) : undefined,   // the server only ever sends a masked PAN back
        aadhaar_masked: form.aadhaar_masked || undefined,
        bank_account_masked: form.bank_account_masked || undefined,
        bank_name: form.bank_name || undefined,
        ifsc_code: form.ifsc_code || undefined,
      }
      if (editUser) await updateUser(editUser.id, payload)
      else await createUser(payload)
      setShowModal(false); load()
      refreshPermissions()   // seat counts on the Add button
    } catch (e) { setFormErr(friendlyError(e, 'Save failed')) }
    finally { setSaving(false) }
  }

  // ── wizard validation (shared by the Next button and the step bar) ──────────
  const validateStep = (step) => {
    const errs = {}
    if (step === 1) {
      if (!form.name.trim())            errs.name            = 'Full name is required'
      if (!form.email.trim())           errs.email           = 'Work email is required'
      if (!form.birthdate)              errs.birthdate       = 'Date of birth is required'
      if (!form.role && !form.custom_role_id) errs.role      = 'Role is required'
      if (!form.department.trim())      errs.department      = 'Department is required'
      if (!form.designation.trim())     errs.designation     = 'Designation is required'
      if (!form.experience_years)       errs.experience_years= 'Experience is required'
    }
    if (step === 2) {
      // Bank details are required when inviting; optional when editing an existing member
      if (!editUser) {
        if (!form.bank_name.trim())           errs.bank_name           = 'Bank name is required'
        if (!form.bank_account_masked.trim()) errs.bank_account_masked = 'Account number (last 4) is required'
        if (!form.ifsc_code.trim())           errs.ifsc_code           = 'IFSC code is required'
      }
      if (form.bank_account_masked && !LAST4_RE.test(form.bank_account_masked)) errs.bank_account_masked = 'Enter exactly the last 4 digits'
      if (form.aadhaar_masked && !LAST4_RE.test(form.aadhaar_masked))           errs.aadhaar_masked      = 'Enter exactly the last 4 digits'
      if (form.pan && (!editUser || panEditing) && !PAN_RE.test(form.pan))       errs.pan                 = 'PAN must look like ABCDE1234F'
    }
    return errs
  }
  // Move to a step, validating every step in between when going forward
  const goToStep = (target) => {
    if (target > wizardStep) {
      for (let st = wizardStep; st < target; st++) {
        const errs = validateStep(st)
        if (Object.keys(errs).length) { setFieldErrors(errs); setWizardStep(st); return }
      }
    }
    setFieldErrors({}); setFormErr(''); setWizardStep(target)
  }
  const requestCloseWizard = async () => {
    if (closingWizardRef.current) return
    const dirty = JSON.stringify(form) !== JSON.stringify(initialFormRef.current)
    if (dirty) {
      closingWizardRef.current = true
      const ok = await confirm({ title: 'Discard changes?', message: 'You have unsaved information in this form. Close it and lose your changes?', confirmLabel: 'Discard', danger: true })
      closingWizardRef.current = false
      if (!ok) return
    }
    setShowModal(false)
  }
  closeWizardRef.current = saving ? null : requestCloseWizard

  const handleDelete = async (u) => {
    if (deletingUserId) return
    const ok = await confirm({ title: 'Remove member?', message: `${u.name || 'This user'} will be deleted. This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    setDeletingUserId(u.id)
    try {
      await deleteUser(u.id)
      toast.success(`${u.name || 'Member'} removed`)
      if (selectedUser?.id === u.id) setSelectedUser(null)
      load()
      refreshPermissions()
    } catch { /* API client already shows an error toast */ }
    finally { setDeletingUserId(null) }
  }

  const handleStep3Upload = async (e, docKey, docLabel) => {
    const file = e.target.files[0]
    if (!file || !editUser) { if (e.target) e.target.value = ''; return }
    setStep3Uploading(docKey)
    try {
      await uploadDocument(editUser.id, file, docLabel)
      const r = await getDocuments(editUser.id)
      setStep3Docs(r.data || [])
    } catch { /* API client already shows an error toast */ }
    finally { setStep3Uploading(null); if (e.target) e.target.value = '' }
  }

  const handleStep3Delete = async (doc) => {
    if (step3Deleting) return
    if (!(await confirm({ title: 'Delete document?', message: `"${doc.doc_name}" will be permanently deleted.`, confirmLabel: 'Delete', danger: true }))) return
    setStep3Deleting(doc.id)
    try {
      await deleteDocument(editUser.id, doc.id)
      const r = await getDocuments(editUser.id)
      setStep3Docs(r.data || [])
    } catch { /* API client already shows an error toast */ }
    finally { setStep3Deleting(null) }
  }

  const exportPDF = useCallback(async () => {
    if (pdfExporting || filtered.length === 0) return
    const parts = []
    if (searchQuery)             parts.push(`Search: "${searchQuery}"`)
    if (selectedDept !== 'all')  parts.push(`Dept: ${selectedDept}`)
    if (selectedRole !== 'all')  parts.push(`Role: ${selectedRole}`)
    if (filter !== 'all')        parts.push(`Status: ${filter}`)
    const subtitle  = parts.length ? parts.join(' - ') : 'All Members'
    const generated = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    setPdfExporting(true)
    try {
      const res = await exportTeamPdf({
        members: filtered.map(u => ({
          name:            u.name,
          email:           u.email,
          role:            u.role,
          custom_role_name: u.custom_role_name,
          department:      u.department,
          status:          u.status,
          employee_id:     u.employee_id,
          join_date:       u.join_date ? new Date(u.join_date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '',
        })),
        subtitle,
        generated,
      })
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `Team_${subtitle.replace(/[^a-z0-9]/gi, '_').slice(0, 30)}_${new Date().toISOString().slice(0, 10)}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      // axios interceptor already shows error toast
    } finally {
      setPdfExporting(false)
    }
  }, [pdfExporting, filtered, searchQuery, selectedDept, selectedRole, filter])

  const roleDropdownValue = form.custom_role_id ? String(form.custom_role_id) : ''
  const handleRoleChange = (val) => {
    const id = parseInt(val)
    if (id) {
      setForm({ ...form, role: 'member', custom_role_id: id })
    } else {
      setForm({ ...form, role: 'member', custom_role_id: null })
    }
  }
  const toggleMenu = (e, uid) => { e.stopPropagation(); setMenuOpenId(menuOpenId===uid?null:uid) }
  const handlePrevUser = () => { if (filtered.length<=1) return; const i=filtered.findIndex(u=>u.id===(selectedUser||filtered[0])?.id); setSelectedUser(filtered[(i-1+filtered.length)%filtered.length]) }
  const handleNextUser = () => { if (filtered.length<=1) return; const i=filtered.findIndex(u=>u.id===(selectedUser||filtered[0])?.id); setSelectedUser(filtered[(i+1)%filtered.length]) }

  const activeSelectedUser = selectedUser || filtered[0] || user

  // ── shared dots-menu renderer ────────────────────────────────────────────────
  const DotsMenu = ({ u }) => {
    const isMe = u.id === user?.id
    const canEdit = perms.canEditAnyUser || (perms.isManager && u.reporting_to === user?.id) || isMe
    const canDocs = perms.isAdmin || perms.isHR || perms.isManager
    if (!canEdit && !canDocs && !(perms.canDeleteUser && !isMe)) return null
    return (
      <div style={{ position:'absolute', top:40, right:12, background:'var(--surface-2)', border:'1px solid var(--border-strong)', borderRadius:8, boxShadow:'0 4px 12px rgba(0,0,0,0.1)', zIndex:10, display:'flex', flexDirection:'column', overflow:'hidden', minWidth:140 }} onClick={e=>e.stopPropagation()}>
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
            <button style={{ background:'none', border:'none', padding:'9px 14px', fontSize:13, textAlign:'left', cursor:'pointer', color:'var(--danger)', display:'flex', alignItems:'center', gap:8 }} disabled={deletingUserId === u.id} onClick={()=>{setMenuOpenId(null);handleDelete(u)}}>
              <span className="material-icons" style={{ fontSize:15, color:'var(--danger)' }}>delete</span>Remove
            </button>
          </>
        )}
      </div>
    )
  }

  if (!perms.canViewUsers) {
    return (
      <div className="page-content" style={{ display:'flex', justifyContent:'center', paddingTop:60 }}>
        <div className="card" style={{ maxWidth:380, padding:32, textAlign:'center' }}>
          <span className="material-icons" aria-hidden="true" style={{ fontSize:48, color:'var(--warning)', marginBottom:12 }}>lock</span>
          <div style={{ fontWeight:700, fontSize:16, marginBottom:8 }}>Access Restricted</div>
          <div style={{ color:'var(--text-secondary)', fontSize:13 }}>You don't have permission to view User Management.</div>
        </div>
      </div>
    )
  }

  return (
    <div className={`people-dashboard-layout${(activeTab === 'permissions' || activeTab === 'profile-requests') ? ' is-wide' : ''}`} onClick={() => setMenuOpenId(null)}>
      <div className="people-main">

        {/* Header */}
        <div className="people-header-row">
          <div className="people-title-wrap"><h1 className="people-title">People</h1></div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <button className="cmd-btn" onClick={exportPDF} disabled={pdfExporting || filtered.length === 0} title="Export filtered list as PDF">
              <span className="material-icons">{pdfExporting ? 'hourglass_top' : 'download'}</span>
              {pdfExporting ? 'Generating…' : 'Export PDF'}
              {!pdfExporting && filtered.length > 0 && (
                <span style={{ marginLeft:4, fontSize:11, background:'var(--accent)', color:'#fff', borderRadius:10, padding:'1px 6px', fontWeight:700 }}>{filtered.length}</span>
              )}
            </button>
            {seatInfo && seatInfo.max_members ? (
              <span title={`Your ${seatInfo.plan_name || ''} plan allows ${seatInfo.max_members} active employees`}
                style={{ fontSize:12, color: seatsFull ? 'var(--danger)' : 'var(--text-muted)', whiteSpace:'nowrap' }}>
                {seatInfo.active_members} of {seatInfo.max_members} seats used
              </span>
            ) : null}
            {perms.canAddUsers && (
              <span title={addBlockedReason || undefined} style={{ display:'inline-flex' }}>
                <button className="cmd-btn primary" onClick={openCreate} disabled={!!addBlockedReason}
                  aria-describedby={addBlockedReason ? 'add-user-blocked' : undefined}
                  style={{ borderRadius:8, padding:'8px 16px' }}>
                  <span className="material-icons">person_add</span>
                  {perms.isManager ? 'Add Team Member' : 'Invite Member'}
                </button>
                {addBlockedReason && <span id="add-user-blocked" className="sr-only">{addBlockedReason}</span>}
              </span>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="people-tabs" role="tablist" aria-label="People sections">
          <button type="button" role="tab" aria-selected={activeTab==='all'} className={`people-tab ${activeTab==='all'?'active':''}`} onClick={()=>{setActiveTab('all');setFilter('all');setSelectedDept('all')}}>All</button>
          <button type="button" role="tab" aria-selected={activeTab==='org'} className={`people-tab ${activeTab==='org'?'active':''}`} onClick={()=>{setActiveTab('org');setFilter('all');setSelectedDept('all')}}>Organization</button>
          {perms.isAdmin && (
            <button type="button" role="tab" aria-selected={activeTab==='permissions'} className={`people-tab ${activeTab==='permissions'?'active':''}`} onClick={()=>setActiveTab('permissions')}>
              <span className="material-icons" aria-hidden="true">tune</span>
              Permissions
            </button>
          )}
          {perms.canApproveProfileRequests && (
            <button type="button" role="tab" aria-selected={activeTab==='profile-requests'} className={`people-tab ${activeTab==='profile-requests'?'active':''}`} onClick={()=>setActiveTab('profile-requests')}>
              <span className="material-icons" aria-hidden="true">manage_accounts</span>
              Profile Requests
              {profileRequests.filter(r=>r.status==='pending').length > 0 && (
                <span className="people-tab-count is-alert">
                  {profileRequests.filter(r=>r.status==='pending').length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* ── Permissions tab panel ── */}
        {activeTab === 'permissions' && (() => {
          // ── Nav sections, each with their related action permissions ────
          const NAV_SECTIONS = [
            {
              nav: { key:'leave', label:'Leave', icon:'event_busy', color:'#8b5cf6' },
              actions: [
                { key:'approve_leave',           label:'Approve Leave',       icon:'thumb_up'              },
                { key:'reject_leave',            label:'Reject Leave',        icon:'thumb_down'            },
                { key:'view_team_leave_balance', label:'View Leave Balances', icon:'account_balance_wallet'},
                { key:'leave_policy',            label:'Manage Leave Policy', icon:'policy'                },
                { key:'holiday_calendar',        label:'Holiday Calendar',    icon:'event'                 },
              ],
            },
            {
              nav: { key:'time', label:'Time Tracking', icon:'schedule', color:'#0ea5e9' },
              actions: [
                { key:'view_team_hours', label:'Team Hours', icon:'av_timer' },
              ],
            },
            {
              nav: { key:'attendance', label:'Attendance', icon:'how_to_reg', color:'#10b981' },
              actions: [
                { key:'team_attendance', label:'Team Attendance', icon:'co_present'  },
                { key:'approve_wfh',     label:'Approve WFH',     icon:'home_work'   },
              ],
            },
            {
              nav: { key:'users', label:'People', icon:'group', color:'#f59e0b' },
              actions: [
                { key:'upload_employee_doc',      label:'Upload Employee Docs', icon:'upload_file'    },
                { key:'edit_employee_info',        label:'Edit Employee Info',   icon:'manage_accounts'},
                { key:'approve_profile_requests',  label:'Approve Profile Edits',icon:'verified_user' },
              ],
            },
            {
              nav: { key:'finance', label:'Finance', icon:'payments', color:'#ec4899' },
              actions: [
                { key:'view_team_salary', label:'View Team Salary', icon:'monetization_on'  },
                { key:'run_payroll',      label:'Run Payroll',      icon:'account_balance'  },
              ],
            },
            {
              nav: { key:'notices', label:'Notices', icon:'campaign', color:'#f97316' },
              actions: [
                { key:'add_notice', label:'Post Notice', icon:'add_alert' },
              ],
            },
            {
              nav: { key:'exit', label:'Exit / FnF', icon:'exit_to_app', color:'#dc2626' },
              actions: [
                { key:'approve_exit', label:'Approve Resignation', icon:'assignment_turned_in'  },
                { key:'manage_fnf',   label:'Manage FnF',          icon:'account_balance_wallet'},
              ],
            },
            {
              nav: { key:'devices', label:'Devices', icon:'devices', color:'#5b58e8' },
              actions: [
                { key:'manage_devices', label:'Manage Devices', icon:'devices_other' },
              ],
            },
            {
              nav: { key:'contractors', label:'Contractors', icon:'engineering', color:'#0891b2' },
              actions: [
                { key:'manage_contractors', label:'Manage Contractors & Billing', icon:'handshake' },
              ],
            },
            {
              nav: { key:'directory',    label:'Directory', icon:'contacts',         color:'#5b58e8' },
              actions: [],
            },
            {
              nav: { key:'subscription', label:'Billing',   icon:'workspace_premium', color:'#5b58e8' },
              actions: [],
            },
            {
              nav: { key:'geofence',     label:'Location',  icon:'location_on',       color:'#5b58e8' },
              actions: [],
            },
            {
              nav: { key:'pm', label:'Project Management', icon:'folder_special', color:'#3431CC' },
              actions: [
                { key:'pm_create_project',  label:'Create Projects',      icon:'create_new_folder' },
                { key:'pm_manage_tasks',    label:'Manage Tasks',         icon:'task_alt'          },
                { key:'pm_manage_tickets',  label:'Manage Tickets',       icon:'confirmation_number'},
                { key:'pm_manage_assets',   label:'Manage Assets',        icon:'inventory_2'       },
                { key:'pm_assign_roles',    label:'Assign PM Roles',      icon:'manage_accounts'   },
              ],
            },
            // General — no nav parent
            {
              nav: null,
              label: 'General', icon: 'settings', color: '#64748b',
              actions: [
                { key:'upload_policy_docs', label:'Upload Policy Docs', icon:'folder_open' },
              ],
            },
          ]

          // Columns = org custom roles
          const ROLE_COLS = perms.customRoles.map(r => ({
            key: r.id, label: r.name, color: r.color || '#5b58e8',
          }))

          const togglePerm = async (roleId, section, featKey, current) => {
            if (!rolePerms) return
            const newSection = { ...rolePerms[roleId]?.[section], [featKey]: !current }
            const newRole    = { ...rolePerms[roleId], [section]: newSection }
            setRolePerms(prev => ({ ...prev, [roleId]: newRole }))
            setPermsSaving(prev => ({ ...prev, [roleId]: true }))
            setPermsErr('')
            try {
              await updateOrgRolePermissions(roleId, { nav: newRole.nav, actions: newRole.actions, scope: newRole.scope })
              refreshPermissions()
            } catch(e) {
              setPermsErr(friendlyError(e, 'Save failed'))
              setRolePerms(prev => ({ ...prev, [roleId]: { ...newRole, [section]: { ...newSection, [featKey]: current } } }))
            } finally {
              setPermsSaving(prev => ({ ...prev, [roleId]: false }))
            }
          }

          const changeScope = async (roleId, teamVisibility) => {
            if (!rolePerms) return
            const prev = rolePerms[roleId]
            const newScope = { ...(prev?.scope || {}), team_visibility: teamVisibility }
            const newRole  = { ...prev, scope: newScope }
            setRolePerms(p => ({ ...p, [roleId]: newRole }))
            setPermsSaving(p => ({ ...p, [roleId]: true }))
            setPermsErr('')
            try {
              await updateOrgRolePermissions(roleId, { nav: newRole.nav, actions: newRole.actions, scope: newScope })
              refreshPermissions()
            } catch(e) {
              setPermsErr(friendlyError(e, 'Save failed'))
              setRolePerms(p => ({ ...p, [roleId]: prev }))
            } finally {
              setPermsSaving(p => ({ ...p, [roleId]: false }))
            }
          }

          const Toggle = ({ roleId, section, featKey, dim, label }) => {
            const enabled = !!rolePerms?.[roleId]?.[section]?.[featKey]
            const saving  = !!permsSaving[roleId]
            return (
              <td style={{ textAlign:'center', padding:'9px 8px', borderLeft:'1px solid var(--border)', verticalAlign:'middle' }}>
                <label className={`perm-switch${enabled ? ' is-on' : ''}${saving ? ' is-saving' : ''}${dim ? ' is-dim' : ''}`}>
                  <input type="checkbox" className="sr-only" checked={enabled} disabled={saving}
                    aria-label={label || featKey}
                    onChange={() => togglePerm(roleId, section, featKey, enabled)} />
                  <span className="perm-switch-track" aria-hidden="true"><span className="perm-switch-thumb" /></span>
                </label>
              </td>
            )
          }

          // ── Role CRUD handlers ────────────────────────────────────────────
          const openCreate = () => { setRoleForm({ name:'', color:'#5b58e8', description:'', team_visibility:'self' }); setRoleErr(''); setRoleModal({ mode:'create' }) }
          const openEdit   = (r) => {
            const tv = rolePerms?.[r.id]?.scope?.team_visibility || 'self'
            setRoleForm({ name:r.name, color:r.color||'#5b58e8', description:r.description||'', team_visibility: tv })
            setRoleErr(''); setRoleModal({ mode:'edit', role:r })
          }
          const closeModal = () => { setRoleModal(null); setRoleErr('') }

          const saveRole = async () => {
            if (!roleForm.name.trim()) { setRoleErr('Role name is required'); return }
            setRoleSaving(true); setRoleErr('')
            try {
              if (roleModal.mode === 'create') {
                await createOrgRole(roleForm)
              } else {
                await updateOrgRole(roleModal.role.id, roleForm)
              }
              await refreshPermissions()
              closeModal()
            } catch(e) { setRoleErr(friendlyError(e, 'Failed to save role')) }
            finally { setRoleSaving(false) }
          }

          const confirmDelete = async () => {
            if (!deleteConfirm) return
            setRoleSaving(true)
            try {
              await deleteOrgRole(deleteConfirm.id)
              await refreshPermissions()
              setDeleteConfirm(null)
            } catch(e) {
              // Keep the dialog open and show why (the API client also toasts)
              setRoleErr(friendlyError(e, 'Failed to delete role'))
            }
            finally { setRoleSaving(false) }
          }

          const PRESET_COLORS = ['#5b58e8','#8b5cf6','#ec4899','#ef4444','#f97316','#f59e0b','#10b981','#0ea5e9','#0891b2','#64748b','#1e293b','#166534']

          return (
            <div style={{ padding:'4px 0 32px' }}>

              {/* ── Role Cards Section ── */}
              <div style={{ marginBottom:24 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span className="material-icons" style={{ fontSize:17, color:'#5b58e8' }}>badge</span>
                    <div>
                      <div style={{ fontWeight:700, fontSize:14, color:'var(--text-primary)' }}>Custom Roles</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)' }}>Create roles for your org, then set their permissions in the matrix below.</div>
                    </div>
                  </div>
                  {perms.isAdmin && (
                    <button className="btn btn-primary btn-sm" onClick={openCreate}>
                      <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>add</span>New Role
                    </button>
                  )}
                </div>

                {ROLE_COLS.length === 0 ? (
                  <div style={{ padding:'24px', textAlign:'center', border:'1.5px dashed var(--border)', borderRadius:12, color:'var(--text-muted)', fontSize:13 }}>
                    No custom roles yet. Click <strong>New Role</strong> to create one.
                  </div>
                ) : (
                  <div style={{ display:'flex', flexWrap:'wrap', gap:10 }}>
                    {ROLE_COLS.map(role => {
                      const memberCount = users.filter(u => u.custom_role_id === role.key).length
                      return (
                        <div key={role.key} className="perm-role-card" style={{ '--role': role.color }}>
                          <div className="perm-role-badge" aria-hidden="true">{role.label.slice(0,2).toUpperCase()}</div>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{role.label}</div>
                            <div style={{ fontSize:11, color:'var(--text-muted)' }}>{memberCount} member{memberCount!==1?'s':''}</div>
                          </div>
                          {perms.isAdmin && (
                            <div style={{ display:'flex', gap:4 }}>
                              <button className="icon-btn" onClick={() => openEdit({ id:role.key, name:role.label, color:role.color })}
                                title="Edit role" aria-label={`Edit role ${role.label}`}>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>edit</span>
                              </button>
                              <button className="icon-btn danger" onClick={() => { setRoleErr(''); setDeleteConfirm({ id:role.key, name:role.label, memberCount }) }}
                                title="Delete role" aria-label={`Delete role ${role.label}`} style={{ color:'var(--danger)' }}>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* ── Create / Edit Role Modal ── */}
              {roleModal && (
                <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }}
                  onClick={e => e.target===e.currentTarget && closeModal()}>
                  <div role="dialog" aria-modal="true" aria-labelledby="role-modal-title" style={{ background:'var(--surface)', borderRadius:16, padding:28, width:380, boxShadow:'0 20px 60px rgba(0,0,0,.25)', display:'flex', flexDirection:'column', gap:16 }}>
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                      <div id="role-modal-title" style={{ fontWeight:700, fontSize:16 }}>{roleModal.mode==='create' ? 'Create Role' : 'Edit Role'}</div>
                      <button className="icon-btn" onClick={closeModal} aria-label="Close">
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:20 }}>close</span>
                      </button>
                    </div>

                    {roleErr && (
                      <div role="alert" style={{ display:'flex', gap:7, padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:14, flexShrink:0 }}>error_outline</span>{roleErr}
                      </div>
                    )}

                    {/* Name */}
                    <div>
                      <label htmlFor="role-name-input" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:6 }}>Role Name *</label>
                      <input id="role-name-input" value={roleForm.name} onChange={e=>setRoleForm(p=>({...p,name:e.target.value}))} placeholder="e.g. Operations Lead"
                        style={{ width:'100%', padding:'9px 12px', border:'1px solid var(--border)', borderRadius:9, fontSize:13, outline:'none', background:'var(--surface)', color:'var(--text-primary)', boxSizing:'border-box' }}
                        onFocus={e=>e.target.style.borderColor='#5b58e8'} onBlur={e=>e.target.style.borderColor='var(--border)'}
                        onKeyDown={e=>e.key==='Enter'&&saveRole()} autoFocus />
                    </div>

                    {/* Team Visibility */}
                    <div>
                      <div id="role-visibility-label" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:8 }}>Team Data Access</div>
                      <div role="radiogroup" aria-labelledby="role-visibility-label" style={{ display:'flex', flexDirection:'column', gap:7 }}>
                        {[
                          { value:'self',  icon:'person',        label:'Only themselves',  desc:'Can only see their own profile & data' },
                          { value:'team',  icon:'group',         label:'Direct reports',   desc:'Can see team members who report to them' },
                          { value:'dept',  icon:'corporate_fare',label:'My department',    desc:'Can see all members in the same department' },
                          { value:'all',   icon:'domain',        label:'Entire org',       desc:'Can see all org members — like HR / Admin' },
                        ].map(opt => {
                          const sel = roleForm.team_visibility === opt.value
                          return (
                            <button type="button" key={opt.value} role="radio" aria-checked={sel} onClick={() => setRoleForm(p=>({...p, team_visibility: opt.value}))}
                              style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', borderRadius:9, border:`1.5px solid ${sel ? '#5b58e8' : 'var(--border)'}`, background: sel ? 'rgba(91,88,232,.06)' : 'var(--surface-alt)', cursor:'pointer', transition:'all .12s', textAlign:'left', font:'inherit', width:'100%' }}>
                              <div style={{ width:28, height:28, borderRadius:8, background: sel ? 'rgba(91,88,232,.15)' : 'var(--border)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color: sel ? '#5b58e8' : 'var(--text-muted)' }}>{opt.icon}</span>
                              </div>
                              <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontWeight:700, fontSize:12, color: sel ? '#5b58e8' : 'var(--text-primary)' }}>{opt.label}</div>
                                <div style={{ fontSize:10, color:'var(--text-muted)' }}>{opt.desc}</div>
                              </div>
                              <div style={{ width:16, height:16, borderRadius:'50%', border:`2px solid ${sel ? '#5b58e8' : 'var(--border)'}`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                {sel && <div style={{ width:8, height:8, borderRadius:'50%', background:'#5b58e8' }} />}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Color picker */}
                    <div>
                      <div id="role-color-label" style={{ display:'block', fontSize:11, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:8 }}>Color</div>
                      <div role="group" aria-labelledby="role-color-label" style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
                        {PRESET_COLORS.map(c => (
                          <button type="button" key={c} onClick={() => setRoleForm(p=>({...p,color:c}))}
                            aria-label={`Colour ${c}`} aria-pressed={roleForm.color===c}
                            style={{ width:28, height:28, borderRadius:8, background:c, border: roleForm.color===c ? `3px solid ${c}` : '3px solid transparent', outline: roleForm.color===c ? `2px solid var(--surface)` : 'none', outlineOffset:-5, cursor:'pointer', boxShadow: roleForm.color===c ? `0 0 0 2px ${c}` : 'none', transition:'transform .1s', transform: roleForm.color===c ? 'scale(1.15)' : 'scale(1)' }} />
                        ))}
                      </div>
                      {/* Preview */}
                      <div style={{ marginTop:10, display:'flex', alignItems:'center', gap:8 }}>
                        <div style={{ width:32, height:32, borderRadius:9, background:roleForm.color+'22', border:`2px solid ${roleForm.color}55`, display:'flex', alignItems:'center', justifyContent:'center' }}>
                          <span style={{ fontSize:12, fontWeight:800, color:roleForm.color }}>{(roleForm.name||'?').slice(0,2).toUpperCase()}</span>
                        </div>
                        <span style={{ fontSize:12, fontWeight:600, color:roleForm.color }}>{roleForm.name || 'Role name'}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, paddingTop:4 }}>
                      <button className="btn btn-secondary" onClick={closeModal} style={{ justifyContent:'center' }}>Cancel</button>
                      <button className="btn btn-primary" onClick={saveRole} disabled={roleSaving} style={{ justifyContent:'center' }}>
                        {roleSaving ? <><span className="spinner" style={{ width:13,height:13,borderWidth:2,borderTopColor:'white',borderColor:'rgba(255,255,255,.3)' }}/>Saving…</> : (roleModal.mode==='create'?'Create Role':'Save Changes')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ── Delete Confirmation ── */}
              {deleteConfirm && (
                <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }}
                  onClick={e => e.target===e.currentTarget && !roleSaving && setDeleteConfirm(null)}>
                  <div role="dialog" aria-modal="true" aria-labelledby="role-delete-title" style={{ background:'var(--surface)', borderRadius:16, padding:28, width:360, boxShadow:'0 20px 60px rgba(0,0,0,.25)', display:'flex', flexDirection:'column', gap:16 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <div style={{ width:40, height:40, borderRadius:12, background:'var(--danger-bg)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:20, color:'var(--danger)' }}>delete</span>
                      </div>
                      <div>
                        <div id="role-delete-title" style={{ fontWeight:700, fontSize:15 }}>Delete Role</div>
                        <div style={{ fontSize:12, color:'var(--text-muted)' }}>This action cannot be undone.</div>
                      </div>
                    </div>
                    <div style={{ fontSize:13, color:'var(--text-secondary)', background:'var(--surface-alt)', padding:'12px 14px', borderRadius:9 }}>
                      {deleteConfirm.memberCount > 0
                        ? <><strong style={{ color:'var(--danger)' }}>Cannot delete</strong> — <strong>{deleteConfirm.memberCount}</strong> member(s) are assigned the <strong>{deleteConfirm.name}</strong> role. Reassign them first.</>
                        : <>Are you sure you want to delete the <strong>{deleteConfirm.name}</strong> role? All permission settings will be lost.</>
                      }
                    </div>
                    {roleErr && (
                      <div role="alert" style={{ display:'flex', gap:7, padding:'9px 12px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:12, color:'var(--danger)' }}>
                        <span className="material-icons" aria-hidden="true" style={{ fontSize:14, flexShrink:0 }}>error_outline</span>{roleErr}
                      </div>
                    )}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                      <button className="btn btn-secondary" onClick={()=>{ setDeleteConfirm(null); setRoleErr('') }} disabled={roleSaving} style={{ justifyContent:'center' }}>Cancel</button>
                      <button className="btn btn-danger" onClick={confirmDelete} disabled={roleSaving || deleteConfirm.memberCount > 0} style={{ justifyContent:'center' }}>
                        {roleSaving ? <><span className="spinner" style={{ width:13,height:13,borderWidth:2,borderTopColor:'white',borderColor:'rgba(255,255,255,.3)' }}/>Deleting…</> : 'Delete Role'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Header */}
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ width:36, height:36, borderRadius:10, background:'rgba(91,88,232,.1)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <span className="material-icons" style={{ fontSize:18, color:'#5b58e8' }}>tune</span>
                  </div>
                  <div>
                    <div style={{ fontWeight:700, fontSize:15, color:'var(--text-primary)' }}>Permission Matrix</div>
                    <div style={{ fontSize:12, color:'var(--text-muted)' }}>Enable a navigation section for a role, then unlock specific actions within it.</div>
                  </div>
                </div>
                {Object.values(permsSaving).some(Boolean) && (
                  <div style={{ display:'flex', alignItems:'center', gap:6, color:'#5b58e8', fontSize:12, fontWeight:600, background:'rgba(91,88,232,.07)', padding:'6px 12px', borderRadius:8 }}>
                    <div className="spinner" style={{ width:13, height:13, borderWidth:2, borderTopColor:'#5b58e8', borderColor:'rgba(91,88,232,.2)' }} />Saving…
                  </div>
                )}
              </div>

              {permsErr && (
                <div role="alert" style={{ marginBottom:14, display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:'var(--danger-bg)', border:'1px solid var(--danger)', borderRadius:8, fontSize:13, color:'var(--danger)' }}>
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:16 }}>error_outline</span>{permsErr}
                </div>
              )}

              {/* Legend */}
              <div style={{ display:'flex', alignItems:'center', gap:16, marginBottom:14, fontSize:12, color:'var(--text-muted)' }}>
                <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                  <div style={{ width:20, height:11, borderRadius:6, background:'var(--accent)', position:'relative' }}>
                    <div style={{ position:'absolute', top:1.5, right:2, width:8, height:8, borderRadius:'50%', background:'white' }}/>
                  </div>
                  <span>Enabled</span>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                  <div style={{ width:20, height:11, borderRadius:6, background:'var(--border-strong)', position:'relative' }}>
                    <div style={{ position:'absolute', top:1.5, left:2, width:8, height:8, borderRadius:'50%', background:'white' }}/>
                  </div>
                  <span>Disabled</span>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                  <div style={{ width:8, height:8, borderRadius:2, background:'#5b58e8', opacity:0.15 }}/>
                  <span>Nav row = page access &nbsp;·&nbsp; Indented rows = actions within that page</span>
                </div>
              </div>

              {!rolePerms ? (
                <div style={{ display:'flex', justifyContent:'center', padding:40 }}><div className="spinner"/></div>
              ) : ROLE_COLS.length === 0 ? (
                <div style={{ padding:'40px 24px', textAlign:'center', background:'var(--surface-alt)', borderRadius:12, border:'1px solid var(--border)' }}>
                  <span className="material-icons" style={{ fontSize:40, color:'var(--text-muted)', marginBottom:10, display:'block' }}>manage_accounts</span>
                  <div style={{ fontWeight:700, fontSize:14, marginBottom:6 }}>No custom roles configured</div>
                  <div style={{ fontSize:13, color:'var(--text-muted)' }}>Ask your super admin to create roles for this organisation.</div>
                </div>
              ) : (
                <div className="perm-matrix">
                  <table style={{ borderCollapse:'separate', borderSpacing:0, width:'100%', fontSize:13, tableLayout:'fixed' }}>
                    <colgroup>
                      <col style={{ width: Math.max(220, 560 - ROLE_COLS.length * 100) + 'px' }} />
                      {ROLE_COLS.map(r => <col key={r.key} style={{ width: Math.min(120, Math.max(80, Math.floor(740 / ROLE_COLS.length))) + 'px' }} />)}
                    </colgroup>

                    {/* Column headers */}
                    <thead>
                      <tr style={{ background:'var(--surface-alt)' }}>
                        <th style={{
                          padding:'12px 18px', textAlign:'left', fontWeight:700, fontSize:11,
                          color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em',
                          borderBottom:'1px solid var(--border-strong)',
                          position:'sticky', left:0, top:0, background:'var(--table-head-bg)', zIndex:4,
                        }}>Feature / permission</th>
                        {ROLE_COLS.map(role => (
                          <th key={role.key} scope="col" style={{
                            padding:'12px 6px', textAlign:'center',
                            borderBottom:'1px solid var(--border-strong)', borderLeft:'1px solid var(--border)',
                            position:'sticky', top:0, zIndex:3, background:'var(--table-head-bg)',
                            fontFamily:'var(--font-body)', textTransform:'none', letterSpacing:'normal',
                          }}>
                            <div style={{ display:'inline-flex', flexDirection:'column', alignItems:'center', gap:6 }}>
                              <div className="perm-role-badge perm-role-badge--sm" style={{ '--role': role.color }} aria-hidden="true">{role.label.slice(0,2).toUpperCase()}</div>
                              <span style={{ fontSize:12.5, fontWeight:700, color:'var(--text-primary)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:110 }}>{role.label}</span>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {/* ── Team Data Access row ── */}
                      <tr style={{ background:'rgba(91,88,232,.04)' }}>
                        <td style={{ padding:'11px 18px', position:'sticky', left:0, zIndex:1, background:'rgba(91,88,232,.04)', borderBottom:'2px solid rgba(91,88,232,.15)' }}>
                          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                            <div style={{ width:3, height:28, borderRadius:2, background:'#5b58e8', flexShrink:0 }}/>
                            <div style={{ width:28, height:28, borderRadius:8, background:'rgba(91,88,232,.12)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                              <span className="material-icons" style={{ fontSize:15, color:'#5b58e8' }}>visibility</span>
                            </div>
                            <div>
                              <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)' }}>Team Data Access</div>
                              <div style={{ fontSize:10, color:'var(--text-muted)' }}>Which members this role can see</div>
                            </div>
                          </div>
                        </td>
                        {ROLE_COLS.map(role => {
                          const tv     = rolePerms?.[role.key]?.scope?.team_visibility || 'self'
                          const saving = !!permsSaving[role.key]
                          const OPTS   = { self:'Self only', team:'Direct reports', dept:'My department', all:'Org-wide' }
                          return (
                            <td key={role.key} style={{ textAlign:'center', borderLeft:'1px solid var(--border)', borderBottom:'2px solid rgba(91,88,232,.15)', padding:'8px 6px', verticalAlign:'middle' }}>
                              <select value={tv} disabled={saving} aria-label={`Team data access for ${role.label}`} onChange={e => changeScope(role.key, e.target.value)}
                                className={`perm-scope perm-scope--${tv}`}
                                style={{ cursor: saving?'not-allowed':'pointer', opacity: saving?0.5:1 }}>
                                {Object.entries(OPTS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                              </select>
                            </td>
                          )
                        })}
                      </tr>

                      {NAV_SECTIONS.map((section, si) => {
                        const navKey   = section.nav?.key
                        const navColor = section.nav?.color || section.color || '#5b58e8'
                        const navIcon  = section.nav?.icon  || section.icon
                        const navLabel = section.nav?.label || section.label

                        return (
                          <React.Fragment key={navKey || 'general'}>

                            {/* ── Nav parent row ── */}
                            <tr className="perm-section-row">
                              <td style={{
                                padding:'10px 18px', borderBottom:'1px solid var(--border)',
                                position:'sticky', left:0, zIndex:1,
                                background:'var(--surface-alt)',
                              }}>
                                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                  {/* Colored accent bar */}
                                  <div style={{ width:3, height:28, borderRadius:2, background:navColor, flexShrink:0 }}/>
                                  <div style={{ width:28, height:28, borderRadius:8, background:navColor+'1a', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                    <span className="material-icons" style={{ fontSize:15, color:navColor }}>{navIcon}</span>
                                  </div>
                                  <div>
                                    <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', lineHeight:1.2 }}>{navLabel}</div>
                                    {section.nav && <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:1 }}>Page access</div>}
                                  </div>
                                </div>
                              </td>
                              {section.nav
                                ? ROLE_COLS.map(role => <Toggle key={role.key} roleId={role.key} section="nav" featKey={navKey} label={`${navLabel} page access for ${role.label}`} />)
                                : ROLE_COLS.map(role => <td key={role.key} style={{ borderLeft:'1px solid var(--border)' }} />)
                              }
                            </tr>

                            {/* ── Action child rows ── */}
                            {section.actions.map((act) => {
                              return (
                                <tr key={act.key} style={{ background:'var(--surface)' }}>
                                  <td style={{
                                    padding:'7px 18px 7px 52px', borderBottom:'1px solid var(--border)',
                                    position:'sticky', left:0, zIndex:1, background:'var(--surface)',
                                  }}>
                                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                      {/* Tree connector */}
                                      <div style={{ display:'flex', alignItems:'center', flexShrink:0 }}>
                                        <div style={{ width:14, height:14, borderLeft:`1.5px solid ${navColor}55`, borderBottom:`1.5px solid ${navColor}55`, borderRadius:'0 0 0 4px', marginRight:6 }}/>
                                      </div>
                                      <span className="material-icons" style={{ fontSize:13, color:'var(--text-muted)' }}>{act.icon}</span>
                                      <span style={{ fontSize:12, color:'var(--text-secondary)', fontWeight:500 }}>{act.label}</span>
                                    </div>
                                  </td>
                                  {ROLE_COLS.map(role => {
                                    const navEnabled = section.nav ? !!rolePerms?.[role.key]?.nav?.[navKey] : true
                                    return <Toggle key={role.key} roleId={role.key} section="actions" featKey={act.key} dim={!navEnabled} label={`${act.label} for ${role.label}`} />
                                  })}
                                </tr>
                              )
                            })}

                          </React.Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ marginTop:12, display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:'var(--surface-alt)', borderRadius:8, border:'1px solid var(--border)', fontSize:12, color:'var(--text-muted)' }}>
                <span className="material-icons" style={{ fontSize:15 }}>info</span>
                Changes save automatically and apply the next time a member signs in.
              </div>
            </div>
          )
        })()}

        {/* ── Profile Requests tab panel ── */}
        {activeTab === 'profile-requests' && (
          <div style={{ padding:'0 0 24px' }}>
            {reqsLoading ? (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'center', padding:60, color:'var(--text-muted)', gap:10 }}>
                <div className="spinner" style={{ width:20, height:20 }}/> Loading requests…
              </div>
            ) : reqsErr ? (
              <div role="alert" style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:60, gap:12, color:'var(--text-muted)' }}>
                <span className="material-icons" aria-hidden="true" style={{ fontSize:48, color:'var(--danger)', opacity:0.7 }}>error_outline</span>
                <div style={{ fontWeight:600, fontSize:14, color:'var(--text-primary)' }}>Couldn't load profile requests</div>
                <div style={{ fontSize:12 }}>{reqsErr}</div>
                <button className="btn btn-secondary btn-sm" onClick={loadProfileRequests}>Retry</button>
              </div>
            ) : profileRequests.length === 0 ? (
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:60, gap:12, color:'var(--text-muted)' }}>
                <span className="material-icons" style={{ fontSize:48, opacity:0.3 }}>manage_accounts</span>
                <div style={{ fontWeight:600, fontSize:14 }}>No profile change requests</div>
                <div style={{ fontSize:12 }}>When team members request profile updates, they'll appear here.</div>
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                {profileRequests.map(req => {
                  const isPending  = req.status === 'pending'
                  const isApproved = req.status === 'approved'
                  const statusColor = isPending ? '#f59e0b' : isApproved ? '#10b981' : '#ef4444'
                  const statusBg    = isPending ? 'rgba(245,158,11,0.08)' : isApproved ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)'
                  const statusBorder = isPending ? 'rgba(245,158,11,0.25)' : isApproved ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'
                  return (
                    <div key={req.id} style={{ border:`1px solid ${statusBorder}`, borderRadius:14, background:statusBg, padding:'16px 20px', display:'flex', gap:16, alignItems:'flex-start' }}>
                      {/* Avatar */}
                      <div style={{ width:42, height:42, borderRadius:'50%', background:'#3431cc', color:'white', fontSize:14, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                        {(req.user_name||'?').split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase()}
                      </div>
                      {/* Info */}
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:4 }}>
                          <span style={{ fontWeight:700, fontSize:14 }}>{req.user_name}</span>
                          <span style={{ fontSize:11, color:'var(--text-muted)' }}>{req.user_email}</span>
                          {req.user_employee_id && <span style={{ fontSize:11, background:'var(--surface-alt)', border:'1px solid var(--border)', borderRadius:6, padding:'1px 7px' }}>{req.user_employee_id}</span>}
                          <span style={{ marginLeft:'auto', fontSize:11, fontWeight:700, color:statusColor, background:`rgba(0,0,0,0.04)`, borderRadius:20, padding:'2px 10px', border:`1px solid ${statusBorder}` }}>
                            {isPending ? 'Pending' : isApproved ? 'Approved' : 'Rejected'}
                          </span>
                        </div>
                        {/* Requested changes */}
                        <div style={{ display:'flex', gap:'6px 18px', flexWrap:'wrap', fontSize:12, color:'var(--text-secondary)', marginBottom:6 }}>
                          {Object.entries(req.requested_data || {}).map(([k, v]) => (
                            <span key={k}>
                              <strong style={{ color:'var(--text-primary)' }}>
                                {{name:'Name', phone:'Phone', address:'Address', birthdate:'Birthdate'}[k]||k}:
                              </strong> {v||'—'}
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize:11, color:'var(--text-muted)', display:'flex', gap:12, flexWrap:'wrap' }}>
                          <span>Requested: {req.requested_at ? new Date(req.requested_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '—'}</span>
                          {req.reviewed_by_name && <span>Reviewed by: {req.reviewed_by_name}</span>}
                          {req.rejection_reason && <span style={{ color:'#ef4444' }}>Reason: {req.rejection_reason}</span>}
                        </div>
                      </div>
                      {/* Actions */}
                      {isPending && (
                        <div style={{ display:'flex', gap:8, flexShrink:0 }}>
                          <button
                            onClick={() => handleApproveRequest(req.id)}
                            disabled={reviewingId !== null}
                            className="btn btn-success btn-sm"
                          >
                            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>check_circle</span>
                            {reviewingId === req.id ? 'Approving…' : 'Approve'}
                          </button>
                          <button
                            onClick={() => setRejectModal({ id: req.id, reason: '' })}
                            disabled={reviewingId !== null}
                            className="btn btn-secondary btn-sm"
                            style={{ color:'var(--danger)' }}
                          >
                            <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>cancel</span>
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Controls */}
        <div className="people-controls-bar" style={{ display: (activeTab === 'permissions' || activeTab === 'profile-requests' || activeTab === 'org') ? 'none' : undefined }}>
          <div className="people-search-box">
            <span className="material-icons">search</span>
            <input type="text" placeholder="Search by name" aria-label="Search members by name or email" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} />
          </div>
          <div className="people-select-container">
            <select className="people-select" aria-label="Filter by department" value={selectedDept} onChange={e=>setSelectedDept(e.target.value)}>
              <option value="all">Department</option>
              {uniqueDepts.filter(d=>d!=='all').map(d=><option key={d} value={d}>{d}</option>)}
            </select>
            <select className="people-select" aria-label="Filter by role" value={selectedRole} onChange={e=>setSelectedRole(e.target.value)}>
              <option value="all">Role</option>
              {uniqueRoles.filter(r=>r!=='all').map(r=><option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="view-toggles">
            <button className={`view-toggle-btn ${viewMode==='grid'?'active':''}`} onClick={e=>{e.stopPropagation();setViewMode('grid')}} title="Grid" aria-label="Grid view" aria-pressed={viewMode==='grid'}><span className="material-icons" aria-hidden="true">grid_view</span></button>
            <button className={`view-toggle-btn ${viewMode==='list'?'active':''}`} onClick={e=>{e.stopPropagation();setViewMode('list')}} title="List" aria-label="List view" aria-pressed={viewMode==='list'}><span className="material-icons" aria-hidden="true">view_list</span></button>
          </div>
        </div>

        {/* ── Organization Chart ── */}
        {activeTab === 'org' && (() => {
          const ROLE_C = { admin:'#10b981', ceo:'#8b5cf6', manager:'#f59e0b', hr:'#ec4899', member:'#5b58e8' }

          const ViewToggle = () => (
            <div style={{ display:'flex', gap:3, background:'var(--surface-alt)', border:'1px solid var(--border)', borderRadius:9, padding:3 }}>
              {[['dept','corporate_fare','Departments'],['tree','account_tree','Hierarchy']].map(([v,icon,label]) => (
                <button key={v} onClick={()=>setOrgView(v)} style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 13px', borderRadius:7, border:'none', cursor:'pointer', fontSize:12, fontWeight:600, transition:'all .15s', background: orgView===v ? '#5b58e8' : 'transparent', color: orgView===v ? 'white' : 'var(--text-muted)' }}>
                  <span className="material-icons" style={{ fontSize:14 }}>{icon}</span>{label}
                </button>
              ))}
            </div>
          )

          if (loading) return <div className="loading-spinner"><div className="spinner"/><span>Loading…</span></div>
          if (error)   return <div className="empty-state"><span className="material-icons" style={{ color:'var(--danger)' }}>error</span><p>{error}</p></div>

          /* ── Department cards view ── */
          if (orgView === 'dept') {
            const deptMap = {}
            users.forEach(u => { const d = u.department || 'General'; if (!deptMap[d]) deptMap[d] = []; deptMap[d].push(u) })
            const depts = Object.entries(deptMap).sort((a,b) => b[1].length - a[1].length)

            return (
              <div style={{ padding:'0 0 32px' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:18 }}>
                  <div style={{ fontSize:13, color:'var(--text-muted)' }}>
                    <strong style={{ color:'var(--text-primary)' }}>{users.length}</strong> people across <strong style={{ color:'var(--text-primary)' }}>{depts.length}</strong> departments
                  </div>
                  <ViewToggle />
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(270px, 1fr))', gap:14 }}>
                  {depts.map(([dept, members]) => {
                    const isAssigning = deptBulkAssign?.dept === dept
                    return (
                    <div key={dept} style={{ border:'1px solid var(--border)', borderRadius:14, background:'var(--surface)', overflow:'hidden' }}>
                      <div style={{ padding:'11px 13px 10px', borderBottom:'1px solid var(--border)', background:'var(--surface-alt)', display:'flex', alignItems:'center', gap:10 }}>
                        <div style={{ width:32, height:32, borderRadius:9, background:'rgba(91,88,232,.12)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                          <span className="material-icons" style={{ fontSize:16, color:'#5b58e8' }}>corporate_fare</span>
                        </div>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{dept}</div>
                          <div style={{ fontSize:11, color:'var(--text-muted)' }}>{members.length} {members.length===1?'person':'people'}</div>
                        </div>
                        {perms.isAdmin && (
                          <button onClick={() => setDeptBulkAssign(isAssigning ? null : { dept, roleId:'', saving:false, err:'' })}
                            style={{ display:'flex', alignItems:'center', gap:4, padding:'4px 9px', borderRadius:7, border:`1px solid ${isAssigning?'#5b58e8':'var(--border)'}`, background: isAssigning?'rgba(91,88,232,.08)':'var(--surface)', color: isAssigning?'#5b58e8':'var(--text-muted)', fontSize:11, fontWeight:600, cursor:'pointer', flexShrink:0, whiteSpace:'nowrap' }}>
                            <span className="material-icons" style={{ fontSize:13 }}>assignment_ind</span>
                            {isAssigning ? 'Cancel' : 'Assign role'}
                          </button>
                        )}
                      </div>

                      {/* ── Bulk-assign panel ── */}
                      {isAssigning && (
                        <div style={{ padding:'10px 13px', borderBottom:'1px solid var(--border)', background:'rgba(91,88,232,.04)', display:'flex', flexDirection:'column', gap:8 }}>
                          <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                            Assign a custom role to all <strong>{members.length}</strong> members in <strong>{dept}</strong>
                          </div>
                          <div style={{ display:'flex', gap:7, alignItems:'center' }}>
                            <select aria-label={`Role to assign to ${dept}`} value={deptBulkAssign.roleId} onChange={e => setDeptBulkAssign(p=>({...p, roleId:e.target.value}))}
                              style={{ flex:1, padding:'6px 9px', borderRadius:7, border:'1px solid var(--border)', background:'var(--surface)', fontSize:12, color:'var(--text-primary)', cursor:'pointer' }}>
                              <option value="">— Clear custom role (reset to base) —</option>
                              {perms.customRoles.map(r => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                            </select>
                            <button className="btn btn-primary btn-sm" onClick={handleBulkAssign} disabled={deptBulkAssign.saving}
                              style={{ whiteSpace:'nowrap' }}>
                              {deptBulkAssign.saving
                                ? <><span className="spinner" style={{ width:11,height:11,borderWidth:2,borderTopColor:'white',borderColor:'rgba(255,255,255,.3)' }}/>Saving…</>
                                : 'Apply to all'}
                            </button>
                          </div>
                          {deptBulkAssign.err && <div role="alert" style={{ fontSize:11, color:'var(--danger)' }}>{deptBulkAssign.err}</div>}
                        </div>
                      )}
                      <div style={{ padding:'10px 12px', display:'flex', flexDirection:'column', gap:7 }}>
                        {members.map(m => {
                          const isMe = m.id === user?.id
                          const color = ROLE_C[m.role] || '#5b58e8'
                          return (
                            <div key={m.id} role="button" tabIndex={0} aria-label={`View ${m.name}`} style={{ display:'flex', alignItems:'center', gap:9, padding:'7px 10px', borderRadius:9, background: isMe ? 'rgba(91,88,232,.05)' : 'transparent', border: isMe ? '1px solid rgba(91,88,232,.15)' : '1px solid transparent', cursor:'pointer', transition:'background .12s' }}
                              onClick={() => { setSelectedUser(m); setActiveTab('all') }}
                              onKeyDown={onActivateKey(() => { setSelectedUser(m); setActiveTab('all') })}>
                              <div style={{ width:33, height:33, borderRadius:'50%', background:color, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:700, color:'white', flexShrink:0, overflow:'hidden', padding:0 }}>
                                <AvatarFill url={m.profile_picture_url} name={m.name} />
                              </div>
                              <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontWeight:700, fontSize:12, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', display:'flex', alignItems:'center', gap:4 }}>
                                  {m.name}
                                  {isMe && <span style={{ fontSize:8, background:'var(--accent-light)', color:'var(--accent)', padding:'1px 5px', borderRadius:8, fontWeight:700 }}>YOU</span>}
                                </div>
                                {m.designation && <div style={{ fontSize:10, color:'#5b58e8', fontWeight:600, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.designation}</div>}
                                <div style={{ fontSize:10, color:'var(--text-muted)', textTransform:'capitalize' }}>{m.custom_role_name || m.role}</div>
                              </div>
                              {m.reporting_to_name && (
                                <div style={{ fontSize:9, color:'var(--text-muted)', textAlign:'right', flexShrink:0, lineHeight:1.4 }}>
                                  <span className="material-icons" aria-hidden="true" style={{ fontSize:11 }}>arrow_upward</span>
                                  <span className="sr-only">Reports to </span>
                                  <div style={{ color:'var(--text-secondary)', fontWeight:600, maxWidth:60, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.reporting_to_name.split(' ')[0]}</div>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )})}
                </div>
              </div>
            )
          }

          /* ── Hierarchy tree view ── */
          if (orgView === 'tree') {
            const byId = {}
            users.forEach(u => { byId[u.id] = { ...u, reports: [] } })
            users.forEach(u => { if (u.reporting_to && byId[u.reporting_to]) byId[u.reporting_to].reports.push(byId[u.id]) })
            const roots = Object.values(byId).filter(u => !u.reporting_to || !byId[u.reporting_to])

            const renderNode = (node, depth) => (
              <div key={node.id}>
                <div role="button" tabIndex={0} aria-label={`View ${node.name}`} style={{ display:'flex', alignItems:'center', gap:9, padding:'9px 12px', borderRadius:10, background: node.id===user?.id ? 'rgba(91,88,232,.07)' : 'var(--surface-alt)', border: `1px solid ${node.id===user?.id ? 'rgba(91,88,232,.25)' : 'var(--border)'}`, cursor:'pointer', marginBottom:6 }}
                  onClick={() => { setSelectedUser(node); setActiveTab('all') }}
                  onKeyDown={onActivateKey(() => { setSelectedUser(node); setActiveTab('all') })}>
                  <div style={{ width:34, height:34, borderRadius:'50%', background:ROLE_C[node.role]||'#5b58e8', display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, fontWeight:700, color:'white', flexShrink:0, overflow:'hidden', padding:0 }}>
                    <AvatarFill url={node.profile_picture_url} name={node.name} />
                  </div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', display:'flex', alignItems:'center', gap:5 }}>
                      {node.name}
                      {node.id===user?.id && <span style={{ fontSize:9, background:'var(--accent-light)', color:'var(--accent)', padding:'1px 5px', borderRadius:8, fontWeight:700 }}>YOU</span>}
                    </div>
                    {node.designation && <div style={{ fontSize:11, color:'#5b58e8', fontWeight:600 }}>{node.designation}</div>}
                    <div style={{ fontSize:10, color:'var(--text-muted)' }}>{node.custom_role_name||node.role}{node.department && ` · ${node.department}`}</div>
                  </div>
                  {node.reports.length > 0 && (
                    <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:10, background:'rgba(91,88,232,.1)', color:'#5b58e8', whiteSpace:'nowrap', flexShrink:0 }}>
                      {node.reports.length} report{node.reports.length!==1?'s':''}
                    </span>
                  )}
                </div>
                {node.reports.length > 0 && (
                  <div style={{ paddingLeft:18, marginLeft:17, borderLeft:'2px solid rgba(91,88,232,.15)', marginBottom:8, display:'flex', flexDirection:'column', gap:4 }}>
                    {node.reports.map(r => renderNode(r, depth+1))}
                  </div>
                )}
              </div>
            )

            return (
              <div style={{ padding:'0 0 32px' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:18 }}>
                  <div style={{ fontSize:13, color:'var(--text-muted)' }}>
                    Reporting hierarchy · <strong style={{ color:'var(--text-primary)' }}>{users.length}</strong> people
                  </div>
                  <ViewToggle />
                </div>
                <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                  {roots.map(r => renderNode(r, 0))}
                </div>
                {roots.length === 0 && (
                  <div style={{ textAlign:'center', padding:40, color:'var(--text-muted)' }}>
                    <span className="material-icons" style={{ fontSize:40, opacity:.3, display:'block', marginBottom:10 }}>account_tree</span>
                    No reporting relationships set. Edit employees to assign their manager.
                  </div>
                )}
              </div>
            )
          }

          return null
        })()}

        {/* Content */}
        {(activeTab === 'permissions' || activeTab === 'profile-requests' || activeTab === 'org') ? null : loading ? (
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
                <th>Member</th><th>Role</th><th>Department</th><th>Status</th><th>Joined</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map(u => {
                  const isMe = u.id===user?.id
                  const canEdit = perms.canEditAnyUser||(perms.isManager&&u.reporting_to===user?.id)||isMe
                  return (
                    <tr key={u.id} style={{ background:isMe?'var(--surface-alt)':undefined, cursor:'pointer' }} className={activeSelectedUser?.id===u.id?'active-row':''} onClick={()=>setSelectedUser(u)}>
                      <td>
                        <div className="member-cell">
                          <div className="member-avatar" style={{ background:hashColor(u.name),width:30,height:30,fontSize:11,overflow:'hidden',padding:0 }}>
                            <AvatarFill url={u.profile_picture_url} name={u.name} />
                          </div>
                          <div>
                            <div className="member-name">{u.name}{isMe&&<span style={{ marginLeft:6,fontSize:8,background:'var(--accent-light)',color:'var(--accent)',padding:'1px 6px',borderRadius:10,fontWeight:700 }}>YOU</span>}{u.worker_type&&u.worker_type!=='employee'&&<WorkerChip u={u} />}</div>
                            {u.designation && <div style={{ fontSize:11, color:'#5b58e8', fontWeight:600, marginTop:1 }}>{u.designation}</div>}
                            <div className="member-email">{u.email || (u.worker_type==='contract' ? 'No app sign-in' : '')}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className={`tag role-${u.role}`}>{getRoleLabel(u)}</span></td>
                      <td style={{ color:'var(--text-secondary)',fontSize:12 }}>{u.department||'—'}</td>
                      <td><span className={`tag ${u.status==='active'?'tag-success':u.status==='pending'?'tag-warning':'tag-neutral'}`}>{u.status}</span></td>
                      <td style={{ color:'var(--text-muted)',fontSize:12 }}>{u.join_date?new Date(u.join_date).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—'}</td>
                      <td onClick={e=>e.stopPropagation()}>
                        <div className="action-btns">
                          {canEdit&&<button className="icon-btn" title="Edit" aria-label={`Edit ${u.name}`} onClick={()=>openEdit(u)}><span className="material-icons" aria-hidden="true">edit</span></button>}
                          {(perms.isAdmin||perms.isHR||perms.isManager)&&<button className="icon-btn" title="Documents" aria-label={`Documents for ${u.name}`} onClick={()=>openDocuments(u)} style={{ color:'var(--accent)' }}><span className="material-icons" aria-hidden="true">folder_open</span></button>}
                          {perms.canDeleteUser&&!isMe&&<button className="icon-btn danger" title="Delete" aria-label={`Delete ${u.name}`} disabled={deletingUserId===u.id} onClick={()=>handleDelete(u)}><span className="material-icons" aria-hidden="true">delete</span></button>}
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
              const isCardSelected = activeSelectedUser?.id===u.id
              return (
                <div key={u.id} className={`people-3d-card ${isCardSelected?'selected':''}`} onClick={()=>setSelectedUser(u)} style={{ animationDelay:`${idx*0.04}s` }}>
                  <button className="card-dots-btn" onClick={e=>toggleMenu(e,u.id)} aria-label={`Actions for ${u.name}`} aria-haspopup="true" aria-expanded={menuOpenId===u.id}><span className="material-icons" aria-hidden="true">more_vert</span></button>
                  {menuOpenId===u.id && <DotsMenu u={u} />}

                  <div className={`people-avatar-container ${getStatusColorClass(u.status)}`}>
                    <div className="people-avatar-ring" /><div className="people-avatar-indicator" />
                    <div className="people-3d-card-avatar" style={{ background:hashColor(u.name), overflow:'hidden', padding:0 }}>
                      <AvatarFill url={u.profile_picture_url} name={u.name} />
                    </div>
                  </div>
                  <div className="people-card-name">{u.name}{isMe&&<span style={{ marginLeft:6,fontSize:8,background:'var(--accent-light)',color:'var(--accent)',padding:'1px 5px',borderRadius:10,fontWeight:700 }}>YOU</span>}{u.worker_type&&u.worker_type!=='employee'&&<WorkerChip u={u} />}</div>
                  <div className="people-card-email">{u.email || (u.worker_type==='contract' ? 'No app sign-in' : '')}</div>
                  <div className="people-card-role-label">{getRoleDisplay(u)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Right sidebar ── */}
      {(activeTab === 'permissions' || activeTab === 'profile-requests') ? null : <div className="details-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* ── Name + role ── */}
        <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
          <span className="sidebar-section-title">Selected Member</span>
          <h2 className="sidebar-main-title" style={{ marginBottom:0 }}>{activeSelectedUser?.name||'—'}</h2>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
            {activeSelectedUser?.role && (
              <span className={`tag role-${activeSelectedUser.role}`} style={{ fontSize:10 }}>
                {getRoleLabel(activeSelectedUser)}
              </span>
            )}
            {activeSelectedUser?.status && (
              <span className={`tag ${activeSelectedUser.status==='active'?'tag-success':activeSelectedUser.status==='pending'?'tag-warning':'tag-neutral'}`} style={{ fontSize:10 }}>
                {activeSelectedUser.status}
              </span>
            )}
          </div>
        </div>

        {/* ── Member spotlight ── */}
        {(() => {
          const m = activeSelectedUser
          const pos = filtered.findIndex(u => u.id === m?.id)
          return (
            <div className="member-spotlight">
              <div className="member-spotlight-avatar" style={{ background: hashColor(m?.name) }}>
                <AvatarFill url={m?.profile_picture_url} name={m?.name} />
              </div>
              {m?.designation && <p className="member-spotlight-title">{m.designation}</p>}
              <div className="member-spotlight-actions">
                {m?.email && (
                  <a className="btn btn-secondary btn-sm" href={`mailto:${m.email}`}>
                    <span className="material-icons" aria-hidden="true">mail</span>Email
                  </a>
                )}
                {m?.phone && (
                  <a className="btn btn-secondary btn-sm" href={`tel:${m.phone}`}>
                    <span className="material-icons" aria-hidden="true">call</span>Call
                  </a>
                )}
              </div>
              {filtered.length > 1 && (
                <div className="member-spotlight-nav">
                  <button type="button" className="icon-btn" onClick={handlePrevUser} aria-label="Previous member">
                    <span className="material-icons" aria-hidden="true">chevron_left</span>
                  </button>
                  <span aria-live="polite">{pos >= 0 ? pos + 1 : 1} of {filtered.length}</span>
                  <button type="button" className="icon-btn" onClick={handleNextUser} aria-label="Next member">
                    <span className="material-icons" aria-hidden="true">chevron_right</span>
                  </button>
                </div>
              )}
            </div>
          )
        })()}

        {/* ── Employee Info ── */}
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <span className="sidebar-section-title">Employee Info</span>

          {/* Employee ID */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'var(--accent-light)', color:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" aria-hidden="true" style={{ fontSize:15 }}>badge</span>
            </div>
            <div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Employee ID</div>
              <div style={{ fontSize:13, fontWeight:700, fontFamily:'monospace', color:'var(--text-primary)', letterSpacing:'0.04em' }}>
                {activeSelectedUser?.employee_id||'—'}
              </div>
            </div>
          </div>

          {/* Joining Date + Tenure */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'var(--success-bg)', color:'var(--success)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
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

          {/* Designation */}
          {activeSelectedUser?.designation && (
            <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt)', borderRadius:8, border:'1px solid var(--border)' }}>
              <div style={{ width:30, height:30, borderRadius:8, background:'rgba(124,58,237,.12)', color:'#7c3aed', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                <span className="material-icons" style={{ fontSize:15 }}>work</span>
              </div>
              <div>
                <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Designation</div>
                <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{activeSelectedUser.designation}</div>
              </div>
            </div>
          )}

          {/* Department */}
          <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', background:'var(--surface-alt)', borderRadius:8, border:'1px solid var(--border)' }}>
            <div style={{ width:30, height:30, borderRadius:8, background:'var(--danger-bg)', color:'var(--danger)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <span className="material-icons" style={{ fontSize:15 }}>domain</span>
            </div>
            <div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>Department</div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{activeSelectedUser?.department||'—'}</div>
            </div>
          </div>
        </div>

        {/* ── Reporting Structure ── */}
        {activeSelectedUser && (() => {
          const RC = { admin:'#10b981', ceo:'#8b5cf6', manager:'#f59e0b', hr:'#ec4899', member:'#5b58e8' }
          const avi = (u, sz=28) => (
            <div style={{ width:sz, height:sz, borderRadius:'50%', background:RC[u.role]||hashColor(u.name), display:'flex', alignItems:'center', justifyContent:'center', fontSize:sz*0.38, fontWeight:700, color:'white', flexShrink:0, overflow:'hidden', padding:0 }}>
              <AvatarFill url={u.profile_picture_url} name={u.name} />
            </div>
          )
          const manager  = activeSelectedUser.reporting_to ? users.find(u => u.id === activeSelectedUser.reporting_to) : null
          const myTeam   = users.filter(u => u.reporting_to === activeSelectedUser.id)
          const peers    = activeSelectedUser.reporting_to
            ? users.filter(u => u.reporting_to === activeSelectedUser.reporting_to && u.id !== activeSelectedUser.id)
            : []

          if (!manager && myTeam.length === 0 && peers.length === 0) return null

          const SLabel = ({ children, count }) => (
            <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:6, display:'flex', alignItems:'center', gap:5 }}>
              {children}
              {count != null && <span style={{ background:'rgba(91,88,232,.1)', color:'#5b58e8', padding:'1px 6px', borderRadius:10 }}>{count}</span>}
            </div>
          )

          const MiniCard = ({ u, badge, accent }) => (
            <div role="button" tabIndex={0} aria-label={`View ${u.name}`} onClick={() => setSelectedUser(u)} onKeyDown={onActivateKey(() => setSelectedUser(u))} style={{ display:'flex', alignItems:'center', gap:8, padding:'7px 10px', borderRadius:9, background: accent ? 'rgba(91,88,232,.05)' : 'var(--surface-alt)', border: `1px solid ${accent ? 'rgba(91,88,232,.18)' : 'var(--border)'}`, cursor:'pointer', transition:'background .12s' }}>
              {avi(u, 28)}
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:700, fontSize:12, color:'var(--text-primary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.name}</div>
                <div style={{ fontSize:10, color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.designation || (u.custom_role_name || u.role)}{u.department ? ` · ${u.department}` : ''}</div>
              </div>
              {badge && <span style={{ fontSize:9, fontWeight:700, padding:'2px 7px', borderRadius:8, background:'rgba(245,158,11,.12)', color:'#b45309', whiteSpace:'nowrap', flexShrink:0 }}>{badge}</span>}
            </div>
          )

          return (
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <span className="sidebar-section-title">Reporting Structure</span>

              {manager && (
                <div>
                  <SLabel>Reports To</SLabel>
                  <MiniCard u={manager} badge="Manager" />
                </div>
              )}

              {peers.length > 0 && (
                <div>
                  <SLabel count={peers.length}>Peers</SLabel>
                  <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                    {peers.map(p => <MiniCard key={p.id} u={p} />)}
                  </div>
                </div>
              )}

              {myTeam.length > 0 && (
                <div>
                  <SLabel count={myTeam.length}>Direct Reports</SLabel>
                  <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                    {myTeam.map(m => <MiniCard key={m.id} u={m} accent />)}
                  </div>
                </div>
              )}
            </div>
          )
        })()}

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
      </div>}

      {/* ── Add/Edit Member Wizard ── */}
      {showModal && (() => {
        const step1Done = !!(form.name && form.email && form.role && form.department && form.designation && form.experience_years)
        const step2Done = !!(form.bank_name && LAST4_RE.test(form.bank_account_masked) && form.ifsc_code)
        const STEPS = [
          { n:1, label:'Personal Info', icon:'person',           done: step1Done },
          { n:2, label:'Details',       icon:'shield',           done: step2Done },
          { n:3, label:'Documents',     icon:'folder',           done: false },
        ]
        const clearFE = (key) => fieldErrors[key] && setFieldErrors(p => { const n={...p}; delete n[key]; return n })
        const errStyle = (key) => fieldErrors[key] ? { borderColor:'#ef4444', boxShadow:'0 0 0 3px rgba(239,68,68,.12)' } : {}
        const F = (label, key, opts={}) => (
          <div className="form-group">
            <label className="form-label" htmlFor={`wiz-${key}`}>{label}{opts.req && <span aria-hidden="true" style={{ color:'#ef4444', marginLeft:2 }}>*</span>}</label>
            {opts.type === 'select' ? (
              <select id={`wiz-${key}`} className="form-select" value={form[key]}
                onChange={e=>{ setForm({...form,[key]:e.target.value}); clearFE(key) }}
                style={errStyle(key)}>{opts.children}</select>
            ) : opts.type === 'textarea' ? (
              <textarea id={`wiz-${key}`} className="form-input" style={{ minHeight:64, resize:'vertical', fontSize:13, ...errStyle(key) }}
                value={form[key]} onChange={e=>{ setForm({...form,[key]:e.target.value}); clearFE(key) }}
                placeholder={opts.placeholder||''} />
            ) : (
              <input id={`wiz-${key}`} className="form-input" type={opts.type||'text'} value={form[key]}
                onChange={e=>{
                  let v = opts.upper ? e.target.value.toUpperCase() : e.target.value
                  if (opts.digits) v = v.replace(/\D/g, '')
                  setForm({...form,[key]: v}); clearFE(key)
                }}
                placeholder={opts.placeholder||''} disabled={opts.disabled} maxLength={opts.max}
                inputMode={opts.digits ? 'numeric' : undefined} pattern={opts.digits ? '\\d*' : undefined}
                aria-required={opts.req || undefined} aria-invalid={!!fieldErrors[key] || undefined}
                style={{ ...(opts.mono ? { fontFamily:'monospace', letterSpacing:'0.07em' } : {}), ...errStyle(key) }}
              />
            )}
            {fieldErrors[key]
              ? <div style={{ fontSize:11, color:'#ef4444', marginTop:4, display:'flex', alignItems:'center', gap:4 }}>
                  <span className="material-icons" style={{ fontSize:12 }}>error_outline</span>{fieldErrors[key]}
                </div>
              : opts.hint && <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:3 }}>{opts.hint}</div>
            }
          </div>
        )
        return (
          <div className="drawer-overlay" onClick={e=>{ if (e.target===e.currentTarget && !saving) requestCloseWizard() }}>
            <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="member-wizard-title" style={{ width:560, display:'flex', flexDirection:'column', height:'100%' }}>

              {/* Header */}
              <div className="drawer-header">
                <div className="drawer-title-section">
                  <div className="drawer-section-label">{editUser ? 'Edit Member' : 'People'}</div>
                  <div className="drawer-title" id="member-wizard-title">{editUser ? `Edit — ${editUser.name}` : perms.isManager ? 'Add Team Member' : 'Invite New Member'}</div>
                </div>
                <button className="icon-btn" onClick={requestCloseWizard} disabled={saving} aria-label="Close">
                  <span className="material-icons" aria-hidden="true" style={{ fontSize:18 }}>close</span>
                </button>
              </div>

              {/* Step indicator */}
              <div role="group" aria-label="Wizard steps" style={{ display:'flex', alignItems:'center', padding:'14px 24px', borderBottom:'1px solid var(--border)', background:'var(--surface-alt)', gap:0 }}>
                {STEPS.map((s, i) => {
                  const reachable = s.n===1 || step1Done
                  return (
                  <React.Fragment key={s.n}>
                    <button type="button" onClick={()=>{ if (reachable) goToStep(s.n) }}
                      disabled={!reachable}
                      aria-current={wizardStep===s.n ? 'step' : undefined}
                      aria-label={`Step ${s.n}: ${s.label}${s.done ? ' (complete)' : ''}`}
                      style={{ display:'flex', alignItems:'center', gap:8, cursor: reachable ? 'pointer' : 'default', flex:'none', background:'none', border:'none', padding:0, font:'inherit', opacity:1 }}>
                      <div style={{ width:30, height:30, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, transition:'all .2s',
                        background: s.done ? '#10b981' : wizardStep===s.n ? '#3431cc' : 'var(--surface)',
                        border: `2px solid ${s.done ? '#10b981' : wizardStep===s.n ? '#3431cc' : 'var(--border)'}` }}>
                        {s.done
                          ? <span className="material-icons" aria-hidden="true" style={{ fontSize:15, color:'white' }}>check</span>
                          : <span style={{ fontSize:12, fontWeight:700, color: wizardStep===s.n ? 'white' : 'var(--text-muted)' }}>{s.n}</span>
                        }
                      </div>
                      <span style={{ fontSize:12, fontWeight: wizardStep===s.n ? 700 : 500, color: s.done ? '#10b981' : wizardStep===s.n ? 'var(--accent)' : 'var(--text-muted)', whiteSpace:'nowrap' }}>{s.label}</span>
                    </button>
                    {i < 2 && <div aria-hidden="true" style={{ flex:1, height:2, margin:'0 10px', borderRadius:2, background: s.done ? '#10b981' : 'var(--border)', transition:'background .3s' }}/>}
                  </React.Fragment>
                  )
                })}
              </div>

              {/* Body */}
              <div className="drawer-body" style={{ flex:1, overflowY:'auto' }}>

                {/* ── STEP 1: Personal Info ── */}
                {wizardStep === 1 && (<>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:16, padding:'10px 14px', borderRadius:10, background:'rgba(91,88,232,.06)', border:'1px solid rgba(91,88,232,.15)' }}>
                    <span className="material-icons" style={{ fontSize:16, color:'#3431cc' }}>person</span>
                    <span style={{ fontSize:12, fontWeight:600, color:'#3431cc' }}>Personal Information</span>
                    <span style={{ fontSize:11, color:'var(--text-muted)', marginLeft:'auto' }}>Fields marked * are mandatory</span>
                  </div>

                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Full Name', 'name', { req:true, placeholder:'Full name' })}
                    {F('Work Email', 'email', { req:true, type:'email', placeholder:'email@company.com', disabled:!!editUser })}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Date of Birth', 'birthdate', { req:true, type:'date' })}
                    {F('Join Date', 'join_date', { type:'date' })}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {!perms.isManager ? (
                      <div className="form-group">
                        <label className="form-label" htmlFor="wiz-role">Role <span aria-hidden="true" style={{ color:'#ef4444', marginLeft:2 }}>*</span>
                          {editUser && <span style={{ fontSize:10, background:'var(--accent-light)', color:'var(--accent)', padding:'1px 6px', borderRadius:8, marginLeft:6 }}>Live update</span>}
                        </label>
                        <select id="wiz-role" className="form-select" value={roleDropdownValue}
                          onChange={e=>{ handleRoleChange(e.target.value); clearFE('role') }}
                          style={errStyle('role')}>
                          <option value="">— Select role —</option>
                          {orgRoles.map(r => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                          {orgRoles.length === 0 && <option disabled>No roles configured</option>}
                        </select>
                        {fieldErrors.role && <div style={{ fontSize:11, color:'#ef4444', marginTop:4, display:'flex', alignItems:'center', gap:4 }}><span className="material-icons" style={{ fontSize:12 }}>error_outline</span>{fieldErrors.role}</div>}
                      </div>
                    ) : <div/>}
                    {F('Status', 'status', { type:'select', children: <>
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="inactive">Inactive</option>
                    </> })}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Department', 'department', { req:true, placeholder:'e.g. Engineering' })}
                    {F('Phone', 'phone', { placeholder:'+91 98765 43210' })}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Designation', 'designation', { req:true, placeholder:'e.g. Full Stack Developer' })}
                    {F('Experience (years)', 'experience_years', { req:true, type:'number', placeholder:'e.g. 3' })}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Employee ID', 'employee_id', { placeholder:'EMP-001 (auto-generated if blank)' })}
                    {(perms.isAdmin||perms.isHR) ? (
                      <div className="form-group">
                        <label className="form-label" htmlFor="wiz-reporting_to">Reports To</label>
                        <select id="wiz-reporting_to" className="form-select" value={form.reporting_to} onChange={e=>setForm({...form,reporting_to:e.target.value})}>
                          <option value="">— No reporting manager —</option>
                          {users.filter(u => !editUser || u.id !== editUser.id).map(u => (
                            <option key={u.id} value={String(u.id)}>{u.name}{u.designation?` · ${u.designation}`:''}{u.department?` (${u.department})`:''}</option>
                          ))}
                        </select>
                      </div>
                    ) : <div/>}
                  </div>
                </>)}

                {/* ── STEP 2: Details ── */}
                {wizardStep === 2 && (<>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:16, padding:'10px 14px', borderRadius:10, background:'rgba(16,185,129,.06)', border:'1px solid rgba(16,185,129,.15)' }}>
                    <span className="material-icons" style={{ fontSize:16, color:'#059669' }}>shield</span>
                    <span style={{ fontSize:12, fontWeight:600, color:'#059669' }}>Identity &amp; Banking Details</span>
                    <span style={{ fontSize:11, color:'var(--text-muted)', marginLeft:'auto' }}>HR &amp; Admin only</span>
                  </div>

                  {F('Address', 'address', { type:'textarea', placeholder:'Full residential address' })}
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {editUser && initialFormRef.current.pan && !panEditing ? (
                      <div className="form-group">
                        <label className="form-label" htmlFor="wiz-pan-masked">PAN Number</label>
                        <div style={{ display:'flex', gap:6 }}>
                          <input id="wiz-pan-masked" className="form-input" value={maskPan(initialFormRef.current.pan)} readOnly
                            aria-describedby="wiz-pan-hint" style={{ fontFamily:'var(--font-mono)', letterSpacing:'0.07em', flex:1 }} />
                          <button type="button" className="btn btn-secondary btn-sm"
                            onClick={() => { setPanEditing(true); setForm({ ...form, pan:'' }); clearFE('pan') }}>Change</button>
                        </div>
                        <div id="wiz-pan-hint" style={{ fontSize:10, color:'var(--text-muted)', marginTop:3 }}>Masked for privacy. Leave as is to keep the current PAN.</div>
                      </div>
                    ) : (
                      F('PAN Number', 'pan', { placeholder:'ABCDE1234F', max:10, upper:true, mono:true, hint: editUser && panEditing ? 'Leave blank to keep the current PAN' : undefined })
                    )}
                    {F('Aadhaar (last 4)', 'aadhaar_masked', { placeholder:'1234', max:4, digits:true, mono:true, hint:'Last 4 digits only — never the full number' })}
                  </div>

                  <div style={{ margin:'16px 0 12px', paddingTop:14, borderTop:'1px solid var(--border)', display:'flex', alignItems:'center', gap:7 }}>
                    <span className="material-icons" style={{ fontSize:15, color:'var(--text-muted)' }}>account_balance</span>
                    <span style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.07em' }}>Bank Details</span>
                  </div>

                  {F('Bank Name', 'bank_name', { req:!editUser, placeholder:'e.g. HDFC Bank, SBI, ICICI Bank' })}
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                    {F('Account Number (last 4)', 'bank_account_masked', { req:!editUser, placeholder:'1234', max:4, digits:true, mono:true, hint:'Last 4 digits only — never store full account numbers' })}
                    {F('IFSC Code', 'ifsc_code', { req:!editUser, placeholder:'HDFC0001234', upper:true, mono:true })}
                  </div>
                </>)}

                {/* ── STEP 3: Documents ── */}
                {wizardStep === 3 && (<>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:14, padding:'10px 14px', borderRadius:10, background:'rgba(245,158,11,.06)', border:'1px solid rgba(245,158,11,.2)' }}>
                    <span className="material-icons" style={{ fontSize:16, color:'#d97706' }}>folder</span>
                    <span style={{ fontSize:12, fontWeight:600, color:'#d97706' }}>Documents</span>
                    {editUser && <span style={{ marginLeft:'auto', fontSize:11, color:'var(--text-muted)' }}>Upload required documents below</span>}
                  </div>

                  {step3Loading ? (
                    <div className="loading-spinner" style={{ padding:'24px 0' }}><div className="spinner"/></div>
                  ) : (
                    <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                      {WIZARD_DOCS.map(({ key, label, mandatory }) => {
                        const matched    = editUser ? step3Docs.filter(d => matchDoc(d, key)) : []
                        const uploaded   = matched.length > 0
                        const latestDoc  = matched[matched.length - 1]
                        const isUploading = step3Uploading === key
                        const isDeleting  = step3Deleting  === latestDoc?.id
                        return (
                          <div key={key} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', borderRadius:10, background: uploaded ? 'rgba(16,185,129,.04)' : mandatory ? 'rgba(220,38,38,.04)' : 'var(--surface-alt)', border:`1px solid ${uploaded ? 'rgba(16,185,129,.2)' : mandatory ? 'rgba(220,38,38,.12)' : 'var(--border)'}` }}>
                            {/* Status icon */}
                            <div style={{ width:32, height:32, borderRadius:8, background: uploaded ? 'var(--success-bg)' : mandatory ? 'var(--danger-bg)' : 'var(--surface-2)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                              <span className="material-icons" aria-hidden="true" style={{ fontSize:16, color: uploaded ? 'var(--success)' : mandatory ? 'var(--danger)' : 'var(--text-muted)' }}>
                                {uploaded ? 'check_circle' : 'description'}
                              </span>
                            </div>
                            {/* Label + filename */}
                            <div style={{ flex:1, minWidth:0 }}>
                              <div style={{ fontSize:13, fontWeight:600, color:'var(--text-primary)' }}>{label}</div>
                              {uploaded && latestDoc && (
                                <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{latestDoc.doc_name}</div>
                              )}
                            </div>
                            {/* Mandatory badge */}
                            <span className={`tag ${mandatory ? 'tag-danger' : 'tag-neutral'}`} style={{ fontSize:10, flexShrink:0 }}>
                              {mandatory ? 'Required' : 'Optional'}
                            </span>
                            {/* Actions */}
                            <div style={{ display:'flex', gap:4, flexShrink:0 }}>
                              {editUser ? (<>
                                <label style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 10px', borderRadius:7, background:'rgba(91,88,232,.08)', border:'1px solid rgba(91,88,232,.2)', color:'#3431cc', fontSize:11, fontWeight:600, cursor: step3Uploading ? 'not-allowed' : 'pointer', whiteSpace:'nowrap', opacity: step3Uploading && !isUploading ? 0.5 : 1 }}>
                                  {isUploading ? <span className="spinner" style={{ width:12, height:12, borderWidth:2, borderColor:'#3431cc', borderTopColor:'transparent' }}/> : <span className="material-icons" style={{ fontSize:13 }}>upload</span>}
                                  {uploaded ? 'Re-upload' : 'Upload'}
                                  <input type="file" className="sr-only" aria-label={`${uploaded ? 'Re-upload' : 'Upload'} ${label}`} disabled={!!step3Uploading} onChange={e => handleStep3Upload(e, key, label)} />
                                </label>
                                {uploaded && (
                                  <button onClick={() => handleStep3Delete(latestDoc)} disabled={!!step3Deleting || !!step3Uploading} aria-label={`Delete ${label}`}
                                    style={{ display:'flex', alignItems:'center', padding:'5px 8px', borderRadius:7, background:'rgba(220,38,38,.06)', border:'1px solid rgba(220,38,38,.2)', color:'#dc2626', cursor:'pointer', opacity: isDeleting ? 0.6 : 1 }}>
                                    {isDeleting ? <span className="spinner" style={{ width:12, height:12, borderWidth:2, borderColor:'#dc2626', borderTopColor:'transparent' }}/> : <span className="material-icons" style={{ fontSize:13 }}>delete</span>}
                                  </button>
                                )}
                              </>) : (
                                <span style={{ fontSize:10, color:'var(--text-muted)', padding:'3px 8px', borderRadius:6, background:'var(--surface-alt)', border:'1px solid var(--border)' }}>After creation</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {!editUser && (
                    <div style={{ marginTop:10, padding:'10px 14px', borderRadius:10, background:'rgba(91,88,232,.04)', border:'1px dashed rgba(91,88,232,.25)', fontSize:12, color:'var(--text-muted)', textAlign:'center', lineHeight:1.6 }}>
                      Documents can be uploaded from the member's profile after creation
                    </div>
                  )}
                </>)}

                {formErr && (
                  <div role="alert" style={{ display:'flex', alignItems:'center', gap:6, color:'var(--danger)', fontSize:13, padding:'8px 12px', background:'var(--danger-bg)', borderRadius:8, marginTop:12 }}>
                    <span className="material-icons" style={{ fontSize:14 }}>error_outline</span>{formErr}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="drawer-footer" style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <button className="btn btn-secondary" disabled={saving} onClick={()=>{ if(wizardStep===1) requestCloseWizard(); else { setFieldErrors({}); setWizardStep(s=>s-1) } }}>
                  {wizardStep===1 ? 'Cancel' : <><span className="material-icons" style={{ fontSize:15 }}>arrow_back</span>Back</>}
                </button>
                <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                  <span style={{ fontSize:11, color:'var(--text-muted)' }}>Step {wizardStep} of 3</span>
                  {wizardStep < 3 ? (
                    <button className="btn btn-primary" onClick={()=>goToStep(wizardStep + 1)}>
                      Next <span className="material-icons" style={{ fontSize:15 }}>arrow_forward</span>
                    </button>
                  ) : (
                    <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                      <span className="material-icons" style={{ fontSize:15 }}>{saving?'hourglass_empty':editUser?'save':'person_add'}</span>
                      {saving?'Saving…':editUser?'Save Changes':perms.isManager?'Add to Team':'Send Invite'}
                    </button>
                  )}
                </div>
              </div>

            </div>
          </div>
        )
      })()}

      {/* ── Documents Modal ── */}
      {docsUser && (
        <DocumentsModal
          targetUser={docsUser}
          onClose={() => setDocsUser(null)}
          onPictureUploaded={(userId, url) => {
            setUsers(prev => prev.map(u => u.id === userId ? { ...u, profile_picture_url: url } : u))
          }}
        />
      )}

      {/* ── Reject reason modal ── */}
      {rejectModal && (
        <div className="modal-overlay" style={{ backdropFilter:'blur(6px)', background:'rgba(0,0,0,0.5)' }} onClick={() => setRejectModal(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="reject-req-title" style={{ width:'100%', maxWidth:420, borderRadius:18, background:'var(--surface)', boxShadow:'0 24px 64px rgba(0,0,0,0.3)', overflow:'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ background:'linear-gradient(135deg,#ef4444,#dc2626)', padding:'18px 22px', display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ width:40, height:40, borderRadius:10, background:'rgba(255,255,255,0.2)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <span className="material-icons" style={{ color:'white', fontSize:20 }}>cancel</span>
              </div>
              <div>
                <div id="reject-req-title" style={{ color:'white', fontWeight:800, fontSize:15 }}>Reject Request</div>
                <div style={{ color:'rgba(255,255,255,0.7)', fontSize:12 }}>Provide a reason for the rejection</div>
              </div>
            </div>
            <div style={{ padding:'18px 22px', display:'flex', flexDirection:'column', gap:12 }}>
              <textarea
                className="form-input"
                style={{ minHeight:90, resize:'vertical', fontSize:13 }}
                placeholder="e.g. Name format doesn't match official records…"
                aria-label="Reason for rejection"
                value={rejectModal.reason}
                onChange={e => setRejectModal({ ...rejectModal, reason: e.target.value })}
                autoFocus
              />
              <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
                <button className="btn btn-secondary" onClick={() => setRejectModal(null)} style={{ borderRadius:100 }}>Cancel</button>
                <button
                  className="btn btn-danger"
                  onClick={handleRejectRequest}
                  disabled={reviewingId === rejectModal.id}
                  style={{ borderRadius:100 }}
                >
                  {reviewingId === rejectModal.id ? 'Rejecting…' : 'Confirm Reject'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
