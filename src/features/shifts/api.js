import { client, getHeaders } from '../../lib/axios'

const h = () => ({ headers: getHeaders() })

// ── Branches & departments ───────────────────────────────────────────────────
export const listBranches      = ()             => client.get('/shifts/branches', h())
export const createBranch      = (data)         => client.post('/shifts/branches', data, h())
export const updateBranch      = (id, data)     => client.put(`/shifts/branches/${id}`, data, h())
export const deleteBranch      = (id)           => client.delete(`/shifts/branches/${id}`, h())
export const setBranchMembers  = (id, userIds)  => client.put(`/shifts/branches/${id || 0}/members`, { user_ids: userIds }, h())
export const listDepartments   = ()             => client.get('/shifts/departments', h())

// ── Shift rules ──────────────────────────────────────────────────────────────
export const listShifts   = ()           => client.get('/shifts/rules', h())
export const createShift  = (data)       => client.post('/shifts/rules', data, h())
export const updateShift  = (id, data)   => client.put(`/shifts/rules/${id}`, data, h())
export const deleteShift  = (id)         => client.delete(`/shifts/rules/${id}`, { ...h(), raw: true })
export const listShiftVersions = (id)    => client.get(`/shifts/rules/${id}/versions`, h())

// ── Change history & day explanation ─────────────────────────────────────────
export const listRevisions = (params = {}) => client.get('/shifts/revisions', { params, ...h() })
export const explainDay    = (userId, date) => client.get('/shifts/explain', { params: { user_id: userId, date }, ...h() })

// ── Rotation patterns ────────────────────────────────────────────────────────
export const listRotations  = ()           => client.get('/shifts/rotations', h())
export const createRotation = (data)       => client.post('/shifts/rotations', data, h())
export const updateRotation = (id, data)   => client.put(`/shifts/rotations/${id}`, data, h())
export const deleteRotation = (id)         => client.delete(`/shifts/rotations/${id}`, h())

// ── Assignments & roster ─────────────────────────────────────────────────────
export const listAssignments   = ()           => client.get('/shifts/assignments', h())
export const createAssignments = (data)       => client.post('/shifts/assignments', data, h())
export const updateAssignment  = (id, data)   => client.put(`/shifts/assignments/${id}`, data, h())
export const deleteAssignment  = (id, mode = 'end', endFrom) =>
  client.delete(`/shifts/assignments/${id}`, { params: { mode, ...(endFrom ? { end_from: endFrom } : {}) }, ...h() })
export const getRoster         = (params)     => client.get('/shifts/roster', { params, ...h() })
export const setRoster         = (data)       => client.put('/shifts/roster', data, h())
export const clearRoster       = (data)       => client.post('/shifts/roster/clear', data, h())
export const getMySchedule     = (params={})  => client.get('/shifts/my', { params, ...h() })

// ── Punches ──────────────────────────────────────────────────────────────────
export const listPunches  = (params)  => client.get('/shifts/punches', { params, ...h() })
export const addPunch     = (data)    => client.post('/shifts/punches', data, h())
export const deletePunch  = (id)      => client.delete(`/shifts/punches/${id}`, h())
export const reprocess    = (data)    => client.post('/shifts/reprocess', data, h())
export const importPunches = (file) => {
  const fd = new FormData()
  fd.append('file', file)
  const headers = { ...getHeaders() }
  delete headers['Content-Type']           // let the browser set the multipart boundary
  return client.post('/shifts/punches/import', fd, { headers, timeout: 120000 })
}

// ── Dashboard & reports ──────────────────────────────────────────────────────
export const getToday       = (params={}) => client.get('/shifts/today', { params, ...h() })
export const getSummary     = (params)    => client.get('/shifts/reports/summary', { params, ...h() })
export const listExceptions = (params)    => client.get('/shifts/exceptions', { params, ...h() })

// ── File downloads ───────────────────────────────────────────────────────────
async function download(url, params, fallbackName) {
  const res = await client.get(url, { params, responseType: 'blob', headers: getHeaders(), timeout: 60000 })
  const cd = res.headers?.['content-disposition'] || ''
  const m = cd.match(/filename="?([^";]+)"?/)
  const name = m ? m[1] : fallbackName
  const href = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export const downloadTemplate = ()       => download('/shifts/punches/template', {}, 'punch_import_template.csv')
export const exportPayroll    = (params, strict = false) => download('/shifts/reports/export', strict ? { ...params, strict: true } : params, 'attendance_export.csv')

// ── Supervisor / HR review queue ─────────────────────────────────────────────
export const listReview    = (params = {})   => client.get('/shifts/review', { params, ...h() })
export const reviewCounts  = ()              => client.get('/shifts/review/counts', h())
export const resolveReview = (id, body)      => client.post(`/shifts/review/${id}/resolve`, body, h())
export const bulkResolve   = (body)          => client.post('/shifts/review/bulk', body, h())
export const myReviewItems = ()              => client.get('/shifts/review/mine', h())
export const addReviewNote = (id, note)      => client.put(`/shifts/review/${id}/note`, { note }, h())
