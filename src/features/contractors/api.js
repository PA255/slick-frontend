import { client, getHeaders } from '../../lib/axios'

// Screens show their own inline error for loads, so reads are silent (no duplicate toast)
const h = () => ({ headers: getHeaders() })
const quiet = () => ({ headers: getHeaders(), silent: true })

function multipart(url, fd, timeout = 120000) {
  const headers = { ...getHeaders() }
  delete headers['Content-Type']            // the browser sets the multipart boundary
  return client.post(url, fd, { headers, timeout })
}

// ── Overview ─────────────────────────────────────────────────────────────────
export const getOverview      = ()          => client.get('/contractors/overview', quiet())
export const getMix           = ()          => client.get('/contractors/mix', quiet())
export const getCompliance    = ()          => client.get('/contractors/compliance', quiet())
export const getDocumentTypes = ()          => client.get('/contractors/document-types', quiet())

// ── Agencies ─────────────────────────────────────────────────────────────────
export const listAgencies   = ()          => client.get('/contractors', quiet())
export const getAgency      = (id)        => client.get(`/contractors/${id}`, quiet())
export const createAgency   = (data)      => client.post('/contractors', data, h())
export const updateAgency   = (id, data)  => client.put(`/contractors/${id}`, data, h())
export const deleteAgency   = (id)        => client.delete(`/contractors/${id}`, h())

// ── Contracts ────────────────────────────────────────────────────────────────
export const listContracts  = (params={}) => client.get('/contractors/contracts', { params, ...quiet() })
export const createContract = (data)      => client.post('/contractors/contracts', data, h())
export const updateContract = (id, data)  => client.put(`/contractors/contracts/${id}`, data, h())
export const deleteContract = (id)        => client.delete(`/contractors/contracts/${id}`, h())

// ── Workers ──────────────────────────────────────────────────────────────────
export const listWorkers      = (params={}) => client.get('/contractors/workers', { params, ...quiet() })
export const createWorker     = (data)      => client.post('/contractors/workers', data, h())
export const updateWorker     = (id, data)  => client.put(`/contractors/workers/${id}`, data, h())
export const endWorker        = (id, data={}) => client.post(`/contractors/workers/${id}/end`, data, h())
export const reactivateWorker = (id, data={}) => client.post(`/contractors/workers/${id}/reactivate`, data, h())
export const setAppAccess     = (id, data)  => client.put(`/contractors/workers/${id}/app-access`, data, h())
export const listDeployments  = (id)        => client.get(`/contractors/workers/${id}/assignments`, quiet())
export const createDeployment = (id, data)  => client.post(`/contractors/workers/${id}/assignments`, data, h())
export const importWorkers    = (agencyId, file) => {
  const fd = new FormData()
  fd.append('file', file)
  return multipart(`/contractors/${agencyId}/workers/import`, fd)
}

// ── Attendance ───────────────────────────────────────────────────────────────
export const getMuster = (agencyId, params) => client.get(`/contractors/${agencyId}/muster`, { params, ...quiet() })

// ── Documents ────────────────────────────────────────────────────────────────
export const listDocuments  = (params={}) => client.get('/contractors/documents', { params, ...quiet() })
export const updateDocument = (id, data)  => client.put(`/contractors/documents/${id}`, data, h())
export const deleteDocument = (id)        => client.delete(`/contractors/documents/${id}`, h())
export const uploadDocument = (form, file) => {
  const fd = new FormData()
  Object.entries(form).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined) fd.append(k, v) })
  if (file) fd.append('file', file)
  return multipart('/contractors/documents', fd)
}

// ── Billing ──────────────────────────────────────────────────────────────────
export const listBills     = (params={}) => client.get('/contractors/billing', { params, ...quiet() })
export const previewBill   = (params)    => client.get('/contractors/billing/preview', { params, ...h(), timeout: 60000 })
export const createBill    = (data)      => client.post('/contractors/billing', data, { ...h(), timeout: 60000 })
export const getBill       = (id)        => client.get(`/contractors/billing/${id}`, quiet())
export const approveBill   = (id, data={}) => client.post(`/contractors/billing/${id}/approve`, data, h())
export const disputeBill   = (id, data={}) => client.post(`/contractors/billing/${id}/dispute`, data, h())
export const reopenBill    = (id, data={}) => client.post(`/contractors/billing/${id}/reopen`, data, h())
export const deleteBill    = (id)        => client.delete(`/contractors/billing/${id}`, h())
export const reconcileBill = (id, file)  => {
  const fd = new FormData()
  fd.append('file', file)
  return multipart(`/contractors/billing/${id}/reconcile`, fd)
}

// ── File downloads (sent with the sign-in header) ────────────────────────────
async function download(url, fallbackName) {
  const res = await client.get(url, { responseType: 'blob', headers: getHeaders(), timeout: 60000 })
  const cd = res.headers?.['content-disposition'] || ''
  const m = cd.match(/filename="?([^";]+)"?/)
  const href = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = href
  a.download = m ? m[1] : fallbackName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export const downloadWorkerTemplate = ()        => download('/contractors/workers/template', 'contract-workers-template.csv')
export const exportBill             = (id)      => download(`/contractors/billing/${id}/export`, `contractor-bill-${id}.csv`)
// The file lives in storage on another origin: ask for its link, then open it (a redirect would drop the sign-in header)
export async function downloadDocumentFile(doc) {
  const res = await client.get(`/contractors/documents/${doc.id}/download`, { params: { as_url: true }, headers: getHeaders() })
  if (!res.data?.url) throw new Error('No file link returned')
  window.open(res.data.url, '_blank', 'noopener')
}
