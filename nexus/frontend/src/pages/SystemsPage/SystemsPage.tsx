import { Link, matchPath, Outlet, useLocation } from 'react-router-dom';
import { Panel } from '../../components/ui/Panel';
import backdrop from '../../components/ui/OperatorBackdrop.module.css';
import styles from './SystemsPage.module.css';
import { COMMISSIONING_PATH, LOGS_PATH, systemsTools } from './tools';

const motors = ['Front left', 'Back left', 'Back right', 'Front right'];

export function SystemsPage() {
  const { pathname } = useLocation();
  const tool = systemsTools.find(({ path }) => matchPath(path, pathname));
  const onLogs = tool?.path === LOGS_PATH;
  const onCommissioning = tool?.path === COMMISSIONING_PATH;
  const layout = onLogs ? styles.fullPage : onCommissioning ? styles.commissioning : '';
  const preview = import.meta.env.VITE_NEXUS_DATA_SOURCE !== 'live';

  return (
    <div className={`${styles.page} ${backdrop.background} ${layout}`}>
      <div className={backdrop.grid} aria-hidden="true" />
      <div className={styles.workspace}>
        {!tool && <header className={styles.heading}><h1>Systems engineering</h1></header>}
        {onCommissioning && preview && <p className={styles.previewNote}>
          {import.meta.env.VITE_COMMISSIONING_DEMO === '1'
            ? 'Simulated motors · Temporary configuration files'
            : 'UI preview · Sample data only'}
        </p>}
        <Outlet />
      </div>
    </div>
  );
}

export function SystemsChooser() {
  return (
    <nav className={styles.choices} aria-label="Systems tools">
      {systemsTools.map(({ path, label, icon: Icon }) => (
        <Link key={path} to={path} className={styles.choice}>
          <Icon size={19} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function CommissioningPreview() {
  return (
    <Panel title="Core drivetrain" aria-label="Core drivetrain">
      <p className={styles.previewHelp}>For the interactive offline workspace, run <code>npm run demo:commissioning</code> from nexus/frontend.</p>
      <ul className={styles.motors}>
        {motors.map((motor) => (
          <li key={motor}>
            <span>{motor}</span>
            <span className={styles.motorStatus}>Calibration pending</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
