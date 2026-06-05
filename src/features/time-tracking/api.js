import { client, getHeaders } from '../../lib/axios'

export const getTimeTracking = () => client.get('/time-tracking', { headers: getHeaders() })
