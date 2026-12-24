import { client, getHeaders } from '../../lib/axios'

export const listExitRequests    = (status, mine) => client.get('/exit/requests', { params: { ...(status ? { status } : {}), ...(mine ? { mine: true } : {}) }, headers: getHeaders() })
export const createExitRequest   = (data)          => client.post('/exit/requests', data, { headers: getHeaders() })
export const getExitRequest      = (id)            => client.get(`/exit/requests/${id}`, { headers: getHeaders() })
export const updateExitRequest   = (id, data)      => client.patch(`/exit/requests/${id}`, data, { headers: getHeaders() })
export const managerApproveExit  = (id, data)      => client.post(`/exit/requests/${id}/manager-approve`, data, { headers: getHeaders() })

export const updateClearance     = (id, data)      => client.patch(`/exit/clearance/${id}`, data, { headers: getHeaders() })

export const getFnFPreview       = (reqId)         => client.get(`/exit/requests/${reqId}/fnf-preview`, { headers: getHeaders() })
export const generateFnF         = (reqId, data)   => client.post(`/exit/requests/${reqId}/fnf`, data, { headers: getHeaders() })
export const updateFnFStatus     = (fnfId, status) => client.patch(`/exit/fnf/${fnfId}/status`, { status }, { headers: getHeaders() })

export const downloadExitDoc = async (reqId, docType, filename) => {
  const res = await client.get(`/exit/requests/${reqId}/document/${docType}`, {
    headers: getHeaders(), responseType: 'blob',
  })
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}
