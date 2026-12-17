import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { Home, CalendarDays, ListChecks, Image, AtSign, Users, Settings, Plus, ChevronsUpDown, Check, LayoutGrid, WifiOff, Loader2, FlaskConical, FileSpreadsheet } from 'lucide-react';
import Logo, { Mark } from './Logo';
import { cx, Modal, Button, Avatar } from './ui';
import { useStore, switchWorkspace } from '../data/store';
import { DEMO } from '../config';
import { canManage, ROLES } from '../lib/posts';
import PostView from '../screens/PostView';
import Bell from './Bell';

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/posts', label: 'Posts', icon: ListChecks },
  { to: '/import', label: 'Bulk import', icon: FileSpreadsheet },
  { to: '/media', label: 'Media library', icon: Image },
  { to: '/accounts', label: 'Accounts', icon: AtSign },
  { to: '/team', label: 'Team', icon: Users, manager: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function WorkspaceSwitcher({ compact }) {
  const { workspaces, wsId, workspace } = useStore();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const name = workspace?.name || workspaces.find((w) => w.id === wsId)?.name || '…';
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx('flex min-w-0 items-center gap-2.5 rounded-xl text-left transition hover:bg-slate-100 dark:hover:bg-white/5', compact ? 'px-2 py-1.5' : 'w-full border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-ink-900')}>
        <span className="h-7 w-7 shrink-0 rounded-lg text-center text-sm font-extrabold leading-7 text-white" style={{ background: workspace?.color || '#7c3aed' }}>{name[0]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">{name}</span>
          {!compact && <span className="block text-[11px] text-slate-400">Workspace</span>}
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Your workspaces">
        <p className="mb-3 text-sm text-slate-500">One workspace per brand or client. Each has its own accounts, posts and team.</p>
        <div className="space-y-1.5">
          {workspaces.map((w) => (
            <button type="button" key={w.id} onClick={async () => { setOpen(false); await switchWorkspace(w.id); nav('/'); }} className={cx('flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left', w.id === wsId ? 'border-brand-300 bg-brand-50 dark:border-brand-500/40 dark:bg-brand-500/10' : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5')}>
              <span className="h-8 w-8 shrink-0 rounded-lg text-center font-extrabold leading-8 text-white" style={{ background: w.color }}>{w.name[0]}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{w.name}</span>
                <span className="block text-xs text-slate-500">{ROLES[w.role]?.label}</span>
              </span>
              {w.id === wsId && <Check className="h-5 w-5 text-brand-700" />}
            </button>
          ))}
        </div>
        <Button variant="soft" className="mt-4 w-full" onClick={() => { setOpen(false); nav('/start'); }}><Plus className="h-4 w-4" /> New workspace or join one</Button>
      </Modal>
    </>
  );
}

export default function Layout({ children }) {
  const { me, online, loading, session } = useStore();
  const nav = NAV.filter((n) => !n.manager || canManage(me));
  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/70 bg-white px-4 py-5 lg:flex dark:border-white/5 dark:bg-ink-900">
        <div className="mb-5 flex items-center justify-between pl-1"><Link to="/"><Logo /></Link><Bell /></div>
        <WorkspaceSwitcher />
        <Link to="/compose" className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sun-400 font-bold text-ink-950 shadow-sun transition hover:bg-sun-300 active:translate-y-px"><Plus className="h-5 w-5" strokeWidth={2.75} /> Create post</Link>
        <nav className="mt-5 flex-1 space-y-0.5">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition', isActive ? 'bg-brand-50 text-brand-800 before:absolute before:-left-4 before:top-2 before:h-6 before:w-1 before:rounded-r-full before:bg-brand-600 dark:bg-brand-500/15 dark:text-brand-200' : 'text-slate-600 hover:bg-slate-100 hover:text-ink-900 dark:text-slate-300 dark:hover:bg-white/5')}>
              <n.icon className="h-[18px] w-[18px]" /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs dark:bg-white/5">
          <Avatar name={me?.name || session?.email} className="!h-8 !w-8 text-[11px]" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-700 dark:text-slate-200">{me?.name || session?.email}</p>
            <p className="text-slate-400">{ROLES[me?.role]?.label}{DEMO ? ' · Demo' : ''}</p>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200/70 bg-white/90 px-3 pb-2 pt-[max(.5rem,env(safe-area-inset-top))] backdrop-blur lg:hidden dark:border-white/5 dark:bg-ink-900/85">
        <Link to="/" aria-label="Home"><Mark size={30} /></Link>
        <div className="min-w-0 flex-1"><WorkspaceSwitcher compact /></div>
        {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        <Bell />
      </header>

      {DEMO && <div className="flex items-center justify-center gap-2 bg-ink-900 px-3 py-1.5 text-center text-xs font-semibold text-white"><FlaskConical className="h-3.5 w-3.5 text-sun-300" /> Demo — nothing is really posted. Viewing as {me?.name} ({ROLES[me?.role]?.label}). <Link to="/settings" className="text-sun-300 underline">Switch</Link></div>}
      {!online && <div className="flex items-center justify-center gap-2 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900"><WifiOff className="h-3.5 w-3.5" /> No internet — showing the last saved copy.</div>}

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">{children}</main>

      {/* Mobile bottom bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200/70 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-white/5 dark:bg-ink-900/95">
        {[NAV[0], NAV[1]].map((n) => <BottomLink key={n.to} {...n} />)}
        <Link to="/compose" className="flex items-center justify-center" aria-label="Create post">
          <span className="-mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-sun-400 text-ink-950 shadow-sun ring-4 ring-paper dark:ring-ink-950"><Plus className="h-7 w-7" strokeWidth={2.75} /></span>
        </Link>
        <BottomLink {...NAV[2]} />
        <BottomLink to="/more" label="More" icon={LayoutGrid} />
      </nav>
      <PostView />
    </div>
  );
}

function BottomLink({ to, label, icon: Icon, end }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500')}>
      <Icon className="h-5 w-5" /> {label}
    </NavLink>
  );
}

export { NAV };
