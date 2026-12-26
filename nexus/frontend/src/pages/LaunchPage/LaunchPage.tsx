import { Fragment, useEffect, useRef, useState } from 'react';
import { InlineConfirmation } from '../../components/ui/InlineConfirmation';
import backdrop from '../../components/ui/OperatorBackdrop.module.css';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { Link } from 'react-router-dom';
import { LOGS_PATH } from '../SystemsPage/tools';
import { LaunchUnavailable } from './LaunchUnavailable';
import styles from './LaunchPage.module.css';

const labels = { start: 'Start', stop: 'Stop', restart: 'Restart' } as const;
type Action = keyof typeof labels;

interface LaunchSystem {
  id: string;
  label: string;
  state: string;
  health: string;
  available: boolean;
  owned: boolean;
  allowed_actions: string[];
  started_at: string | null;
  transitioned_at: string;
  exit_code: number | null;
  last_error: string | null;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/systems' + path, options);
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    const detail = typeof body?.detail === 'string' && body.detail;
    throw new Error(detail || `Launch manager request failed (${response.status})`);
  }
  return body as T;
}

function elapsed(system: LaunchSystem) {
  if (!system.started_at) return null;
  const active = ['STARTING', 'RUNNING', 'STOPPING'].includes(system.state);
  const finished = system.state === 'STOPPED' || system.state === 'FAILED';
  if (!active && !finished) return null;
  const end = active ? Date.now() : Date.parse(system.transitioned_at);
  const seconds = Math.max(0, Math.floor((end - Date.parse(system.started_at)) / 1000));
  if (!Number.isFinite(seconds)) return null;
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const padded = (value: number) => String(value).padStart(2, '0');
  if (minutes < 60) return `${minutes}m ${padded(seconds % 60)}s`;
  return `${Math.floor(minutes / 60)}h ${padded(minutes % 60)}m ${padded(seconds % 60)}s`;
}

function actionsFor(system: LaunchSystem) {
  if (system.state === 'UNMANAGED') return [];
  return (Object.keys(labels) as Action[]).filter((action) => system.allowed_actions.includes(action));
}

function actionAvailable(system: LaunchSystem, action: Action) {
  return system.state !== 'UNMANAGED' && system.allowed_actions.includes(action) &&
    (action !== 'start' || system.available);
}

