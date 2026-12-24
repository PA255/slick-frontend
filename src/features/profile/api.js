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

// For S3-hosted docs, doc.file_url is a presigned URL — open directly in new tab.
// This endpoint is kept as fallback for legacy local files.
export const downloadDocument = (userId, docId) =>
  client.get(`/documents/${userId}/${docId}/download`, {
    headers: getHeaders(),
    responseType: 'blob',
  })

export const deleteDocument = (userId, docId) =>
  client.delete(`/documents/${userId}/${docId}`, { headers: getHeaders() })

export const uploadProfilePicture = (userId, file) => {
  const formData = new FormData()
  formData.append('file', file)
  const { 'Content-Type': _drop, ...authHeaders } = getHeaders()
  return client.post(`/profile/${userId}/picture`, formData, { headers: authHeaders })
}

// Profile change requests
export const submitChangeRequest  = (userId, data)       => client.post(`/profile/${userId}/change-request`, data,           { headers: getHeaders() })
export const listChangeRequests   = ()                   => client.get('/profile/change-requests',                           { headers: getHeaders() })
export const approveChangeRequest = (requestId)          => client.put(`/profile/change-requests/${requestId}/approve`, {},  { headers: getHeaders() })
export const rejectChangeRequest  = (requestId, reason)  => client.put(`/profile/change-requests/${requestId}/reject`, { reason }, { headers: getHeaders() })
export const cancelChangeRequest  = (requestId)          => client.delete(`/profile/change-requests/${requestId}`,           { headers: getHeaders() })
