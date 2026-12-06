export type LogSource = 'ros' | 'http';

export interface LogRecord {
  seq: number;
  stamp: string;
  level: number;
  name: string;
  message: string;
}

export type LogScope = { kind: 'all' } | { kind: 'namespace' | 'logger'; path: string };

export interface LoggerBranch {
  label: string;
  path: string;
  logger: boolean;
  children: Map<string, LoggerBranch>;
}

function segments(name: string) {
  return name.split(/[/.]+/).map((part) => part.trim()).filter(Boolean);
}

export function matchesScope(name: string, scope: LogScope) {
  if (scope.kind === 'all') return true;
  const path = segments(name).join('.');
  return path === scope.path || (scope.kind === 'namespace' && path.startsWith(`${scope.path}.`));
}

export function buildLoggerTree(records: LogRecord[]) {
  const root = new Map<string, LoggerBranch>();
  for (const name of new Set(records.map((record) => record.name))) {
    const parts = segments(name);
    let children = root;
    for (const [index, label] of parts.entries()) {
      let branch = children.get(label);
      if (!branch) {
        branch = { label, path: parts.slice(0, index + 1).join('.'), logger: false, children: new Map() };
        children.set(label, branch);
      }
      if (index === parts.length - 1) branch.logger = true;
      children = branch.children;
    }
  }
  return root;
}

const rosLevels = ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'];
const httpLevels = ['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'];

export function levelLabel(source: LogSource, level: number) {
  const index = Math.max(0, Math.min(4, Math.floor(level / 10) - 1));
  return (source === 'ros' ? rosLevels : httpLevels)[index];
}

export const demoLogs: Record<LogSource, LogRecord[]> = {
  ros: [
    { seq: 1, stamp: '2026-01-01T10:42:08Z', level: 20, name: 'launch_agent', message: 'Starting Core Simulation' },
    { seq: 2, stamp: '2026-01-01T10:42:09Z', level: 30, name: 'core.sim', message: 'Waiting for the simulation clock' },
    { seq: 3, stamp: '2026-01-01T10:42:11Z', level: 20, name: '/core/sim/clock', message: 'Simulation clock available' },
    { seq: 4, stamp: '2026-01-01T10:42:12Z', level: 30, name: 'core.wheel_fl.can_node', message: 'Waiting for the first motor status sample' },
  ],
  http: [
    { seq: 1, stamp: '2026-01-01T10:42:07Z', level: 20, name: 'uvicorn.error', message: 'Application startup complete.' },
    { seq: 2, stamp: '2026-01-01T10:42:08Z', level: 20, name: 'uvicorn.access', message: 'GET /api/systems HTTP/1.1 200 OK' },
  ],
};
