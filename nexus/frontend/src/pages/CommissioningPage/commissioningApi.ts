export interface Motor {
  id: string;
  label: string;
  namespace: string;
  node_id: number;
}

export interface Subsystem {
  id: string;
  label: string;
  description: string;
  available: boolean;
  can_interface?: string;
  drivetrain_profile?: string;
  limits_filename?: string;
  motors: Motor[];
}

export interface ConfigDocument {
  content: string;
  default_content: string;
  revision: string;
  settings_changed_at_ms?: number;
  core_info?: {
    max_percent: number;
    wheel_acceleration_rad_s2: number;
    wheel_rpm: number;
    forward_m_s: number;
    lateral_m_s: number;
    yaw_rad_s: number;
  };
  hard_maxima?: Record<string, number>;
}

export type Operation = 'save' | 'calibrate';
export type JobAction = 'confirm' | 'retry' | 'cancel' | 'skip';
type State = 'pending' | 'awaiting_confirmation' | 'running' | 'succeeded' |
  'failed' | 'cancelled' | 'skipped' | 'completed_with_skips';

export interface Job {
  id: string;
  subsystem: string;
  operation: Operation;
  state: State;
  active_index: number;
  updated_at: string;
  items: { motor_id: string; label: string; state: State; message: string }[];
}

export const jobState: Record<State, string> = {
  pending: 'Queued',
  awaiting_confirmation: 'Awaiting confirmation',
  running: 'Running',
  succeeded: 'Complete',
  failed: 'Failed',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
  completed_with_skips: 'Complete with skips',
};

export function isActive(job: Job | null) {
  return !!job && !['succeeded', 'completed_with_skips', 'cancelled'].includes(job.state);
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/commissioning' + path, {
    credentials: 'same-origin',
    ...options,
  });
  const body = await response.json().catch(() => undefined);
  if (!response.ok || body === undefined) {
    const detail = typeof body?.detail === 'string' ? body.detail : '';
    throw new RequestError(response.status, detail || `Commissioning request failed (${response.status})`);
  }
  return body as T;
}

export function write<T>(path: string, method: 'PUT' | 'POST', body?: object, signal?: AbortSignal) {
  return request<T>(path, {
    method, signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Commissioning request failed';
}
