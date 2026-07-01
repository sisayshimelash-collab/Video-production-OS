import axios from 'axios'

/**
 * Configured Axios instance for all API calls.
 *
 * Base URL points to the Express server.
 * In development, Vite proxies /api/* so no CORS issues.
 *
 * Error responses from the server follow the shape:
 *   { error: { code: string, message: string } }
 *
 * The response interceptor normalizes these into thrown Errors
 * with a .code property attached, so callers can do:
 *   try { await api.post(...) } catch (err) { err.message, err.code }
 */
const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const serverError = error.response?.data?.error
    if (serverError) {
      const err = new Error(serverError.message || 'Request failed')
      err.code = serverError.code
      err.status = error.response.status
      return Promise.reject(err)
    }
    return Promise.reject(error)
  }
)

export default api
