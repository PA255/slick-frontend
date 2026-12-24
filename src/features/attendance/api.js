import { client, getHeaders } from '../../lib/axios'

export const getAttendance       = (d = 'today')          => client.get('/attendance',                              { params: { date: d },    headers: getHeaders() })
export const checkIn             = (uid, loc, lat = null, lon = null) => client.post('/attendance/checkin',         { user_id: uid, location: loc, latitude: lat, longitude: lon }, { headers: getHeaders() })
export const checkOut            = (uid)                  => client.post('/attendance/checkout',                    { user_id: uid },          { headers: getHeaders() })
export const getMyAttendance     = (year, month)          => client.get('/attendance/my',                           { params: { year, month }, headers: getHeaders() })
export const submitRegularize    = (data)                 => client.post('/attendance/regularize',          data,   { headers: getHeaders() })
export const getRegularizations  = ()                     => client.get('/attendance/regularizations',              { headers: getHeaders() })
export const reviewRegularize    = (id, status, note)     => client.put(`/attendance/regularizations/${id}/review`, { status, note },          { headers: getHeaders() })
export const directUpdateAttendance = (data)              => client.put('/attendance/direct-update',        data,   { headers: getHeaders() })

export const getTeamMonthly  = (year, month)  => client.get('/attendance/team-monthly', { params: { year, month }, headers: getHeaders() })

// ── WFH (Work From Home) ─────────────────────────────────────────────────────
export const requestWFH   = (date, reason)      => client.post('/attendance/wfh', { date, reason },           { headers: getHeaders() })
export const listWFH      = (params = {})       => client.get('/attendance/wfh',  { params, headers: getHeaders() })
export const reviewWFH    = (id, status, note)  => client.put(`/attendance/wfh/${id}/review`, { status, note }, { headers: getHeaders() })
export const cancelWFH    = (id)                => client.delete(`/attendance/wfh/${id}`,       { headers: getHeaders() })
