import { ChevronRight } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Panel } from '../../components/ui/Panel';
import { buildLoggerTree, type LoggerBranch, type LogRecord, type LogScope } from './logRecords';
import styles from './LogsPage.module.css';

interface Props {
  hidden: boolean;
  records: LogRecord[];
  selected: LogScope | null;
  onSelect: (scope: LogScope) => void;
  onHttp: () => void;
}

interface FolderProps {
  name: string;
  open: boolean;
  onToggle: () => void;
  label: ReactNode;
  children: ReactNode;
}

function Folder({ name, open, onToggle, label, children }: FolderProps) {
  const groupId = useId();
  return (
    <>
      <div className={styles.folderRow}>
        <button type="button" className={styles.folderToggle} aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
          aria-expanded={open} aria-controls={groupId} onClick={onToggle}>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
        {label}
      </div>
      <div id={groupId} className={styles.branch} hidden={!open}>{children}</div>
    </>
  );
}

export function LogSources({ hidden, records, selected, onSelect, onHttp }: Props) {
  const tree = useMemo(() => buildLoggerTree(records), [records]);
  // The empty path is the ROS root. Expansion survives collapsing an ancestor.
  const [expanded, setExpanded] = useState(() => new Set(['']));

  function toggle(path: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function selectButton(label: string, scope: LogScope) {
    const active = selected?.kind === scope.kind && (scope.kind === 'all' ||
      (selected.kind !== 'all' && selected.path === scope.path));
    return <button type="button" title={scope.kind === 'all' ? '/rosout' : scope.path}
      aria-pressed={active} onClick={() => onSelect(scope)}>{label}</button>;
  }

  function renderBranches(branches: Map<string, LoggerBranch>): ReactNode {
    return <ul className={styles.tree}>
      {[...branches.values()].sort((a, b) => a.label.localeCompare(b.label)).map(({ path, label, logger, children }) => {
        const exact = { kind: 'logger', path } as const;
        return <li key={path}>{children.size ? (
          <Folder name={path} open={expanded.has(path)} onToggle={() => toggle(path)}
            label={selectButton(label, { kind: 'namespace', path })}>
            {expanded.has(path) && <>
              {logger && selectButton(`${label} only`, exact)}
              {renderBranches(children)}
            </>}
          </Folder>
        ) : selectButton(label, exact)}</li>;
      })}
    </ul>;
  }

  return <Panel hidden={hidden} id="log-sources" title="Sources" className={styles.sources} aria-label="Log sources">
    <div className={styles.sourceList} tabIndex={0} role="group" aria-label="Source folders">
      <div>
        <Folder name="ROS" open={expanded.has('')} onToggle={() => toggle('')}
          label={selectButton('ROS /rosout', { kind: 'all' })}>
          {expanded.has('') && renderBranches(tree)}
        </Folder>
      </div>
      <button type="button" aria-pressed={selected === null} onClick={onHttp}>HTTP / Uvicorn</button>
    </div>
  </Panel>;
}
