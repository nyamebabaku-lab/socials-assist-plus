import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, ListChecks, FileSpreadsheet, CheckSquare, Check, Trash2, X } from 'lucide-react';
import { useStore, reviewMany, deleteMany } from '../data/store';
import { toast } from '../components/toast';
import { canManage } from '../lib/posts';
import { plural } from '../lib/format';
import { Card, Button, Empty, Input, Segmented, PlatformIcon, cx } from '../components/ui';
import PostRow from '../components/PostRow';
import { PLATFORMS } from '../lib/platforms';

const TABS = {
  queue: { label: 'Scheduled', match: (p) => p.status === 'scheduled', asc: true },
  pending: { label: 'Need approval', match: (p) => p.status === 'pending' || p.status === 'rejected', asc: true },
  drafts: { label: 'Drafts', match: (p) => p.status === 'draft' },
  sent: { label: 'Published', match: (p) => ['published', 'partial', 'publishing'].includes(p.status) },
  failed: { label: 'Failed', match: (p) => p.status === 'failed' || p.status === 'partial' },
};

export default function Posts() {
  const { posts, accounts, me } = useStore();
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState('');
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'queue';
  const [q, setQ] = useState('');
  const [platform, setPlatform] = useState('');
  const used = [...new Set(accounts.map((a) => a.platform))];

  const list = useMemo(() => {
    const T = TABS[tab];
    const ql = q.trim().toLowerCase();
    const key = (p) => Date.parse(p.scheduled_at || p.updated_at || 0);
    return posts
      .filter(T.match)
      .filter((p) => !ql || p.caption.toLowerCase().includes(ql))
      .filter((p) => !platform || p.account_ids.some((id) => accounts.find((a) => a.id === id)?.platform === platform))
      .sort((a, b) => (T.asc ? key(a) - key(b) : key(b) - key(a)));
  }, [posts, accounts, tab, q, platform]);

  const pendingSel = posts.filter((p) => sel.includes(p.id) && p.status === 'pending').map((p) => p.id);
  async function bulk(kind) {
    if (kind === 'del' && !confirm(`Delete ${plural(sel.length, 'post')}? Posts that already went out stay on the platforms.`)) return;
    setBusy(kind);
    try {
      const n = kind === 'ok' ? await reviewMany(pendingSel, true) : await deleteMany(sel);
      toast.success(kind === 'ok' ? `${plural(n, 'post')} approved` : `${plural(n, 'post')} deleted`, n < (kind === 'ok' ? pendingSel.length : sel.length) ? 'Some were skipped (not allowed or already changed).' : undefined);
      setSel([]); setSelecting(false);
    } catch (e) { toast.error('That didn\'t work', e.message); } finally { setBusy(''); }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Posts</h1>
        <div className="flex gap-2">
          <Link to="/import"><Button variant="outline"><FileSpreadsheet className="h-4 w-4" /> Import</Button></Link>
          <Link to="/compose"><Button><Plus className="h-4 w-4" /> Create post</Button></Link>
        </div>
      </div>
      <Segmented value={tab} onChange={(v) => { setParams({ tab: v }, { replace: true }); setSel([]); }} options={Object.entries(TABS).map(([value, t]) => ({ value, label: t.label, count: posts.filter(t.match).length }))} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posts" className="pl-9" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          <button type="button" onClick={() => setPlatform('')} className={cx('h-9 rounded-full border px-3 text-sm font-semibold', !platform ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200' : 'border-slate-200 dark:border-white/10')}>All</button>
          {used.map((p) => (
            <button type="button" key={p} title={PLATFORMS[p].name} onClick={() => setPlatform(platform === p ? '' : p)} className={cx('flex h-9 items-center rounded-full border px-2', platform === p ? 'border-brand-400 bg-brand-50 dark:bg-brand-500/10' : 'border-slate-200 dark:border-white/10')}>
              <PlatformIcon platform={p} size={11} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <p className="text-xs text-slate-500">{plural(list.length, 'post')}</p>
        {list.length > 0 && (selecting
          ? <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setSel(sel.length === list.length ? [] : list.map((p) => p.id))}>{sel.length === list.length ? 'Select none' : 'Select all'}</Button><Button size="sm" variant="outline" onClick={() => { setSelecting(false); setSel([]); }}><X className="h-4 w-4" /> Done</Button></div>
          : <Button size="sm" variant="outline" onClick={() => setSelecting(true)}><CheckSquare className="h-4 w-4" /> Select</Button>)}
      </div>
      <Card className="mt-2 divide-y divide-slate-100 p-2 dark:divide-white/5">
        {list.length ? list.map((p) => <PostRow key={p.id} post={p} showAuthor selecting={selecting} checked={sel.includes(p.id)} onCheck={(v) => setSel(v ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />) : <Empty icon={ListChecks} title="No posts here">{q || platform ? 'Try clearing the search.' : 'Posts you create will show here.'}</Empty>}
      </Card>
      {selecting && sel.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-6 lg:pl-64">
          <div className="mx-auto flex max-w-xl items-center gap-2 rounded-2xl bg-ink-900 p-2 pl-4 text-white shadow-2xl">
            <p className="flex-1 text-sm font-semibold">{plural(sel.length, 'post')} selected</p>
            {canManage(me) && pendingSel.length > 0 && <Button size="sm" variant="sun" loading={busy === 'ok'} onClick={() => bulk('ok')}><Check className="h-4 w-4" /> Approve {pendingSel.length}</Button>}
            <Button size="sm" variant="danger" loading={busy === 'del'} onClick={() => bulk('del')}><Trash2 className="h-4 w-4" /> Delete</Button>
          </div>
        </div>
      )}
    </div>
  );
}
