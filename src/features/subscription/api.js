import { client, getHeaders } from '../../lib/axios'

const h = () => ({ headers: getHeaders() })

export const getSubscription  = ()     => client.get('/subscription',            h())
export const getInvoices      = ()     => client.get('/invoices',                h())
export const getCard          = ()     => client.get('/subscription/card',       h())
export const saveCard         = (data) => client.put('/subscription/card', data, h())

// Razorpay payment
export const getRazorpayKey   = ()     => client.get('/payments/razorpay-key',  h())
export const createOrder      = (data) => client.post('/payments/create-order', data, h())
export const verifyPayment    = (data) => client.post('/payments/verify',       data, h())

// Plan changes: amounts are always worked out by the server
export const getPlans           = ()       => client.get('/subscription/plans',              h())
export const getBillingHistory  = ()       => client.get('/subscription/history',            h())
export const scheduleDowngrade  = (planId) => client.post('/payments/schedule-downgrade', { plan_id: planId }, h())
export const cancelScheduled    = ()       => client.post('/payments/cancel-scheduled-change', {}, h())

// PDF generation — returns blob
export const downloadInvoicePdf = (payload) =>
  client.post('/invoices/pdf', payload, { ...h(), responseType: 'blob' })
