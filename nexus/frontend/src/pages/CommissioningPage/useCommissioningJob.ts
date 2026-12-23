import { useEffect, useState } from 'react';
import { errorMessage, isActive, request, RequestError, type Job } from './commissioningApi';

export function useCommissioningJob(busy: boolean) {
  const [job, setJob] = useState<Job | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const jobId = job?.id;
  const active = isActive(job);

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;

    async function poll() {
      try {
        const current = await request<Job | null>('/jobs/active', { signal });
        let latest = current;
        if (!current && jobId && active) {
          try {
            latest = await request<Job>(`/jobs/${jobId}`, { signal });
          } catch (error) {
            if (!(error instanceof RequestError) || error.status !== 404) throw error;
          }
        }
        if (signal.aborted) return;
        if (latest || active) setJob(latest);
        setConnected(true);
        setConnectionError('');
      } catch (error) {
        if (signal.aborted) return;
        setConnected(false);
        setConnectionError(errorMessage(error));
      } finally {
        if (!signal.aborted) timer = window.setTimeout(poll, active ? 600 : 2000);
      }
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [jobId, active, busy]);

  return { job, setJob, connected, connectionError };
}