export function LaunchPage({ live = import.meta.env.VITE_NEXUS_DATA_SOURCE === 'live' }: { live?: boolean }) {
  const [systems, setSystems] = useState<LaunchSystem[]>([]);
  const [status, setStatus] = useState<
    { kind: 'loading' | 'ready' } | { kind: 'offline'; error: string }
  >({ kind: 'loading' });
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null);
  const [confirmation, setConfirmation] = useState<{ id: string; action: Action } | null>(null);
  const actionPending = useRef(false);
  const pollRequest = useRef<AbortController | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(1);

  useEffect(() => {
    const container = grid.current;
    if (!container) return;

    function measure(container: HTMLDivElement) {
      const width = container.firstElementChild?.getBoundingClientRect().width;
      if (!width) return;
      const gap = parseFloat(getComputedStyle(container).columnGap);
      const availableWidth = container.getBoundingClientRect().width;
      setCapacity(Math.max(1, Math.floor((availableWidth + gap) / (width + gap))));
    }
    measure(container);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure(container));
    observer.observe(container);
    return () => observer.disconnect();
  }, [systems.length]);

  // Use the fewest rows that fit, then distribute the cards evenly.
  const rowCount = Math.max(1, Math.ceil(systems.length / capacity));
  const baseRowSize = Math.floor(systems.length / rowCount);
  const extraCards = systems.length % rowCount;
  const rowStarts = new Set(
    Array.from({ length: rowCount - 1 }, (_, index) => {
      const rows = index + 1;
      return rows * baseRowSize + Math.min(rows, extraCards);
    }),
  );

  useEffect(() => {
    if (!live || busy) return;
    const controller = new AbortController();
    let timer: number | undefined;
    pollRequest.current = controller;

    async function poll() {
      try {
        const { systems } = await request<{ systems: LaunchSystem[] }>('', { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!Array.isArray(systems)) throw new Error('Launch agent returned an invalid profile list');
        setSystems(systems);
        setConfirmation((pending) => {
          if (!pending) return null;
          const system = systems.find(({ id }) => id === pending.id);
          return system && actionAvailable(system, pending.action) ? pending : null;
        });
        setStatus({ kind: 'ready' });
      } catch (error) {
        if (controller.signal.aborted) return;
        setSystems([]);
        setConfirmation(null);
        setStatus({ kind: 'offline', error: error instanceof Error ? error.message : 'Could not load launch profiles' });
      } finally {
        if (!controller.signal.aborted) {
          timer = window.setTimeout(poll, document.hidden ? 10_000 : 2_000);
        }
      }
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [live, busy]);

  async function runAction(system: LaunchSystem, action: Action) {
    if (!live || actionPending.current || status.kind !== 'ready' || !actionAvailable(system, action)) return;
    setConfirmation(null);
    actionPending.current = true;
    pollRequest.current?.abort();
    setBusy({ id: system.id, action });
    setActionError('');
    try {
      const updated = await request<LaunchSystem>(`/${encodeURIComponent(system.id)}/${action}`, { method: 'POST' });
      setSystems((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Launch action failed');
    } finally {
      // Wait for an authoritative list before enabling another action.
      setStatus({ kind: 'loading' });
      actionPending.current = false;
      setBusy(null);
    }
  }

  return (
    <div className={`${styles.page} ${backdrop.background}`}>
      <div className={backdrop.grid} aria-hidden="true" />
      <div className={styles.content}>
        {!live && <p>Launch profiles are available in live mode.</p>}
        {live && status.kind === 'loading' && <p role="status">Refreshing launch profiles…</p>}
        {live && status.kind === 'offline' && <LaunchUnavailable error={status.error} />}
        {actionError && <p role="alert" className={styles.error}>{actionError}</p>}
        {live && status.kind === 'ready' && systems.length === 0 && <p>The launch agent returned no profiles.</p>}
        <div className={styles.profiles} ref={grid}>
          {systems.map((system, index) => {
            const runtime = elapsed(system);
            return (
              <Fragment key={system.id}>
                {rowStarts.has(index) && <div className={styles.rowBreak} aria-hidden="true" />}
                <Panel title={system.label} aria-label={system.label}
                  action={<span className={styles.state}>{system.state}</span>}>
                  <div className={styles.details}>
                    <dl>
                      {system.health && system.health !== 'NOT_CHECKED' && <div><dt>Health</dt><dd>{system.health.replaceAll('_', ' ')}</dd></div>}
                      {runtime && <div><dt>Runtime</dt><dd>{runtime}</dd></div>}
                    </dl>
                    {system.state === 'UNMANAGED' && <p>This profile is running outside the launch agent. Stop the external launch before managing it here.</p>}
                    {system.last_error && <p className={styles.error}>{system.last_error} <Link to={LOGS_PATH}>View logs</Link></p>}
                    <div className={styles.actions}>
                      {actionsFor(system).map((action) => (
                        <div key={action} className={styles.action}>
                          <Button type="button"
                            variant={action === 'start' ? 'primary' : action === 'stop' ? 'danger' : 'secondary'}
                            disabled={!!busy || status.kind !== 'ready' || !actionAvailable(system, action)}
                            onClick={() => setConfirmation({ id: system.id, action })}>
                            {labels[action]}{busy?.id === system.id && busy.action === action ? '…' : ''}
                          </Button>
                          {confirmation?.id === system.id && confirmation.action === action && (
                            <InlineConfirmation
                              title={`${labels[action]} ${system.label}?`}
                              label={labels[action]}
                              danger={action === 'stop'}
                              disabled={status.kind !== 'ready' || !actionAvailable(system, action)}
                              onCancel={() => setConfirmation(null)}
                              onConfirm={() => void runAction(system, action)}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                    <details>
                      <summary>Details</summary>
                      <dl>
                        <div><dt>Owned by agent</dt><dd>{system.owned ? 'Yes' : 'No'}</dd></div>
                        {system.transitioned_at && <div><dt>Last transition</dt><dd>{new Date(system.transitioned_at).toLocaleString()}</dd></div>}
                        {system.exit_code !== null && <div><dt>Exit code</dt><dd>{system.exit_code}</dd></div>}
                      </dl>
                    </details>
                  </div>
                </Panel>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
