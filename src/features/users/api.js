import { client, getHeaders } from '../../lib/axios'

export const getMyTeam                  = ()               => client.get('/users/my-team',                             { headers: getHeaders() })
export const getUsers                   = ()               => client.get('/users',                                    { headers: getHeaders() })
export const setRolePermission          = (role, data)     => client.put(`/users/permissions/${role}`, data,           { headers: getHeaders() })
export const updateOrgRolePermissions   = (id, data)       => client.put(`/users/org-roles/${id}/permissions`, data,   { headers: getHeaders() })
export const createOrgRole              = (data)            => client.post('/users/org-roles', data,                    { headers: getHeaders() })
export const updateOrgRole              = (id, data)        => client.put(`/users/org-roles/${id}`, data,               { headers: getHeaders() })
export const deleteOrgRole              = (id)              => client.delete(`/users/org-roles/${id}`,                  { headers: getHeaders() })
export const createUser                 = (data)           => client.post('/users', data,                              { headers: getHeaders() })
export const updateUser                 = (id, data)       => client.put(`/users/${id}`, data,                         { headers: getHeaders() })
export const deleteUser                 = (id)             => client.delete(`/users/${id}`,                            { headers: getHeaders() })

// Teams
export const listTeams        = ()                     => client.get('/users/teams',                             { headers: getHeaders() })
export const createTeam       = (data)                 => client.post('/users/teams', data,                      { headers: getHeaders() })
export const updateTeam       = (id, data)             => client.put(`/users/teams/${id}`, data,                 { headers: getHeaders() })
export const deleteTeam       = (id)                   => client.delete(`/users/teams/${id}`,                    { headers: getHeaders() })
export const addTeamMember    = (teamId, userId)       => client.post(`/users/teams/${teamId}/members`, { user_id: userId }, { headers: getHeaders() })
export const removeTeamMember = (teamId, userId)       => client.delete(`/users/teams/${teamId}/members/${userId}`, { headers: getHeaders() })

// Bulk role assignment
export const bulkAssignRole = (data) => client.post('/users/bulk-assign-role', data, { headers: getHeaders() })

// PDF export — returns blob
export const exportTeamPdf = (payload) =>
  client.post('/users/pdf', payload, { headers: getHeaders(), responseType: 'blob' })
