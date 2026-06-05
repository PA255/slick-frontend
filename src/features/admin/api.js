import { client, getHeaders } from '../../lib/axios'

// Auth (no token)
export const adminSendOtp   = (email)      => client.post('/admin/send-otp',   { email })
export const adminVerifyOtp = (email, otp) => client.post('/admin/verify-otp', { email, otp })

// Organizations
export const getOrganizations = ()     => client.get('/admin/organizations',                      { headers: getHeaders(true) })
export const addOrganization  = (data) => client.post('/admin/organizations',              data,  { headers: getHeaders(true) })
export const updateOrg        = (id, data) => client.put(`/admin/organizations/${id}`,    data,  { headers: getHeaders(true) })
export const activateOrg      = (id)   => client.put(`/admin/organizations/${id}/activate`,   {}, { headers: getHeaders(true) })
export const deactivateOrg    = (id)   => client.put(`/admin/organizations/${id}/deactivate`, {}, { headers: getHeaders(true) })
export const deleteOrg        = (id)   => client.delete(`/admin/organizations/${id}`,          { headers: getHeaders(true) })

// Stats
export const getAdminStats       = () => client.get('/admin/stats',        { headers: getHeaders(true) })
export const getAdminRevenue     = () => client.get('/admin/revenue',      { headers: getHeaders(true) })
export const getAdminActiveUsers = () => client.get('/admin/active-users', { headers: getHeaders(true) })
export const getAdminMonthly     = () => client.get('/admin/monthly-stats',{ headers: getHeaders(true) })
export const getAdminPayments    = () => client.get('/admin/payments',     { headers: getHeaders(true) })

// Plans
export const getPlans    = ()         => client.get('/admin/plans',          { headers: getHeaders(true) })
export const createPlan  = (data)     => client.post('/admin/plans',  data,  { headers: getHeaders(true) })
export const updatePlan  = (id, data) => client.put(`/admin/plans/${id}`, data, { headers: getHeaders(true) })
export const deletePlan  = (id)       => client.delete(`/admin/plans/${id}`,  { headers: getHeaders(true) })
