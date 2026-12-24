import { client, getHeaders } from '../../lib/axios'

export const listDevices          = ()           => client.get('/devices',                      { headers: getHeaders() })
export const getMyDevices         = ()           => client.get('/devices/my',                   { headers: getHeaders() })
export const getMyDeviceHistory   = ()           => client.get('/devices/my-history',            { headers: getHeaders() })
export const getEmployeeDevices = (userId)     => client.get(`/devices/employee/${userId}`,   { headers: getHeaders() })
export const createDevice       = (data)       => client.post('/devices', data,               { headers: getHeaders() })
export const updateDevice       = (id, data)   => client.put(`/devices/${id}`, data,          { headers: getHeaders() })
export const deleteDevice       = (id)         => client.delete(`/devices/${id}`,             { headers: getHeaders() })
export const allocateDevice     = (id, data)   => client.post(`/devices/${id}/allocate`, data,{ headers: getHeaders() })
export const returnDevice       = (id, data)   => client.post(`/devices/${id}/return`, data,  { headers: getHeaders() })
