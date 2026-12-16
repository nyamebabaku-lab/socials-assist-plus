import { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useStore, boot, refresh } from './data/store';
import { Toasts } from './components/ui';
import Layout from './components/Layout';
import Auth from './screens/Auth';
import Start from './screens/Start';
import Home from './screens/Home';
import Calendar from './screens/Calendar';
import Posts from './screens/Posts';
import Composer from './screens/Composer';
import Media from './screens/Media';
import Accounts from './screens/Accounts';
import Team from './screens/Team';
import Settings from './screens/Settings';
import More from './screens/More';
import { Mark } from './components/Logo';
import { DEMO } from './config';

function useTheme() {
  const dark = useStore((s) => s.prefs.dark);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', dark == null ? mq.matches : dark);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [dark]);
}

/** Keeps the open workspace fresh: on focus, when back online, and every 30 s (to see posts go out). */
function useAutoRefresh(active) {
  useEffect(() => {
    if (!active) return undefined;
    const tick = () => document.visibilityState === 'visible' && refresh();
    const t = setInterval(tick, DEMO ? 15000 : 30000);
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);
    return () => { clearInterval(t); window.removeEventListener('focus', tick); window.removeEventListener('online', tick); };
  }, [active]);
}

export default function App() {
  const { hydrated, booted, session, wsId, me } = useStore();
  useTheme();
  useEffect(() => { if (hydrated) boot(); }, [hydrated]);
  useAutoRefresh(!!(session && wsId));

  if (!hydrated || (!booted && !session)) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4"><Mark size={56} /><Loader2 className="h-5 w-5 animate-spin text-brand-500" /></div>;
  }
  return (
    <HashRouter>
      <Toasts />
      {!session ? (
        <Auth />
      ) : !wsId ? (
        <Routes><Route path="*" element={<Start first />} /></Routes>
      ) : !me ? (
        <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-500" /></div>
      ) : (
        <Routes>
          <Route path="/start" element={<Start />} />
          <Route path="*" element={
            <Layout>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/calendar" element={<Calendar />} />
                <Route path="/posts" element={<Posts />} />
                <Route path="/compose" element={<Composer />} />
                <Route path="/compose/:id" element={<Composer />} />
                <Route path="/media" element={<Media />} />
                <Route path="/accounts" element={<Accounts />} />
                <Route path="/team" element={<Team />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/more" element={<More />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          } />
        </Routes>
      )}
    </HashRouter>
  );
}
