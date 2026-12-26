import { useEffect, useRef, useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import { Link, useBlocker } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { ConfirmationPanel } from '../../components/ui/ConfirmationPanel';
import { Panel } from '../../components/ui/Panel';
import { ConfigEditor } from './ConfigEditor';
import { CoreInformation } from './CoreInformation';
import { JobProgress } from './JobProgress';
import { errorMessage, isActive, request, write, type ConfigDocument, type Job, type JobAction, type Operation, type Subsystem } from './commissioningApi';
import { useCommissioningJob } from './useCommissioningJob';
import styles from './CommissioningPage.module.css';

const restartKey = 'nexus.coreSettingsChangedAt';
const live = import.meta.env.VITE_NEXUS_DATA_SOURCE === 'live';
const tabs = { motor: 'Individual motor', shared: 'Shared settings', limits: 'Core settings' };
interface LaunchStatus { id: string; state: string; started_at: string | null }
type Tab = keyof typeof tabs;

type Limits = NonNullable<ConfigDocument['core_info']>;
type Preview = { path: string; draft: string; limits?: Limits; error?: string };

function useCorePreview(path: string, draft?: string) {
  const [result, setResult] = useState<Preview>();
  useEffect(() => {
    if (draft === undefined) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const limits = await write<Limits>(path + '/preview', 'POST', { content: draft }, controller.signal);
        if (!controller.signal.aborted) setResult({ path, draft, limits });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ path, draft, error: errorMessage(error) });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [path, draft]);
  return result?.path === path && result.draft === draft ? result : undefined;
}

