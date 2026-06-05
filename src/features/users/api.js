import { client, getHeaders } from '../../lib/axios'

export const getUsers   = ()         => client.get('/users',        { headers: getHeaders() })
export const createUser = (data)     => client.post('/users', data, { headers: getHeaders() })
export const updateUser = (id, data) => client.put(`/users/${id}`, data, { headers: getHeaders() })
export const deleteUser = (id)       => client.delete(`/users/${id}`, { headers: getHeaders() })
