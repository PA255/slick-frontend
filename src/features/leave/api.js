import { client, getHeaders } from '../../lib/axios'

export const getLeave        = (status) => client.get('/leave',                  { params: status ? { status } : {}, headers: getHeaders() })
export const createLeave     = (data)   => client.post('/leave',           data, { headers: getHeaders() })
export const approveLeave    = (id)     => client.put(`/leave/${id}/approve`, {}, { headers: getHeaders() })
export const rejectLeave     = (id)     => client.put(`/leave/${id}/reject`,  {}, { headers: getHeaders() })
export const getLeaveBalance = (uid)    => client.get(`/leave/balance/${uid}`,   { headers: getHeaders() })
