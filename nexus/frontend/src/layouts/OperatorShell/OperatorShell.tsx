import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronRight, Cpu, Map, Menu, Orbit, Rocket, Wifi, WifiLow, WifiOff } from 'lucide-react';
import { matchPath, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAppDataService, useAppSnapshot } from '../../app/appDataContext';
import { useRoverSnapshot, useSafetyState } from '../../hooks';
import { DriveControlPanel } from '../../features/drive-control/DriveDock';
import { ControlFocusProvider } from '../../features/operator-input/ControlFocusProvider';
import { OperatorInputCoordinator } from '../../features/operator-input/OperatorInputCoordinator';
import { RoverPage } from '../../pages/RoverPage/RoverPage';
import { COMMISSIONING_PATH, systemsTools } from '../../pages/SystemsPage/tools';
import styles from './OperatorShell.module.css';

const ROVER_PATH = '/rover';

function BatteryMark({ percentage }: { percentage: number | null }) {
  const known = percentage != null && Number.isFinite(percentage);
  const value = known ? Math.max(0, Math.min(100, percentage)) : 0;
  const tone = !known ? styles.batteryUnknown : value <= 20 ? styles.batteryLow : value <= 45 ? styles.batteryMid : '';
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
];

export function OperatorShell() {
  const safety = useSafetyState();
  const battery = useRoverSnapshot().battery.percentage;
  const service = useAppDataService();
  const { connection, control } = useAppSnapshot();
  const holdingControl = control?.role === 'holder' && safety.whsOnline && !connection.stale;
  const onRover = useMatch(ROVER_PATH) !== null;
  const { pathname } = useLocation();
  const onSystems = matchPath({ path: '/systems', end: false }, pathname) !== null;
  const systemsTool = systemsTools.find(({ path }) => matchPath(path, pathname));
  const pageName = systemsTool?.label ?? (onSystems ? 'Systems' : navItems.find(({ to }) => to === pathname)?.label ?? 'Rover');
  const onCommissioning = systemsTool?.path === COMMISSIONING_PATH;
  const [navigation, setNavigation] = useState<'closed' | 'main' | 'hover' | 'systems'>('closed');
  const menuButton = useRef<HTMLButtonElement>(null);
  const systemsButton = useRef<HTMLButtonElement>(null);
  const navOpen = navigation !== 'closed';
  const systemsOpen = navigation === 'systems' || navigation === 'hover';
  useEffect(() => {
    setNavigation('closed');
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
          <header className={`${styles.topbar} ${onCommissioning ? styles.commissioningTopbar : ''} ${safety.whsOnline && safety.drivestop ? styles.drivestopActive : ''} ${holdingControl ? styles.controlHeld : ''}`}>
            <div className={styles.leading}>
              <button ref={menuButton} type="button" className={styles.menuButton} aria-expanded={navOpen} aria-label="Show navigation" onClick={() => setNavigation(navOpen ? 'closed' : 'main')}>
                <Menu size={22} strokeWidth={1.8} />
              </button>
              {systemsTool ? <h1 className={styles.pageName}>{pageName}</h1> : <span className={styles.pageName}>{pageName}</span>}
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

          {navOpen && <button type="button" className={styles.backdrop} aria-label="Hide navigation" tabIndex={-1} onClick={() => setNavigation('closed')} />}
          {navOpen && (
            <nav className={styles.nav} aria-label="Primary navigation" onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              setNavigation(systemsOpen ? 'main' : 'closed');
              (systemsOpen ? systemsButton : menuButton).current?.focus();
            }}>
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`} onClick={() => setNavigation('closed')}>
                  <Icon size={20} strokeWidth={1.8} /><span>{label}</span>
                </NavLink>
              ))}
              <div
                onPointerEnter={event => {
                  if (event.pointerType === 'mouse' && !systemsOpen) setNavigation('hover');
                }}
                onPointerLeave={event => {
                  if (navigation === 'hover' && !event.currentTarget.contains(document.activeElement)) setNavigation('main');
                }}
              >
                <button ref={systemsButton} type="button" aria-expanded={systemsOpen} aria-controls="systems-menu"
                  className={`${styles.navItem} ${styles.systemsButton} ${onSystems || systemsOpen ? styles.active : ''}`}
                  onClick={() => setNavigation(navigation === 'systems' ? 'main' : 'systems')}>
                  <Cpu size={20} strokeWidth={1.8} aria-hidden="true" />
                  <span>Systems</span>
                  <ChevronRight size={11} className={styles.chevron} aria-hidden="true" />
                </button>
                <div id="systems-menu" className={styles.systemsMenu} role="group" aria-label="Systems tools" hidden={!systemsOpen}>
                  {systemsTools.map(({ path, label, icon: Icon }) => (
                    <NavLink key={path} to={path} end className={styles.systemsItem} onClick={() => {
                      setNavigation('closed');
                      menuButton.current?.focus();
                    }}>
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      {label}
                    </NavLink>
                  ))}
                </div>
              </div>
            </nav>
          )}

          <main className={styles.content}>
            {/* Kept mounted so the 3D renderer and camera feeds survive route changes. */}
            <div className={styles.persistentPage} hidden={!onRover}><RoverPage>{onRover && <DriveControlPanel />}</RoverPage></div>
            <Outlet />
          </main>
        </div>
      </OperatorInputCoordinator>
    </ControlFocusProvider>
  );
}
