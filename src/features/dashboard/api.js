import { client, getHeaders } from '../../lib/axios'

export const getDashboardStats    = () => client.get('/dashboard/stats',    { headers: getHeaders() })
export const getDashboardActivity = () => client.get('/dashboard/activity', { headers: getHeaders() })
