import { client, getHeaders } from '../../lib/axios'

export const getDocuments    = ()                 => client.get('/org/documents',         { headers: getHeaders() })
export const deleteDocument  = (id)               => client.delete(`/org/documents/${id}`, { headers: getHeaders() })

export const uploadDocument  = (formData) =>
  client.post('/org/documents', formData, {
    headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' },
  })
