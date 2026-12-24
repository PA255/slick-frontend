import { client, getHeaders } from '../../lib/axios'

export const getLeave        = (status) => client.get('/leave',                  { params: status ? { status } : {}, headers: getHeaders() })
export const createLeave     = (data)   => client.post('/leave',           data, { headers: getHeaders() })
export const approveLeave    = (id)     => client.put(`/leave/${id}/approve`, {}, { headers: getHeaders() })
export const rejectLeave     = (id)     => client.put(`/leave/${id}/reject`,  {}, { headers: getHeaders() })
export const getLeaveBalance = (uid)    => client.get(`/leave/balance/${uid}`,   { headers: getHeaders() })
export const getAllBalances          = ()        => client.get('/leave/balances',                { headers: getHeaders() })
export const exportLeaveBalancesPdf = (payload) => client.post('/leave/balances/pdf', payload, { headers: getHeaders(), responseType: 'blob' })

// ── Leave Policy ──────────────────────────────────────────────────────────────
export const getActivePolicy   = ()         => client.get('/leave-policy/active',              { headers: getHeaders() })
export const listPolicies      = ()         => client.get('/leave-policy',                     { headers: getHeaders() })
export const createPolicy      = (data)     => client.post('/leave-policy', data,              { headers: getHeaders() })
export const updatePolicy      = (id, data) => client.put(`/leave-policy/${id}`, data,         { headers: getHeaders() })
export const activatePolicy    = (id)       => client.put(`/leave-policy/${id}/activate`, {},  { headers: getHeaders() })
export const uploadPolicyDoc   = (id, file) => {
  const fd = new FormData()
  fd.append('file', file)
  return client.post(`/leave-policy/${id}/upload-document`, fd, {
    headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' },
  })
}

export const downloadPolicyDoc = (id)       => client.get(`/leave-policy/${id}/document`, { headers: getHeaders(), responseType: 'blob' })

// ── Holiday Calendar ─────────────────────────────────────────────────────────
export const listHolidays   = ()         => client.get('/leave-policy/holidays',              { headers: getHeaders() })
export const createHoliday  = (data)     => client.post('/leave-policy/holidays', data,       { headers: getHeaders() })
export const deleteHoliday  = (id)       => client.delete(`/leave-policy/holidays/${id}`,     { headers: getHeaders() })
