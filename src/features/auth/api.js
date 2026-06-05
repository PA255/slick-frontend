import { client } from '../../lib/axios'

export const sendOtp   = (email)      => client.post('/auth/send-otp',   { email })
export const verifyOtp = (email, otp) => client.post('/auth/verify-otp', { email, otp })
