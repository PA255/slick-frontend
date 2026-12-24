import { client, getHeaders } from '../../lib/axios'

export const listFences       = ()          => client.get('/geofence',                    { headers: getHeaders() })
export const getActiveFence   = ()          => client.get('/geofence/active',             { headers: getHeaders() })
export const createFence      = (data)      => client.post('/geofence', data,             { headers: getHeaders() })
export const updateFence      = (id, data)  => client.put(`/geofence/${id}`, data,        { headers: getHeaders() })
export const deleteFence      = (id)        => client.delete(`/geofence/${id}`,           { headers: getHeaders() })
export const validateLocation = (lat, lon)  => client.post('/geofence/validate-location', { latitude: lat, longitude: lon }, { headers: getHeaders() })
