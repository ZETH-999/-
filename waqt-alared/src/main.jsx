import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n.jsx';
import Landing from './Landing.jsx';
import Room from './Room.jsx';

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
  return m ? <Room key={m[1]} id={m[1].toLowerCase()} go={go} /> : <Landing go={go} />;
}

createRoot(document.getElementById('root')).render(<StrictMode><LangProvider><App /></LangProvider></StrictMode>);
