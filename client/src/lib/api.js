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

// Request interceptor - Add auth token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor - Handle errors and token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    // If 401 and not already retrying, try to refresh token
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true

      const refreshToken = localStorage.getItem('refreshToken')
      if (refreshToken) {
        try {
          const response = await axios.post('/api/auth/refresh', { refreshToken })
          const { accessToken, refreshToken: newRefreshToken } = response.data
          
          localStorage.setItem('accessToken', accessToken)
          localStorage.setItem('refreshToken', newRefreshToken)
          
          // Retry original request with new token
          originalRequest.headers.Authorization = `Bearer ${accessToken}`
          return api(originalRequest)
        } catch (refreshError) {
          // Refresh failed, clear tokens and redirect to login
          localStorage.removeItem('accessToken')
          localStorage.removeItem('refreshToken')
          localStorage.removeItem('user')
          window.location.href = '/login'
          return Promise.reject(refreshError)
        }
      }
    }

    // Only try to parse JSON error if response is not a blob
    if (error.response && error.config.responseType !== 'blob') {
      const serverError = error.response?.data?.error
      if (serverError) {
        const err = new Error(serverError.message || 'Request failed')
        err.code = serverError.code
        err.status = error.response.status
        return Promise.reject(err)
      }
    }
    
    return Promise.reject(error)
  }
)

export default api

// ─── Music Library API ─────────────────────────────────────────────────────────

/**
 * Fetch all music tracks
 */
export async function fetchMusic() {
  const response = await api.get('/music')
  return response.data.music
}

/**
 * Fetch single music track by ID
 */
export async function fetchMusicById(id) {
  const response = await api.get(`/music/${id}`)
  return response.data.music
}

/**
 * Fetch music library statistics
 */
export async function fetchMusicStats() {
  const response = await api.get('/music/stats')
  return response.data.stats
}

/**
 * Upload new music track
 * @param {FormData} formData - Form data with file and metadata
 */
export async function uploadMusic(formData) {
  const response = await api.post('/music', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000, // 2 minutes for large files
  })
  return response.data
}

/**
 * Update music track metadata
 */
export async function updateMusic(id, data) {
  const response = await api.put(`/music/${id}`, data)
  return response.data
}

/**
 * Delete music track
 * @param {number} id - Music ID
 * @param {boolean} deleteFile - Also delete the file from disk
 */
export async function deleteMusic(id, deleteFile = false) {
  const response = await api.delete(`/music/${id}?deleteFile=${deleteFile}`)
  return response.data
}

// ─── Niche Management API ─────────────────────────────────────────────────────

/**
 * Fetch all active niches with their active prompts
 */
export async function fetchNiches() {
  const response = await api.get('/niches')
  return response.data
}

/**
 * Fetch single niche by ID
 */
export async function fetchNiche(id) {
  const response = await api.get(`/niches/${id}`)
  return response.data
}

/**
 * Create new niche with initial prompt
 */
export async function createNiche(data) {
  const response = await api.post('/niches', data)
  return response.data
}

/**
 * Update niche metadata (name, description, icon, voice)
 */
export async function updateNiche(id, data) {
  const response = await api.put(`/niches/${id}`, data)
  return response.data
}

/**
 * Delete niche (soft delete)
 */
export async function deleteNiche(id) {
  const response = await api.delete(`/niches/${id}`)
  return response.data
}

/**
 * Fetch all prompt versions for a niche
 */
export async function fetchNichePrompts(nicheId) {
  const response = await api.get(`/niches/${nicheId}/prompts`)
  return response.data
}

/**
 * Create new prompt version for niche
 */
export async function createNichePrompt(nicheId, data) {
  const response = await api.post(`/niches/${nicheId}/prompts`, data)
  return response.data
}

/**
 * Activate a specific prompt version
 */
export async function activatePrompt(nicheId, promptId) {
  const response = await api.put(`/niches/${nicheId}/prompts/${promptId}/activate`)
  return response.data
}

// ─── Video Management API ──────────────────────────────────────────────────────

/**
 * Delete all videos and clear all assets
 */
export async function deleteAllVideos() {
  const response = await api.delete('/videos?confirmToken=DELETE_ALL_VIDEOS')
  return response.data
}

// ─── Voice Management API ──────────────────────────────────────────────────────

/**
 * Fetch all custom voices
 */
export async function fetchVoices() {
  const response = await api.get('/voices')
  return response.data
}

/**
 * Create new custom voice
 */
export async function createVoice(data) {
  const response = await api.post('/voices', data)
  return response.data
}

/**
 * Update custom voice
 */
export async function updateVoice(id, data) {
  const response = await api.put(`/voices/${id}`, data)
  return response.data
}

/**
 * Delete custom voice
 */
export async function deleteVoice(id) {
  const response = await api.delete(`/voices/${id}`)
  return response.data
}

// ─── Content Library API ───────────────────────────────────────────────────────

/**
 * Fetch content statistics per niche
 */
export async function fetchContentStats() {
  const response = await api.get('/content/stats')
  return response.data
}

/**
 * Fetch all content items (optionally filtered by niche and/or pillar)
 */
export async function fetchContent(nicheId = null, pillarId = null) {
  let url = '/content'
  const params = []
  if (nicheId) params.push(`nicheId=${nicheId}`)
  if (pillarId) params.push(`pillarId=${pillarId}`)
  if (params.length > 0) url += '?' + params.join('&')
  
  const response = await api.get(url)
  return response.data
}

/**
 * Fetch single content item
 */
export async function fetchContentItem(id) {
  const response = await api.get(`/content/${id}`)
  return response.data
}

/**
 * Create new content item
 */
export async function createContentItem(data) {
  const response = await api.post('/content', data)
  return response.data
}

/**
 * Update content item
 */
export async function updateContentItem(id, data) {
  const response = await api.put(`/content/${id}`, data)
  return response.data
}

/**
 * Toggle completion status
 */
export async function toggleContentCompletion(id) {
  const response = await api.patch(`/content/${id}/toggle`)
  return response.data
}

/**
 * Generate video from content item
 */
export async function generateFromContent(id) {
  const response = await api.post(`/content/${id}/generate`)
  return response.data
}

/**
 * Delete content item
 */
export async function deleteContentItem(id) {
  const response = await api.delete(`/content/${id}`)
  return response.data
}

// ─── Pillar API ─────────────────────────────────────────────────────────────

/**
 * Fetch all pillars for a niche
 */
export async function fetchPillars(nicheId) {
  const response = await api.get(`/pillars?nicheId=${nicheId}`)
  return response.data
}

/**
 * Create new pillar
 */
export async function createPillar(data) {
  const response = await api.post('/pillars', data)
  return response.data
}

/**
 * Update pillar
 */
export async function updatePillar(id, data) {
  const response = await api.put(`/pillars/${id}`, data)
  return response.data
}

/**
 * Reorder pillars
 */
export async function reorderPillars(nicheId, pillarIds) {
  const response = await api.post('/pillars/reorder', { nicheId, pillarIds })
  return response.data
}

/**
 * Delete pillar
 */
export async function deletePillar(id) {
  const response = await api.delete(`/pillars/${id}`)
  return response.data
}
