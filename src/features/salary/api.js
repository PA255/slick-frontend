import { client, getHeaders } from '../../lib/axios'

// ── Salary structure ──────────────────────────────────────────────────────────
export const getTeamSalaries  = ()             => client.get('/salary/team',        { headers: getHeaders() })
export const getUserSalary    = (uid)          => client.get(`/salary/${uid}`,      { headers: getHeaders() })
export const setSalary        = (uid, data)    => client.post(`/salary/${uid}`, data, { headers: getHeaders() })

// ── Payslips ──────────────────────────────────────────────────────────────────
export const getPayslips      = (uid)          => client.get(`/payslips/${uid}`,    { headers: getHeaders() })
export const generatePayslip  = (uid, data)    => client.post(`/payslips/${uid}/generate`, data, { headers: getHeaders() })
export const bulkGenerate     = (data)         => client.post('/payslips/bulk/generate', data, { headers: getHeaders() })