export function CommissioningPage() {
  const [catalog, setCatalog] = useState<Subsystem[]>([]);
  const [systemId, setSystemId] = useState('core');
  const [motorId, setMotorId] = useState('fl');
  const [tab, setTab] = useState<Tab>('motor');
  const [reload, setReload] = useState(0);
  const [documents, setDocuments] = useState<Record<string, ConfigDocument>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [changedAt, setChangedAt] = useState(() => Number(sessionStorage.getItem(restartKey)));
  const [runningBeforeSave, setRunningBeforeSave] = useState(false);
  const restartReminder = changedAt > 0 && (!live || runningBeforeSave);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const { job, setJob, connected, connectionError } = useCommissioningJob(busy);
  const system = catalog.find(item => item.id === systemId);
  const motor = system?.motors.find(item => item.id === motorId);
  const scope = tab === 'motor' ? motorId : tab;
  const path = tab === 'limits' ? `/soft-limits/${systemId}` : `/configs/${systemId}/${scope}`;
  const doc = documents[path];
  const content = drafts[path] ?? doc?.content ?? '';
  const dirty = !!doc && content !== doc.content;
  const preview = useCorePreview(path, tab === 'limits' && dirty ? content : undefined);
  const unsaved = Object.keys(drafts).some(key => drafts[key] !== documents[key]?.content);
  const active = isActive(job);
  const locked = busy || active;
  const blocker = useBlocker(unsaved || busy);

  useEffect(() => {
    if (!live || !changedAt) return;
    const controller = new AbortController();
    let timer: number;
    async function checkCore() {
      try {
        const response = await fetch('/api/systems', { signal: controller.signal });
        if (!response.ok) throw new Error();
        const { systems }: { systems: LaunchStatus[] } = await response.json();
        if (controller.signal.aborted) return;
        const running = systems.filter(system =>
          ['core', 'core_sim'].includes(system.id) && system.state === 'RUNNING');
        const starts = running.map(system => Date.parse(system.started_at ?? ''));
        const required = starts.some(start => start < changedAt);
        setRunningBeforeSave(required);
        if (starts.length && starts.every(start => start >= changedAt)) {
          sessionStorage.removeItem(restartKey);
          setChangedAt(0);
          return;
        }
      } catch {
        if (!controller.signal.aborted) setRunningBeforeSave(false);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(checkCore, 5000);
    }
    void checkCore();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [changedAt]);

  useEffect(() => {
    const controller = new AbortController();
    request<{ subsystems: Subsystem[] }>('/catalog', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setCatalog(data.subsystems); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!system?.available) return;
    const controller = new AbortController();
    setLoadError('');
    const paths = [`/soft-limits/${system.id}`, ...['shared', ...system.motors.map(m => m.id)]
      .map(id => `/configs/${system.id}/${id}`)];
    Promise.all(paths.map(async key => [key, await request<ConfigDocument>(key, { signal: controller.signal })] as const))
      .then(entries => { if (!controller.signal.aborted) setDocuments(Object.fromEntries(entries)); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); });
    return () => controller.abort();
  }, [system]);

  useEffect(() => {
    if (!unsaved && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, busy]);

  function clearFeedback() { setActionError(''); setNotice(''); }
  function edit(value: string) {
    clearFeedback();
    setDrafts(previous => ({ ...previous, [path]: value }));
  }
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    clearFeedback();
    try { await action(); }
    catch (error) { setActionError(errorMessage(error)); }
    finally { pending.current = false; setBusy(false); }
  }
  function saveFile() {
    void run(async () => {
      const saved = await write<ConfigDocument>(path, 'PUT', { revision: doc.revision, content });
      setDocuments(previous => ({ ...previous, [path]: saved }));
      setDrafts(previous => ({ ...previous, [path]: saved.content }));
      if (saved.settings_changed_at_ms) {
        setChangedAt(saved.settings_changed_at_ms);
        sessionStorage.setItem(restartKey, String(saved.settings_changed_at_ms));
      }
    });
  }
  function start(operation: Operation, all: boolean) {
    if (!system || !motor) return;
    void run(async () => setJob(await write<Job>('/jobs', 'POST', {
      subsystem: system.id, operation, motor_ids: all ? system.motors.map(m => m.id) : [motor.id],
    })));
  }
  function update(action: JobAction) {
    if (!job) return;
    void run(async () => setJob(await write<Job>(`/jobs/${job.id}/${action}`, 'POST',
      action === 'confirm' ? { updated_at: job.updated_at } : undefined)));
  }
  const actionsDisabled = locked || !connected || !doc || unsaved || !!loadError;
  const filename = tab === 'limits' ? system?.limits_filename ?? 'Core limits' :
    tab === 'shared' ? 'shared_motor_config.py' : `wheel_${motorId}_motor_config.py`;

  return <div className={styles.page}>
    <div className={styles.selection}>
      <label>Subsystem<select value={systemId} disabled={locked || !catalog.length}
        onChange={e => { setSystemId(e.target.value); clearFeedback(); }}>
        {catalog.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select></label>
      {system?.available && <label>Motor<select value={motorId} disabled={locked}
        onChange={e => { setMotorId(e.target.value); clearFeedback(); }}>
        {system.motors.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select></label>}
    </div>
    {loadError && <div role="alert" className={styles.error}>{loadError} <Button onClick={() => {
      setLoadError(''); setReload(n => n + 1);
    }}>Retry loading</Button></div>}
    {!system && !loadError && <p role="status">Loading commissioning…</p>}
    {connectionError && <p role="alert" className={styles.error}>{connectionError} · Reconnecting…</p>}
    {system && !system.available && <p>{system.label} commissioning is unavailable. {system.description}</p>}
    {system?.available && <div className={styles.columns}>
      <Panel className={styles.configuration} title="Configuration" action={<span role="status" className={styles.meta}>{!doc ? (loadError ? 'Unavailable' : 'Loading') : dirty ? 'Unsaved' : 'Saved'}</span>}>
        <div className={styles.body}>
          <div className={styles.tabs} role="group" aria-label="Configuration scope">
            {(Object.keys(tabs) as Tab[]).map(id => <button key={id} aria-pressed={id === tab}
              disabled={busy} onClick={() => { setTab(id); clearFeedback(); }}>{tabs[id]}</button>)}
          </div>
          <label className={styles.file}>{filename}
            <ConfigEditor key={path} language={tab === 'limits' ? 'yaml' : 'python'}
              aria-label={tabs[tab] + ' configuration'} value={content} disabled={!doc || locked}
              original={doc?.content ?? ''} error={actionError || preview?.error}
              onEdit={edit} onSave={saveFile} spellCheck={false} autoCapitalize="off" />
          </label>
          {restartReminder && (
            <div className={styles.restart}>
              <RotateCw size={18} aria-hidden="true" />
              <div role="status">
                <strong>Core restart required</strong>
                <span>Restart Core to apply saved settings, then re-arm drive input.</span>
              </div>
              {live && <Link to="/launch">Open Launch</Link>}
              <button type="button" aria-label="Dismiss restart reminder" title="Dismiss reminder"
                onClick={() => {
                  setChangedAt(0);
                  sessionStorage.removeItem(restartKey);
                }}><X size={16} /></button>
            </div>
          )}
          <div className={styles.actions}>
            <Button disabled={!doc || locked} onClick={() => { edit(doc.default_content); setNotice('Save to apply defaults.'); }}>Restore defaults</Button>
            <Button disabled={!dirty || locked} onClick={() => edit(doc.content)}>Reset</Button>
            <Button variant="primary" disabled={!dirty || locked} onClick={saveFile}>Save file</Button>
          </div>
          {notice && <p role="status">{notice}</p>}
          {actionError && !active && <div className={styles.error} role="alert">{actionError}
            {dirty && <Button disabled={busy} onClick={() => {
              if (!window.confirm('Discard this draft and reload the saved file?')) return;
              void run(async () => {
                const saved = await request<ConfigDocument>(path);
                setDocuments(prev => ({ ...prev, [path]: saved }));
                setDrafts(prev => ({ ...prev, [path]: saved.content }));
              });
            }}>Reload file</Button>}
          </div>}
        </div>
      </Panel>
      <div className={styles.side}>
        <Panel title="Motor operations" action={<code>{system.can_interface}</code>}>
          <div className={styles.body}>
            <h3>{motor?.label}</h3>
            <p>/{motor?.namespace} · Node {motor?.node_id}<br/>{system.drivetrain_profile}</p>
            <div className={styles.actions}>
              <Button disabled={actionsDisabled} onClick={() => start('save', false)}>Save motor</Button>
              <Button disabled={actionsDisabled} onClick={() => start('calibrate', false)}>Calibrate motor</Button>
            </div>
            <hr/><h3>All {system.motors.length} motors</h3>
            <div className={styles.actions}>
              <Button disabled={actionsDisabled} onClick={() => start('save', true)}>Save all</Button>
              <Button disabled={actionsDisabled} onClick={() => start('calibrate', true)}>Calibrate all</Button>
            </div>
            <p>{unsaved ? 'Save or reset all edits to enable motor controls.' :
              'Assert drivestop first. Each operation releases it, then reasserts it.'}</p>
          </div>
        </Panel>
        {tab === 'limits' && doc?.core_info && <CoreInformation info={doc.core_info} preview={preview?.limits} />}
        {preview?.error && !actionError && <div className={styles.error}>{preview.error}</div>}
        {job && <JobProgress job={job} busy={busy} error={active ? actionError || connectionError : ''} onAction={update}/>}
      </div>
    </div>}
    {!system?.available && job && <JobProgress job={job} busy={busy} error={actionError || connectionError} onAction={update}/>}
    {blocker.state === 'blocked' && <ConfirmationPanel title="Leave commissioning?"
      description={busy ? 'A request is still in progress.' : 'Leaving discards unsaved file edits.'}
      label="Leave page" onCancel={blocker.reset} onConfirm={blocker.proceed}/>}
  </div>;
}
