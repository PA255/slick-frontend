import { client } from '../../lib/axios'

export const msgGetMembers        = ()          => client.get('/messenger/members')
export const msgGetChannels       = ()          => client.get('/messenger/channels')
export const msgCreateChannel     = (d)         => client.post('/messenger/channels', d)
export const msgJoinChannel       = (id)        => client.post(`/messenger/channels/${id}/join`)
export const msgGetChannelMsgs    = (id, bid)   => client.get(`/messenger/channels/${id}/messages`, { params: bid ? { before_id: bid } : {}, raw: true })
export const msgSendChannelMsg    = (id, c)     => client.post(`/messenger/channels/${id}/messages`, { content: c })
export const msgMarkChannelRead   = (id)        => client.post(`/messenger/channels/${id}/read`)
export const msgGetDMs            = ()          => client.get('/messenger/dms')
export const msgGetOrCreateDM     = (userId)    => client.post('/messenger/dms', { user_id: userId })
export const msgGetDMMsgs         = (id, bid)   => client.get(`/messenger/dms/${id}/messages`, { params: bid ? { before_id: bid } : {}, raw: true })
export const msgSendDMMsg         = (id, c)     => client.post(`/messenger/dms/${id}/messages`, { content: c })
export const msgMarkDMRead        = (id)        => client.post(`/messenger/dms/${id}/read`)

export const getWsUrl = () => {
  const base = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000')
    .replace(/^http/, 'ws')
  const token = localStorage.getItem('vyom_token') || ''
  return `${base}/messenger/ws?token=${encodeURIComponent(token)}`
}
