import { Link } from 'react-router-dom';
import { CalendarClock, Hourglass, Send, AlertTriangle, AtSign, Plus, ArrowRight, Undo2 } from 'lucide-react';
import { useStore } from '../data/store';
import { Card, Stat, Button, Empty, PlatformIcon } from '../components/ui';
import PostRow from '../components/PostRow';
import { canManage } from '../lib/posts';
import { PLATFORM_IDS } from '../lib/platforms';
import { zoned } from '../lib/time';

function greeting(tz) {
  const h = zoned(Date.now(), tz).hh;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const { posts, accounts, me, workspace } = useStore();
  const tz = workspace?.timezone || 'Africa/Accra';
  const now = Date.now();
  const week = 7 * 864e5;
  const t = (p) => Date.parse(p.scheduled_at || 0);
  const scheduled = posts.filter((p) => p.status === 'scheduled').sort((a, b) => t(a) - t(b));
  const next7 = scheduled.filter((p) => t(p) - now < week).length;
  const pending = posts.filter((p) => p.status === 'pending').sort((a, b) => t(a) - t(b));
  const sent7 = posts.filter((p) => ['published', 'partial'].includes(p.status) && now - Date.parse(p.published_at || p.scheduled_at) < week).length;
  const failed = posts.filter((p) => ['failed', 'partial'].includes(p.status));
  const mineBack = posts.filter((p) => p.status === 'rejected' && p.created_by === me.user_id);
  const manager = canManage(me);
  const first = me.name?.split(' ')[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{greeting(tz)}{first ? `, ${first}` : ''} 👋</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">{workspace.name}</h1>
        </div>
        <Link to="/compose"><Button><Plus className="h-4 w-4" /> Create post</Button></Link>
      </div>

      {!accounts.length && (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-4 bg-gradient-to-r from-brand-600 to-coral-500 p-5 text-white sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="text-lg font-extrabold">Connect your social accounts</p>
              <p className="text-sm text-white/80">Add your Facebook Page, Instagram, TikTok, YouTube and others once. Then every post can go to all of them.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">{PLATFORM_IDS.map((p) => <PlatformIcon key={p} platform={p} size={12} className="ring-2 ring-white/30" />)}</div>
            </div>
            {manager ? <Link to="/accounts"><Button variant="dark" className="!bg-white !text-brand-700"><AtSign className="h-4 w-4" /> Connect accounts</Button></Link> : <p className="text-sm text-white/90">Ask a manager to connect them.</p>}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Next 7 days" value={next7} sub={`${scheduled.length} scheduled in all`} icon={CalendarClock} to="/posts?tab=queue" />
        <Stat label="Need approval" value={pending.length} sub={manager ? 'Waiting for you' : 'Waiting for a manager'} icon={Hourglass} tone="amber" to="/posts?tab=pending" />
        <Stat label="Published" value={sent7} sub="Last 7 days" icon={Send} tone="green" to="/posts?tab=sent" />
        <Stat label="Need attention" value={failed.length} sub="Failed or partly sent" icon={AlertTriangle} tone="rose" to="/posts?tab=failed" />
      </div>

      {mineBack.length > 0 && (
        <Card className="border-orange-200 p-2 dark:border-orange-500/30">
          <p className="flex items-center gap-2 px-3 pt-2 text-sm font-bold text-orange-700 dark:text-orange-300"><Undo2 className="h-4 w-4" /> Sent back to you — please fix and resubmit</p>
          {mineBack.map((p) => <PostRow key={p.id} post={p} />)}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-2 lg:col-span-3">
          <div className="flex items-center justify-between px-3 pb-1 pt-2">
            <h2 className="font-bold">Up next</h2>
            <Link to="/calendar" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600">Calendar <ArrowRight className="h-4 w-4" /></Link>
          </div>
          {scheduled.length ? scheduled.slice(0, 6).map((p) => <PostRow key={p.id} post={p} />) : <Empty icon={CalendarClock} title="Nothing scheduled yet">Create a post and pick a date — it will go out by itself.</Empty>}
        </Card>
        <div className="space-y-6 lg:col-span-2">
          {pending.length > 0 && (
            <Card className="p-2">
              <h2 className="px-3 pb-1 pt-2 font-bold">{manager ? 'Waiting for your approval' : 'Waiting for approval'}</h2>
              {pending.slice(0, 5).map((p) => <PostRow key={p.id} post={p} showAuthor />)}
              {pending.length > 5 && <Link to="/posts?tab=pending" className="block px-3 py-2 text-sm font-semibold text-brand-600">See all {pending.length}</Link>}
            </Card>
          )}
          {failed.length > 0 && (
            <Card className="p-2">
              <h2 className="px-3 pb-1 pt-2 font-bold text-rose-600">Didn't go out</h2>
              {failed.slice(0, 4).map((p) => <PostRow key={p.id} post={p} />)}
            </Card>
          )}
          {!pending.length && !failed.length && (
            <Card className="p-5 text-sm text-slate-500">
              <p className="font-bold text-slate-800 dark:text-slate-100">All clear ✨</p>
              <p className="mt-1">No posts waiting for approval and nothing failed.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
