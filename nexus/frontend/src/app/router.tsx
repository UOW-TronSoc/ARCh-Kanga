import { useEffect, useState } from 'react';
import { Navigate, createBrowserRouter, useLocation } from 'react-router-dom';
import { OperatorShell } from '../layouts/OperatorShell/OperatorShell';
import { LaunchPage } from '../pages/LaunchPage/LaunchPage';
import { LoginPage } from '../pages/LoginPage/LoginPage';
import { PlaceholderPage } from '../pages/PlaceholderPage/PlaceholderPage';
import { LogsPage } from '../pages/SystemsPage/LogsPage';
import { CommissioningPage } from '../pages/CommissioningPage/CommissioningPage';
import { CommissioningPreview, SystemsChooser, SystemsPage } from '../pages/SystemsPage/SystemsPage';

function LiveSessionGate() {
  const live = import.meta.env.VITE_NEXUS_DATA_SOURCE === 'live';
  const location = useLocation();
  const [authed, setAuthed] = useState<boolean | null>(live ? null : true);

  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    fetch('/api/session', { credentials: 'same-origin' })
      .then((response) => response.json())
      .then((body: { authenticated?: boolean }) => {
        if (!cancelled) setAuthed(Boolean(body.authenticated));
      })
      .catch(() => {
        if (!cancelled) setAuthed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [live, location.pathname]);

  if (!live) return <OperatorShell />;
  if (authed === null) return null;
  if (!authed) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <OperatorShell />;
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <LiveSessionGate />,
    children: [
      { path: '/rover', element: null },
      { path: '/launch', element: <LaunchPage /> },
      { path: '/cameras', element: <PlaceholderPage /> },
      { path: '/mapping', element: <PlaceholderPage /> },
      {
        path: '/systems',
        element: <SystemsPage />,
        children: [
          { index: true, element: <SystemsChooser /> },
          { path: 'logs', element: <LogsPage /> },
          { path: 'commissioning', element: import.meta.env.VITE_NEXUS_DATA_SOURCE === 'live' || import.meta.env.VITE_COMMISSIONING_DEMO === '1' ? <CommissioningPage /> : <CommissioningPreview /> },
          { path: '*', element: <Navigate to="/systems" replace /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/rover" replace /> },
]);
