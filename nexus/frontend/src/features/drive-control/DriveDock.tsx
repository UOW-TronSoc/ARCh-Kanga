import { InlineConfirmation } from '../../components/ui/InlineConfirmation';
import { useEffect, useState } from 'react';
import { ChevronDown, Gamepad2, Keyboard, LockKeyhole, ShieldAlert, Unplug } from 'lucide-react';
import { useAppDataService, useAppSnapshot } from '../../app/appDataContext';
import { useDriveControls, useSafetyControls } from '../../hooks';
import { useOperatorInput } from '../operator-input/useOperatorInput';
import { mappingDisplayLabel } from '../operator-input/gamepad';
import { canReleaseDrivestop, drivestopPresentation } from './drivestopPresentation';
import styles from './DriveDock.module.css';

const NORMAL_MAX = 100;

function DriveAction({ release = false, onConfirm }: { release?: boolean; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const action = release ? 'Release drivestop' : 'Take control';

  useEffect(() => {
    if (!release || !confirming) return;
    const cancel = () => setConfirming(false);
    window.addEventListener('nexus:assert-drivestop', cancel);
    return () => window.removeEventListener('nexus:assert-drivestop', cancel);
  }, [release, confirming]);

  return (
    <div className={styles.actionRow}>
      <button type="button" aria-label={action} className={release ? styles.dangerButton : undefined}
        onClick={() => setConfirming(true)}>
        {release ? 'Drivestop: Asserted' : action}
      </button>
      {confirming && (
        <InlineConfirmation title={action + '?'} label={release ? 'Release' : action} danger={release}
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); onConfirm(); }} />
      )}
    </div>
  );
}

export function DriveControlPanel() {
  const drive = useDriveControls();
  const safety = useSafetyControls();
  const service = useAppDataService();
  const control = useAppSnapshot().control;
  const { gamepad } = useOperatorInput();
  const [overdrive, setOverdrive] = useState(drive.speedLimitPercent > NORMAL_MAX);
  const maximum = drive.maxSpeedPercent ?? NORMAL_MAX;
  const sliderMax = overdrive ? maximum : NORMAL_MAX;
  const criticalFault = safety.faults.some((fault) => fault.severity === 'critical');
  const inputBlocked = safety.drivestop || !safety.whsOnline || criticalFault;
  const holder = !control || control.role === 'holder';
  const stopState = drivestopPresentation(safety.drivestop, safety.whsOnline);
  const releaseAllowed = canReleaseDrivestop(stopState, holder);
  const feedbackReady = safety.whsOnline && safety.drivestop === false && safety.closedLoop !== null;
  const modeAllowed = holder && safety.whsOnline && safety.closedLoop !== null;
  return (
    <details className={`${styles.card} ${control?.role === 'holder' ? styles.holding : ''}`} open>
      <summary aria-label="Drive command controls">
        <div><ShieldAlert size={16} /><span><b>Drive</b><small>Operator control</small></span></div>
        <span className={styles.link}><i className={safety.whsOnline ? styles.online : styles.danger} />WHS {safety.whsOnline ? 'online' : 'offline'}</span>
        <ChevronDown size={16} />
      </summary>

      <div className={styles.actions}>
        <button className={drive.inputArmed ? styles.enabled : styles.muted} disabled={!drive.inputArmed && (!holder || inputBlocked || !feedbackReady)} onClick={drive.toggleInputArm}>
          {inputBlocked && <LockKeyhole size={14} />}Drive input: {drive.inputArmed ? 'Enabled' : 'Disabled'}
        </button>

        <div className={styles.speed}>
          <label htmlFor="speed-limit">Max Speed</label>
          <b className={styles.speedValue}>{drive.speedLimitPercent}%</b>
          <span className={styles.overdriveLabel}>Overdrive</span>
          <input id="speed-limit" aria-label="Speed limit" type="range" min="0" max={sliderMax}
            aria-valuetext={`${drive.speedLimitPercent}%`}
            step={1} value={drive.speedLimitPercent}
            onChange={(event) => drive.setSpeedLimit(Number(event.target.value))} />
          <input className={styles.overdriveCheck} type="checkbox" aria-label="Overdrive" disabled={maximum <= NORMAL_MAX} checked={overdrive && maximum > NORMAL_MAX} onChange={(event) => {
            if (!event.target.checked && drive.speedLimitPercent > NORMAL_MAX) {
              drive.setSpeedLimit(NORMAL_MAX);
            }
            setOverdrive(event.target.checked);
          }} />
        </div>

        {releaseAllowed ? <DriveAction release onConfirm={safety.releaseDrivestop} /> : (
          <button className={stopState === 'Asserted' ? styles.dangerButton : styles.safe}
            disabled={stopState === 'Asserted'} onClick={safety.assertDrivestop} aria-label="Assert stop">
            Drivestop: {stopState}
          </button>
        )}
        {control?.role === 'observer' && <DriveAction onConfirm={() => service.takeControl()} />}
        {control?.notice && <p>{control.notice}</p>}
        {control?.error && <p role="alert">{control.error}</p>}
        {control && <button type="button" disabled={!holder} onClick={() => service.clearErrors()}>Clear errors</button>}
        <button className={safety.closedLoop ? styles.enabled : styles.idle} disabled={!modeAllowed || Boolean(safety.drivestop)} onClick={safety.toggleClosedLoop} aria-label="Toggle closed-loop drive">
          ODrive state: {safety.closedLoop === true ? 'Closed loop' : safety.closedLoop === false ? 'Idle' : '—'}
        </button>
      </div>

      <div className={styles.device} aria-live="polite">
        <span>Detected gamepad</span>
        <div>
          {gamepad ? <Gamepad2 size={15} /> : <Unplug size={15} />}
          {gamepad ? (
            <span className={styles.deviceDetail}>
              <b>{gamepad.name}</b>
              <small>{mappingDisplayLabel(gamepad.mapping)}</small>
            </span>
          ) : (
            <span className={styles.deviceDetail}>
              <b>No gamepad detected</b>
              <small className={styles.keyboardHint}><Keyboard size={12} /> Keyboard available</small>
            </span>
          )}
        </div>
      </div>

    </details>
  );
}
