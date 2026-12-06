import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronRight, Cpu, Map, Menu, Orbit, Rocket } from 'lucide-react';
import { matchPath, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useAppDataService, useAppSnapshot } from '../../app/appDataContext';
import { useSafetyState } from '../../hooks';
import { DriveControlPanel } from '../../features/drive-control/DriveDock';
import { ControlFocusProvider } from '../../features/operator-input/ControlFocusProvider';
import { OperatorInputCoordinator } from '../../features/operator-input/OperatorInputCoordinator';
import { RoverPage } from '../../pages/RoverPage/RoverPage';
import { COMMISSIONING_PATH, systemsTools } from '../../pages/SystemsPage/tools';
import styles from './OperatorShell.module.css';

const ROVER_PATH = '/rover';

const navItems = [
  { to: ROVER_PATH, label: 'Rover', icon: Orbit },
  { to: '/launch', label: 'Launch', icon: Rocket },
  { to: '/cameras', label: 'Cameras', icon: Camera },
  { to: '/mapping', label: 'Mapping', icon: Map },
];

export function OperatorShell() {
  const safety = useSafetyState();
  const service = useAppDataService();
  const { connection, control } = useAppSnapshot();
  const holdingControl = control?.role === 'holder' && safety.whsOnline && !connection.stale;
  const onRover = useMatch(ROVER_PATH) !== null;
  const { pathname } = useLocation();
  const onSystems = matchPath({ path: '/systems', end: false }, pathname) !== null;
  const systemsTool = systemsTools.find(({ path }) => matchPath(path, pathname));
  const pageName = systemsTool?.label ?? (onSystems ? 'Systems' : navItems.find(({ to }) => to === pathname)?.label ?? 'Rover');
  const onCommissioning = systemsTool?.path === COMMISSIONING_PATH;
  const [navigation, setNavigation] = useState<'closed' | 'main' | 'systems'>('closed');
  const menuButton = useRef<HTMLButtonElement>(null);
  const systemsButton = useRef<HTMLButtonElement>(null);
  const navOpen = navigation !== 'closed';
  const systemsOpen = navigation === 'systems';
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
            <div className={styles.team}>UOW <b>TRONSOC</b></div>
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
              <button ref={systemsButton} type="button" aria-expanded={systemsOpen} aria-controls="systems-menu"
                className={`${styles.navItem} ${styles.systemsButton} ${onSystems || systemsOpen ? styles.active : ''}`}
                onClick={() => setNavigation(systemsOpen ? 'main' : 'systems')}>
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
