import { client, getHeaders } from '../../lib/axios'

// Sign-in screens render their own inline errors, so these calls are silent (no global toast)
const quiet = { silent: true }

export const loginWithPassword = (email, password)              => client.post('/auth/login',           { email, password }, quiet)
export const verifyOtp         = (email, otp, challenge_token)  => client.post('/auth/verify-otp',      { email, otp, challenge_token }, quiet)
export const forgotPassword    = (email)                        => client.post('/auth/password/forgot', { email }, quiet)
export const resetPassword     = (email, otp, new_password, challenge_token) =>
  client.post('/auth/password/reset', { email, otp, new_password, challenge_token }, quiet)

// Legacy code-only sign-in (still used by accounts that haven't set a password, e.g. the mobile app)
export const sendOtp           = (email)                        => client.post('/auth/send-otp',        { email }, quiet)
export const getPermissions    = ()                             => client.get('/auth/permissions',      { headers: getHeaders() })
