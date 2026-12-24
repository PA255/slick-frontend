import { client } from '../../lib/axios'

// ── Projects ──────────────────────────────────────────────────────────────────
export const pmListProjects   = (params, cfg) => client.get('/pm/projects', { params, ...cfg })
export const pmGetProject     = (id)     => client.get(`/pm/projects/${id}`)
export const pmCreateProject  = (data, cfg) => client.post('/pm/projects', data, cfg)
export const pmUpdateProject  = (id, d, cfg) => client.patch(`/pm/projects/${id}`, d, cfg)
export const pmUpdateStatus   = (id, s)  => client.patch(`/pm/projects/${id}/status`, { status: s })
export const pmDeleteProject  = (id)     => client.delete(`/pm/projects/${id}`)
export const pmAssignTeam     = (id, d)  => client.post(`/pm/projects/${id}/team`, d)
export const pmRemoveMember   = (id, uid)=> client.delete(`/pm/projects/${id}/team/${uid}`)
export const pmHandshake      = (id, d)  => client.post(`/pm/projects/${id}/handshake`, d)
export const pmProjectStats   = ()       => client.get('/pm/projects/stats/summary')

// ── Tasks ─────────────────────────────────────────────────────────────────────
export const pmListAllTasks = (p, cfg)  => client.get('/pm/tasks', { params: p, ...cfg })
export const pmListTasks   = (pid, p)   => client.get(`/pm/projects/${pid}/tasks`, { params: p })
export const pmCreateTask  = (pid, d)   => client.post(`/pm/projects/${pid}/tasks`, d)
export const pmUpdateTask  = (pid, tid, d) => client.patch(`/pm/projects/${pid}/tasks/${tid}`, d)
export const pmDeleteTask  = (pid, tid) => client.delete(`/pm/projects/${pid}/tasks/${tid}`)

// ── Tickets ───────────────────────────────────────────────────────────────────
export const pmListTickets   = (p, cfg) => client.get('/pm/tickets', { params: p, ...cfg })
export const pmGetTicket     = (id)   => client.get(`/pm/tickets/${id}`)
export const pmCreateTicket  = (d, cfg) => client.post('/pm/tickets', d, cfg)
export const pmUpdateTicket  = (id,d,cfg) => client.patch(`/pm/tickets/${id}`, d, cfg)
export const pmAssignTicket  = (id,d,cfg) => client.put(`/pm/tickets/${id}/assign`, d, cfg)
export const pmResolveTicket = (id, cfg) => client.put(`/pm/tickets/${id}/resolve`, undefined, cfg)

// ── Assets ────────────────────────────────────────────────────────────────────
export const pmListAssets          = (p, cfg)  => client.get('/pm/assets', { params: p, ...cfg })
export const pmCreateAsset         = (d, cfg)  => client.post('/pm/assets', d, cfg)
export const pmUpdateAsset         = (id, d, cfg) => client.patch(`/pm/assets/${id}`, d, cfg)
export const pmDeleteAsset         = (id, cfg) => client.delete(`/pm/assets/${id}`, cfg)
export const pmImportAssets        = (d, cfg)  => client.post('/pm/assets/bulk-import', d, cfg)
export const pmListProjectAssets   = (pid)     => client.get(`/pm/projects/${pid}/assets`)
export const pmAssignAsset         = (pid, d)  => client.post(`/pm/projects/${pid}/assets`, d)
export const pmCreateAndAssign     = (pid, d, cfg) => client.post(`/pm/projects/${pid}/assets/create`, d, cfg)
export const pmImportProjectAssets = (pid, d, cfg) => client.post(`/pm/projects/${pid}/assets/import`, d, cfg)
export const pmRemoveProjectAsset  = (pid, paId) => client.delete(`/pm/projects/${pid}/assets/${paId}`)
export const pmUpdateAssignment    = (pid, paId, d) => client.patch(`/pm/projects/${pid}/assets/${paId}`, d)
export const pmUpdateInstallation  = (pid, paId, d) => client.patch(`/pm/projects/${pid}/assets/${paId}/installation`, d)

// ── Members ───────────────────────────────────────────────────────────────────
export const pmListMembers       = (p, cfg)    => client.get('/pm/members', { params: p, ...cfg })
export const pmAssignableMembers = ()           => client.get('/pm/members/assignable')
export const pmMyPermissions     = ()           => client.get('/pm/members/my-permissions')
export const pmAssignMemberRole  = (uid, d, cfg) => client.post(`/pm/members/${uid}/role`, d, cfg)
export const pmRemoveMemberRole  = (uid, cfg)  => client.delete(`/pm/members/${uid}/role`, cfg)

// ── Roles ─────────────────────────────────────────────────────────────────────
export const pmListRoles    = (cfg)   => client.get('/pm/roles', cfg)
export const pmCreateRole   = (d, cfg)     => client.post('/pm/roles', d, cfg)
export const pmUpdateRole   = (id, d, cfg) => client.patch(`/pm/roles/${id}`, d, cfg)
export const pmDeleteRole   = (id)    => client.delete(`/pm/roles/${id}`)
export const pmPermModules       = (cfg)   => client.get('/pm/roles/permission-modules', cfg)
export const pmPermissionModules = (cfg)   => client.get('/pm/roles/permission-modules', cfg)

// ── Clients ───────────────────────────────────────────────────────────────────
export const pmListClients  = (p, cfg) => client.get('/pm/clients', { params: p, ...cfg })
export const pmGetClient    = (id)   => client.get(`/pm/clients/${id}`)
export const pmCreateClient = (d, cfg) => client.post('/pm/clients', d, cfg)
export const pmUpdateClient = (id,d) => client.patch(`/pm/clients/${id}`, d)
export const pmAddGuest         = (id,d) => client.post(`/pm/clients/${id}/guests`, d)
export const pmCreateGuestUser  = (id,d,cfg) => client.post(`/pm/clients/${id}/guests`, d, cfg)
export const pmDeleteClient     = (id)   => client.delete(`/pm/clients/${id}`)

// ── Documents ─────────────────────────────────────────────────────────────────
export const pmListDocs    = (pid, p)        => client.get(`/pm/projects/${pid}/documents`, { params: p })
export const pmDeleteDoc   = (pid, did)      => client.delete(`/pm/projects/${pid}/documents/${did}`)
export const pmUploadDoc   = (pid, formData, params) =>
  client.post(`/pm/projects/${pid}/documents`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    params,
  })

// ── Activity & Chat ───────────────────────────────────────────────────────────
export const pmGetActivity = (pid) => client.get(`/pm/projects/${pid}/activity`)
export const pmGetChat     = (pid) => client.get(`/pm/projects/${pid}/chat`)
export const pmSendChat    = (pid, body) => client.post(`/pm/projects/${pid}/chat`, { body })

// ── Dashboard ─────────────────────────────────────────────────────────────────
export const pmDashboardStats = (cfg) => client.get('/pm/dashboard/stats', cfg)
