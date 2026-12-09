import { useEffect, useState } from 'react';
import { Camera, Cpu, Map, Menu, Orbit, Rocket, Wifi, WifiLow, WifiOff } from 'lucide-react';
import { NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAppDataService, useAppSnapshot } from '../../app/appDataContext';
import { useConnectionState, useRoverSnapshot, useSafetyState } from '../../hooks';
import { DriveControlPanel } from '../../features/drive-control/DriveDock';
import { ControlFocusProvider } from '../../features/operator-input/ControlFocusProvider';
import { OperatorInputCoordinator } from '../../features/operator-input/OperatorInputCoordinator';
import { RoverPage } from '../../pages/RoverPage/RoverPage';
import styles from './OperatorShell.module.css';

const ROVER_PATH = '/rover';

function BatteryMark({ percentage }: { percentage: number | null }) {
  const known = percentage != null && Number.isFinite(percentage);
  const value = known ? Math.max(0, Math.min(100, percentage)) : 0;
  const tone = !known ? styles.batteryUnknown : value <= 20 ? styles.batteryLow : value <= 45 ? styles.batteryMid : styles.batteryOk;
  return (
    <span className={`${styles.battery} ${tone}`} title="Battery" role="img" aria-label={known ? `Battery ${Math.round(value)} percent` : 'Battery unknown'}>
      <svg viewBox="0 0 48 22" aria-hidden="true">
        <rect className={styles.batteryFill} x="2.2" y="2.2" width={Math.max(0, 37.6 * value / 100)} height="17.6" rx="1.4" />
        <rect x="1" y="1" width="40" height="20" rx="3.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M43 7.2h2.2a1.4 1.4 0 0 1 1.4 1.4v4.8a1.4 1.4 0 0 1-1.4 1.4H43" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span>{known ? Math.round(value) : '—'}</span>
    </span>
  );
}

const navItems = [
  { to: ROVER_PATH, label: 'Rover', icon: Orbit },
  { to: '/launch', label: 'Launch', icon: Rocket },
  { to: '/cameras', label: 'Cameras', icon: Camera },
  { to: '/mapping', label: 'Mapping', icon: Map },
  { to: '/systems', label: 'Systems', icon: Cpu },
];

export function OperatorShell() {
  const safety = useSafetyState();
  const battery = useRoverSnapshot().battery.percentage;
  const connection = useConnectionState();
  const service = useAppDataService();
  const holdingControl = useAppSnapshot().control?.role === 'holder';
  const onRover = useMatch(ROVER_PATH) !== null;
  const { pathname } = useLocation();
  const pageName = navItems.find((item) => item.to === pathname)?.label ?? 'Rover';
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);
  useEffect(() => {
    const live = service as { start?: () => void; stop?: () => void };
    live.start?.();
    return () => live.stop?.();
  }, [service]);

  return (
    <ControlFocusProvider>
      <OperatorInputCoordinator>
        <div className={styles.shell}>
          <header className={`${styles.topbar} ${safety.drivestop ? styles.drivestopActive : ''} ${holdingControl ? styles.controlHeld : ''}`}>
            <div className={styles.leading}>
              <button type="button" className={styles.menuButton} aria-expanded={navOpen} aria-label="Show navigation" onClick={() => setNavOpen((open) => !open)}>
                <Menu size={22} strokeWidth={1.8} />
              </button>
              <span className={styles.pageName}>{pageName}</span>
              <div className={styles.brand}>
                <span className={styles.mark}><img src="https://framerusercontent.com/images/E6L6SZoGo2lOuwrHJT8fDQdAE.png?scale-down-to=512&amp;width=2160&amp;height=2160" alt="TronSoc" /></span>
                <span><strong>KANGA</strong><small>BASESTATION</small></span>
              </div>
            </div>
            <div className={styles.trailing}>
              <div className={styles.status} aria-label="Rover status">
                <BatteryMark percentage={battery} />
                <span
                  className={`${styles.link} ${connection.phase === 'connected' ? styles.linkStrong : connection.phase === 'disconnected' ? styles.linkWeak : styles.linkFair}`}
                  title="Connection strength"
                  role="img"
                  aria-label={connection.phase === 'connected' ? 'Strong link' : connection.phase === 'disconnected' ? 'No link' : 'Weak link'}
                >
                  {connection.phase === 'connected' ? <Wifi size={18} strokeWidth={1.8} /> : connection.phase === 'disconnected' ? <WifiOff size={18} strokeWidth={1.8} /> : <WifiLow size={18} strokeWidth={1.8} />}
                </span>
                <span className={styles.ping} title="Ping">{connection.latencyMs == null ? '—' : `${Math.round(connection.latencyMs)}ms`}</span>
              </div>
              <div className={styles.team}>UOW <b>TRONSOC</b></div>
            </div>
          </header>

          {navOpen && <button type="button" className={styles.backdrop} aria-label="Hide navigation" onClick={() => setNavOpen(false)} />}
          {navOpen && (
            <nav className={styles.nav} aria-label="Primary navigation">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`} onClick={() => setNavOpen(false)}>
                  <Icon size={20} strokeWidth={1.8} /><span>{label}</span>
                </NavLink>
              ))}
            </nav>
          )}

          {onRover && <DriveControlPanel />}
          <main className={styles.content}>
            {/* Kept mounted so the 3D renderer and camera feeds survive route changes. */}
            <div className={styles.persistentPage} hidden={!onRover}><RoverPage /></div>
            <Outlet />
          </main>
        </div>
      </OperatorInputCoordinator>
    </ControlFocusProvider>
  );
}