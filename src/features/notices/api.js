import { client, getHeaders } from '../../lib/axios'

export const listNotices       = ()         => client.get('/notices',           { headers: getHeaders() })
export const createNotice      = (data)     => client.post('/notices', data,     { headers: getHeaders() })
export const deleteNotice      = (id)       => client.delete(`/notices/${id}`,   { headers: getHeaders() })
export const uploadNoticeImage = (id, file) => {
  const form = new FormData()
  form.append('file', file)
  return client.post(`/notices/${id}/image`, form, {
    headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' },
  })
}
