import { Panel } from '../../components/ui/Panel';
import type { ConfigDocument } from './commissioningApi';
import styles from './CommissioningPage.module.css';

type Limits = NonNullable<ConfigDocument['core_info']>;
const rows = [
  ['Overdrive ceiling', 'max_percent', '%', 0],
  ['Wheel speed', 'wheel_rpm', ' RPM', 3],
  ['Wheel acceleration', 'wheel_acceleration_rad_s2', ' rad/s²', 4],
  ['Forward', 'forward_m_s', ' m/s', 4],
  ['Lateral', 'lateral_m_s', ' m/s', 4],
  ['Yaw', 'yaw_rad_s', ' rad/s', 4],
] as const;

export function CoreInformation({ info, preview }: { info: Limits; preview?: Limits }) {
  return (
    <Panel title="Calculated limits" aria-label="Calculated limits"
      action={<span className={styles.meta}>{preview ? 'Saved → Preview' : 'Saved settings'}</span>}>
      <dl className={styles.info}>
        {rows.map(([label, key, unit, digits]) => {
          const saved = info[key].toFixed(digits);
          const next = preview?.[key].toFixed(digits);
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{next && saved !== next ? <><span>{saved} → </span>{next}</> : saved}{unit}</dd>
            </div>
          );
        })}
      </dl>
    </Panel>
  );
}
