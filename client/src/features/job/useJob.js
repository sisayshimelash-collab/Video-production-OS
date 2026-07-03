import { useState, useEffect, useRef, useCallback } from 'react'
import api from '../../lib/api'

const POLL_INTERVAL_MS = 2500
const TERMINAL_STATES = ['COMPLETE', 'FAILED', 'CANCELLED']

/**
 * useJob — manages the full lifecycle of a single video generation job.
 *
 * Usage:
 *   const { job, loading, error, startJob, reset } = useJob()
 *
 * - Call startJob(script) to create a new job and begin polling.
 * - The hook polls every 2.5s until the job reaches a terminal state.
 * - Polling stops automatically on unmount (no memory leaks).
 * - Call reset() to clear state and start over.
 */
export function useJob() {
  const [job, setJob] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const pollRef = useRef(null)

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  // Stop polling when component unmounts
  useEffect(() => () => stopPolling(), [stopPolling])

  const pollJob = useCallback((jobId) => {
    stopPolling()

    pollRef.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/jobs/${jobId}`)
        setJob(data)

        if (TERMINAL_STATES.includes(data.status)) {
          stopPolling()
          if (data.status === 'FAILED') {
            setError(data.error?.message || 'Job failed for an unknown reason')
          }
        }
      } catch (err) {
        // Don't stop polling on a transient network error —
        // the server may have briefly restarted
        console.error('Poll error:', err.message)
      }
    }, POLL_INTERVAL_MS)
  }, [stopPolling])

  const startJob = useCallback(async ({ script, voiceModel, videoMode, ttsProvider, useWikimedia, allowQuoteCards }) => {
    setLoading(true)
    setError(null)
    setJob(null)
    stopPolling()

    try {
      const { data } = await api.post('/jobs', { 
        script, 
        voiceModel, 
        videoMode, 
        ttsProvider,
        useWikimedia,
        allowQuoteCards
      })
      setJob(data)
      pollJob(data.id)
    } catch (err) {
      setError(err.message || 'Failed to start job')
    } finally {
      setLoading(false)
    }
  }, [pollJob, stopPolling])

  const reset = useCallback(() => {
    stopPolling()
    setJob(null)
    setError(null)
    setLoading(false)
  }, [stopPolling])

  return { job, loading, error, startJob, reset }
}
