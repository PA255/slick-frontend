import { client, getHeaders } from '../../lib/axios'

export const getOrgSettings    = ()     => client.get('/org/settings',       { headers: getHeaders() })
export const updateOrgSettings = (data) => client.put('/org/settings', data, { headers: getHeaders() })
