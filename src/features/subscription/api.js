import { client, getHeaders } from '../../lib/axios'

export const getSubscription = () => client.get('/subscription', { headers: getHeaders() })
export const getInvoices     = () => client.get('/invoices',     { headers: getHeaders() })
