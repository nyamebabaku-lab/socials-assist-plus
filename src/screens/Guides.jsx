import { Link } from 'react-router-dom';
import { ArrowLeft, Copy, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { Card, PlatformIcon, cx } from '../components/ui';
import { toast } from '../components/toast';
import { GUIDES, REDIRECT_URI, META_PERMISSIONS } from '../lib/guides';

const copy = (t) => { navigator.clipboard?.writeText(t); toast.success('Copied'); };
const Code = ({ children }) => (
  <button type="button" onClick={() => copy(children)} className="mt-1 flex w-full items-center gap-2 break-all rounded-lg bg-ink-900 px-3 py-2 text-left font-mono text-xs text-brand-100 hover:bg-ink-800">
    <span className="flex-1">{children}</span><Copy className="h-3.5 w-3.5 shrink-0" />
  </button>
);

function Step({ n, text }) {
  const parts = text.split(/(\{REDIRECT\}|\{PERMS\})/);
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        {parts.map((p, i) => (p === '{REDIRECT}' ? <Code key={i}>{REDIRECT_URI}</Code> : p === '{PERMS}' ? <span key={i} className="font-mono text-xs">{META_PERMISSIONS.join(', ')}</span> : <span key={i}>{p}</span>))}
      </div>
    </li>
  );
}

export default function Guides() {
  return (
    <div className="space-y-5">
      <div>
        <Link to="/accounts" className="mb-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300"><ArrowLeft className="h-4 w-4" /> Accounts</Link>
        <h1 className="text-2xl font-extrabold tracking-tight">Setup guides</h1>
        <p className="text-sm text-slate-500">Before the app can post for real, each platform needs a developer app, set up once by the owner of Socials Assist Plus. After that, everyone just taps "Connect".</p>
      </div>
      {GUIDES.map((g) => (
        <Card key={g.id} id={g.id} className="p-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="flex -space-x-1">{g.platforms.map((p) => <PlatformIcon key={p} platform={p} size={12} className="ring-2 ring-white dark:ring-ink-900" />)}</span>
            <h2 className="flex-1 font-bold">{g.title}</h2>
            <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', g.status === 'ready' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300')}>
              {g.status === 'ready' ? <><CheckCircle2 className="h-3 w-3" /> Ready to set up</> : g.status === 'next' ? <><Sparkles className="h-3 w-3" /> Next update</> : <><Clock className="h-3 w-3" /> Later update</>}
            </span>
            <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', g.cost === 'Free' ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>{g.cost}</span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">{g.intro}</p>
          {g.steps && <ol className="mt-4 space-y-3">{g.steps.map((s, i) => <Step key={i} n={i + 1} text={s} />)}</ol>}
          {g.later && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100"><b>Later, to sell the app:</b> {g.later}</p>}
        </Card>
      ))}
    </div>
  );
}
