import { client, getHeaders } from '../../lib/axios'

const h = () => ({ headers: getHeaders() })

export const getNotifications    = ()     => client.get('/notifications', h())
export const getUnreadCount      = ()     => client.get('/notifications/unread-count', h())
export const markNotifRead       = (id)   => client.put(`/notifications/${id}/read`, {}, h())
export const markAllNotifsRead   = ()     => client.put('/notifications/read-all', {}, h())
export const deleteNotif         = (id)   => client.delete(`/notifications/${id}`, h())
