import { Button } from '../../components/ui/Button';
import { ConfirmationPanel } from '../../components/ui/ConfirmationPanel';
import { Panel } from '../../components/ui/Panel';
import { StatusChip } from '../../components/ui/StatusChip';
import { jobState, type Job, type JobAction } from './commissioningApi';
import styles from './CommissioningPage.module.css';

export function JobProgress({ job, busy, error, onAction }: {
  job: Job;
  busy: boolean;
  error: string;
  onAction: (action: JobAction) => void;
}) {
  const current = job.items[job.active_index];
  const calibrating = job.operation === 'calibrate';
  const confirming = job.state === 'awaiting_confirmation';
  const failed = job.state === 'failed';

  return (
    <Panel title={calibrating ? 'Calibration progress' : 'Motor save progress'}
      action={<StatusChip tone={failed ? 'danger' : 'neutral'}>{jobState[job.state]}</StatusChip>}>
      <div className={styles.body}>
        <ul className={styles.progress} aria-label="Motor progress" aria-live="polite">
          {job.items.map((item) => (
            <li key={item.motor_id}>
              <div><strong>{item.label}</strong>{item.message && <small>{item.message}</small>}</div>
              <span>{jobState[item.state]}</span>
            </li>
          ))}
        </ul>
        {error && !confirming && <p className={styles.error} role="alert">{error}</p>}
        {failed && <>
          {calibrating && <p>Retrying requires a fresh free-to-spin confirmation.</p>}
          <div className={styles.actions}>
            <Button disabled={busy} onClick={() => onAction('cancel')}>Cancel job</Button>
            {!calibrating && job.items.length > 1 &&
              <Button disabled={busy} onClick={() => onAction('skip')}>Skip motor</Button>}
            <Button disabled={busy} onClick={() => onAction('retry')}>Retry {calibrating ? 'calibration' : 'save'}</Button>
          </div>
        </>}
        {confirming && <ConfirmationPanel
          key={job.updated_at}
          title={`Is ${current.label} free to spin?`}
          description="Confirm this wheel is off the ground and clear of people and equipment. Drivestop is released during calibration."
          label="Confirm and calibrate"
          danger
          disabled={busy}
          error={error}
          onCancel={() => onAction('cancel')}
          onConfirm={() => onAction('confirm')}
        />}
      </div>
    </Panel>
  );
}
