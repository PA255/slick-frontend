import { client, getHeaders } from '../../lib/axios'

export const getDirectory = () => client.get('/users/directory', { headers: getHeaders() })
