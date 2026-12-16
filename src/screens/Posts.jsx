import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, ListChecks } from 'lucide-react';
import { useStore } from '../data/store';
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
  const { posts, accounts } = useStore();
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

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Posts</h1>
        <Link to="/compose"><Button><Plus className="h-4 w-4" /> Create post</Button></Link>
      </div>
      <Segmented value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={Object.entries(TABS).map(([value, t]) => ({ value, label: t.label, count: posts.filter(t.match).length }))} />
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
      <Card className="mt-4 divide-y divide-slate-100 p-2 dark:divide-white/5">
        {list.length ? list.map((p) => <PostRow key={p.id} post={p} showAuthor />) : <Empty icon={ListChecks} title="No posts here">{q || platform ? 'Try clearing the search.' : 'Posts you create will show here.'}</Empty>}
      </Card>
    </div>
  );
}
