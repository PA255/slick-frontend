import { client, getHeaders } from '../../lib/axios'

export const getAttendance = (d = 'today') => client.get('/attendance',          { params: { date: d }, headers: getHeaders() })
export const checkIn       = (uid, loc)    => client.post('/attendance/checkin',  { user_id: uid, location: loc }, { headers: getHeaders() })
export const checkOut      = (uid)         => client.post('/attendance/checkout', { user_id: uid },                { headers: getHeaders() })
