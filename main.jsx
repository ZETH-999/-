import { StrictMode, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n.jsx';
import Landing from './Landing.jsx';

const Room = lazy(() => import('./Room.jsx'));

// Tiny router: "/" is the landing page, "/r/<code>" is a room.
function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = useCallback((to) => { history.pushState({}, '', to); setPath(to); window.scrollTo(0, 0); }, []);
  const m = path.match(/^\/r\/([a-z0-9]{4,16})\/?$/i);
  return m
    ? <Suspense fallback={<main className="app-loading" aria-label="Loading" />}><Room key={m[1]} id={m[1].toLowerCase()} go={go} /></Suspense>
    : <Landing go={go} />;
}

createRoot(document.getElementById('root')).render(<StrictMode><LangProvider><App /></LangProvider></StrictMode>);
