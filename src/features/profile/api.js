import { client, getHeaders } from '../../lib/axios'

export const getProfile   = (uid) => client.get(`/profile/${uid}`,   { headers: getHeaders() })
export const getDocuments = (uid) => client.get(`/documents/${uid}`, { headers: getHeaders() })

export const uploadDocument = (userId, file, docType) => {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('doc_type', docType)
  // Omit Content-Type so axios sets the multipart boundary automatically
  const { 'Content-Type': _drop, ...authHeaders } = getHeaders()
  return client.post(`/documents/${userId}/upload`, formData, { headers: authHeaders })
}

export const downloadDocument = (userId, docId) =>
  client.get(`/documents/${userId}/${docId}/download`, {
    headers: getHeaders(),
    responseType: 'blob',
  })

export const deleteDocument = (userId, docId) =>
  client.delete(`/documents/${userId}/${docId}`, { headers: getHeaders() })
