import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Copy } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ConfirmationPanel } from '../../components/ui/ConfirmationPanel';
import { Panel } from '../../components/ui/Panel';
import { demoLogs, levelLabel, matchesScope } from './logRecords';
import type { LogRecord, LogScope, LogSource } from './logRecords';
import { LogSources } from './LogSources';
import { useLogStream } from './useLogStream';
import styles from './LogsPage.module.css';

const levels = [10, 20, 30, 40, 50];
const allLogs: LogScope = { kind: 'all' };
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function formatLine(source: LogSource, { stamp, level, name, message }: LogRecord) {
  return `${stamp} ${levelLabel(source, level)} ${name} ${message}`;
}

function saveVisible(source: LogSource, records: LogRecord[]) {
  const lines = records.map(record => formatLine(source, record));
  const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `kanga-logs-${source}-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const LogMessage = memo(function LogMessage({ text, width }: { text: string; width: number }) {
  const content = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const el = content.current;
    if (el && !expanded) setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [text, width, expanded]);

  return (
    <div className={styles.message}>
      <span ref={content} className={expanded ? undefined : styles.clamped}>{text}</span>
      {clipped && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show less' : 'Show more'}
      </button>}
    </div>
  );
});

interface LogPaneProps {
  sourcesOpen: boolean;
  toggleSources: () => void;
  level: number;
  setLevel: (value: number) => void;
  query: string;
  setQuery: (value: string) => void;
  source: LogSource;
  scope: LogScope;
  records: LogRecord[];
  status: string;
  clear: () => Promise<void>;
}

function LogPane({ sourcesOpen, toggleSources, source, scope, records, status, clear, level, setLevel, query, setQuery }: LogPaneProps) {
  const [frozen, setFrozen] = useState<LogRecord[] | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const stream = useRef<HTMLOListElement>(null);
  const [width, setWidth] = useState(0);
  const [following, setFollowing] = useState(true);
  const selectedRecords = frozen ?? records;
  const { visible, incoming } = useMemo(() => {
    const search = query.trim().toLowerCase();
    const matches = (record: LogRecord) => record.level >= level && matchesScope(record.name, scope)
      && (!search || record.name.toLowerCase().includes(search) || record.message.toLowerCase().includes(search));
    const last = frozen?.at(-1)?.seq ?? -1;
    return {
      visible: selectedRecords.filter(matches),
      incoming: frozen ? records.filter(record => record.seq > last && matches(record)).length : 0,
    };
  }, [selectedRecords, records, frozen, level, scope, query]);

  const title = source === 'http' ? 'HTTP / Uvicorn' : scope.kind === 'all' ? 'ROS / All' : `ROS / ${scope.path}`;

  const hasEntries = visible.length > 0;
  useLayoutEffect(() => {
    if (!stream.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(stream.current);
    return () => observer.disconnect();
  }, [hasEntries]);

  useLayoutEffect(() => {
    if (stream.current && following) stream.current.scrollTop = stream.current.scrollHeight;
  }, [visible, following, width]);

  function switchPause() {
    if (frozen) setFollowing(true);
    setFrozen(frozen ? null : records);
  }

  async function confirm() {
    setClearing(true);
    setError('');
    try {
      await clear();
    } catch {
      setError('Could not clear the log buffer.');
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  }

  const canClear = !frozen && (status === 'Live' || status === 'ROS unavailable' || status === 'Sample data')
    && records.some((record) => matchesScope(record.name, scope));

  return (
    <Panel title={title} className={styles.pane} aria-label="Log stream">
      <div className={styles.toolbar}>
        <Button type="button" aria-controls="log-sources" aria-expanded={sourcesOpen} onClick={toggleSources}>
          {sourcesOpen ? 'Hide sources' : 'Show sources'}
        </Button>
        <label>Minimum level <select value={level} onChange={(event) => setLevel(Number(event.target.value))}>
          {levels.map((value) => <option key={value} value={value}>{levelLabel(source, value)}+</option>)}
        </select></label>
        <label className={styles.search}>Filter <input type="search" placeholder="Logger or message" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <Button type="button" onClick={switchPause}>{frozen ? 'Resume' : 'Pause'}</Button>
        <Button type="button" disabled={!visible.length} onClick={() => saveVisible(source, visible)}>Save</Button>
        <Button type="button" variant="ghost" disabled={!canClear} onClick={() => { setError(''); setConfirmClear(true); }}>Clear buffer</Button>
      </div>
      <div className={styles.status}>
        <span role="status">{frozen && 'Paused · '}{status}{incoming > 0 && ` · ${incoming} new`}</span>
        <span>{visible.length} {visible.length === 1 ? 'line' : 'lines'}</span>
      </div>
      {error && <p className={styles.status} role="alert">{error}</p>}
      {hasEntries ? (
        <ol className={styles.stream} ref={stream} tabIndex={0} aria-label="Log entries" onScroll={({ currentTarget }) => {
          setFollowing(currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 32);
        }}>
          {visible.map((record) => {
            const { seq, stamp, level, name, message } = record;
            return (
              <li key={seq}>
                <time dateTime={stamp} title={stamp}>{clock.format(new Date(stamp))}</time>
                <span className={styles.level} data-level={level}>{levelLabel(source, level)}</span>
                <span className={styles.logger}>{name}</span>
                <LogMessage text={message} width={width} />
                {navigator.clipboard && <button type="button" className={styles.copy} aria-label="Copy log entry" tabIndex={-1}
                  onClick={() => navigator.clipboard.writeText(formatLine(source, record))
                    .then(() => setError(''), () => setError('Could not copy log entry.'))}>
                  <Copy size={13} />
                </button>}
              </li>
            );
          })}
        </ol>
      ) : <p className={styles.empty}>{selectedRecords.length ? 'No log lines match the current filters.' : 'No log lines received.'}</p>}
      {hasEntries && !following && <button type="button" className={styles.latest} onClick={() => setFollowing(true)}>
        <ArrowDown size={14} />Jump to latest
      </button>}
      {confirmClear && <ConfirmationPanel
        title={`Clear all buffered entries for ${title}${scope.kind === 'namespace' ? ' and its descendants' : ''}?`}
        label="Clear buffer"
        danger
        disabled={clearing}
        onCancel={() => { if (!clearing) setConfirmClear(false); }}
        onConfirm={() => void confirm()}
      />}
    </Panel>
  );
}

const live = import.meta.env.VITE_NEXUS_DATA_SOURCE === 'live';

export function LogsPage() {
  const [source, setSource] = useState<LogSource>('ros');
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [rosScope, setRosScope] = useState<LogScope>(allLogs);
  const [level, setLevel] = useState(20);
  const [query, setQuery] = useState('');
  const [lastRosRecords, setLastRosRecords] = useState<LogRecord[]>([]);
  const [demo, setDemo] = useState(demoLogs);
  const stream = useLogStream(source, live);
  const records = live ? stream.records : demo[source];
  const scope = source === 'ros' ? rosScope : allLogs;
  const rosRecords = source === 'ros' && (!live || stream.status !== 'Connecting…') ? records : lastRosRecords;

  function selectRos(scope: LogScope) {
    setSource('ros');
    setRosScope(scope);
  }

  async function clear() {
    if (!live) {
      setDemo((current) => ({ ...current, [source]: current[source].filter((record) => !matchesScope(record.name, scope)) }));
      return;
    }
    const response = await fetch(`/api/logs/${source}/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(scope),
    });
    if (!response.ok) throw new Error('Clear failed');
  }

  return (
    <div className={styles.layout}>
      <LogSources hidden={!sourcesOpen} records={rosRecords} selected={source === 'ros' ? rosScope : null} onSelect={selectRos} onHttp={() => {
        if (source === 'ros') setLastRosRecords(rosRecords);
        setSource('http');
      }} />
      <LogPane key={source} sourcesOpen={sourcesOpen} toggleSources={() => setSourcesOpen(!sourcesOpen)} level={level} setLevel={setLevel} query={query} setQuery={setQuery} source={source} scope={scope} records={records} status={live ? stream.status : 'Sample data'} clear={clear} />
    </div>
  );
}
