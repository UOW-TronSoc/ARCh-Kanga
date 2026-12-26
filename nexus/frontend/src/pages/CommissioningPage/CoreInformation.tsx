import { Panel } from '../../components/ui/Panel';
import type { ConfigDocument } from './commissioningApi';
import styles from './CommissioningPage.module.css';

export function CoreInformation({ info }: { info: NonNullable<ConfigDocument['core_info']> }) {
  return (
    <Panel title="Calculated limits" aria-label="Calculated limits"
      action={<span className={styles.meta}>Saved settings</span>}>
      <dl className={styles.info}>
        <div><dt>Overdrive ceiling</dt><dd>{info.max_percent}%</dd></div>
        <div><dt>Wheel speed</dt><dd>{+info.wheel_rpm.toFixed(3)} RPM</dd></div>
        <div><dt>Wheel acceleration</dt><dd>{info.wheel_acceleration_rad_s2.toFixed(4)} rad/s²</dd></div>
        <div><dt>Forward</dt><dd>{info.forward_m_s.toFixed(4)} m/s</dd></div>
        <div><dt>Lateral</dt><dd>{info.lateral_m_s.toFixed(4)} m/s</dd></div>
        <div><dt>Yaw</dt><dd>{info.yaw_rad_s.toFixed(4)} rad/s</dd></div>
      </dl>
    </Panel>
  );
}
