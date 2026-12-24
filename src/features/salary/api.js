import { client, getHeaders } from '../../lib/axios'

// ── Salary structure ──────────────────────────────────────────────────────────
export const getTeamSalaries         = ()      => client.get('/salary/team',             { headers: getHeaders() })
export const getTeamSalaryRevisions  = ()      => client.get('/salary/team/revisions',   { headers: getHeaders() })
export const getUserSalary    = (uid)          => client.get(`/salary/${uid}`,      { headers: getHeaders() })
export const setSalary        = (uid, data)    => client.post(`/salary/${uid}`, data, { headers: getHeaders() })

// ── Payslips ──────────────────────────────────────────────────────────────────
export const getPayslips              = (uid)        => client.get(`/payslips/${uid}`,                  { headers: getHeaders() })
export const getPayslipMonthlySummary = (uid, month) => client.get(`/payslips/${uid}/monthly-summary`,  { params: { month }, headers: getHeaders() })
export const generatePayslip          = (uid, data)  => client.post(`/payslips/${uid}/generate`, data,  { headers: getHeaders() })
export const bulkGenerate     = (data)         => client.post('/payslips/bulk/generate', data, { headers: getHeaders() })
export const downloadPayslipPdf = (payslipId) => client.get(`/payslips/item/${payslipId}/pdf`, { headers: getHeaders(), responseType: 'blob' })

// ── Payroll Runs ──────────────────────────────────────────────────────────────
export const getPayrollRuns   = ()             => client.get('/payroll/runs',                            { headers: getHeaders() })
export const previewPayroll   = (month)        => client.get('/payroll/preview', { params: { month },    headers: getHeaders() })
export const runPayroll       = (data)         => client.post('/payroll/run',    data,                   { headers: getHeaders() })
