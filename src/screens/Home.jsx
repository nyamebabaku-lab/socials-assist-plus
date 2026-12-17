import { Link } from 'react-router-dom';
import { CalendarClock, CalendarDays, Hourglass, Send, AlertTriangle, AtSign, Plus, ArrowRight, Undo2 } from 'lucide-react';
import { useStore } from '../data/store';
import { Card, Stat, Button, Empty, PlatformIcon } from '../components/ui';
import PostRow from '../components/PostRow';
import { canManage } from '../lib/posts';
import { PLATFORM_IDS } from '../lib/platforms';
import { zoned, todayYmd, addDays, dayName, fmtWhen } from '../lib/time';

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
  const today = todayYmd(tz);
  const days7 = Array.from({ length: 7 }, (_, i) => {
    const ymd = addDays(today, i);
    const n = posts.filter((p) => ['scheduled', 'pending', 'published', 'partial'].includes(p.status) && p.scheduled_at && zoned(p.scheduled_at, tz).ymd === ymd).length;
    return { ymd, n, day: Number(ymd.slice(8)), label: i === 0 ? 'Today' : dayName(ymd), today: i === 0 };
  });

  return (
    <div className="space-y-6">
      {/* Welcome banner with this week at a glance */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 p-5 text-white shadow-lift sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-brand-300/25 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 opacity-[.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:18px_18px]" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-brand-100">{greeting(tz)}{first ? `, ${first}` : ''} 👋</p>
            <h1 className="mt-0.5 truncate text-2xl font-extrabold tracking-tight sm:text-3xl">{workspace.name}</h1>
            <p className="mt-2 max-w-md text-sm text-brand-50/90">
              {next7 ? <><b className="text-sun-300">{next7} {next7 === 1 ? 'post goes' : 'posts go'} out</b> in the next 7 days{scheduled[0] ? <> · next: {fmtWhen(scheduled[0].scheduled_at, tz)}</> : null}.</> : 'Nothing is scheduled for the next 7 days yet.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/compose"><Button variant="sun"><Plus className="h-4 w-4" strokeWidth={2.75} /> Create post</Button></Link>
              <Link to="/calendar"><Button variant="ghost" className="!bg-white/10 !text-white hover:!bg-white/20"><CalendarDays className="h-4 w-4" /> Calendar</Button></Link>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2" aria-label="Posts this week">
            {days7.map((d) => (
              <Link key={d.ymd} to="/calendar" className={`flex w-10 flex-col items-center rounded-2xl px-1 py-2 transition hover:bg-white/15 sm:w-12 ${d.today ? 'bg-white/15 ring-1 ring-sun-300/70' : 'bg-white/[.07]'}`}>
                <span className="text-[10px] font-bold uppercase tracking-wide text-brand-100">{d.label}</span>
                <span className="text-sm font-extrabold">{d.day}</span>
                <span className="mt-1.5 flex h-10 w-2 items-end overflow-hidden rounded-full bg-white/10"><span className="w-full rounded-full bg-sun-400" style={{ height: `${Math.min(100, d.n * 34)}%` }} /></span>
                <span className="mt-1 text-[11px] font-bold text-sun-200">{d.n || '·'}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {!accounts.length && (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-4 bg-ink-900 p-5 text-white sm:flex-row sm:items-center dark:bg-ink-800">
            <div className="flex-1">
              <p className="text-lg font-extrabold">Connect your social accounts</p>
              <p className="text-sm text-white/80">Add your Facebook Page, Instagram, TikTok, YouTube and others once. Then every post can go to all of them.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">{PLATFORM_IDS.map((p) => <PlatformIcon key={p} platform={p} size={12} className="ring-2 ring-white/30" />)}</div>
            </div>
            {manager ? <Link to="/accounts"><Button variant="sun"><AtSign className="h-4 w-4" /> Connect accounts</Button></Link> : <p className="text-sm text-white/90">Ask a manager to connect them.</p>}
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
            <Link to="/calendar" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700">Calendar <ArrowRight className="h-4 w-4" /></Link>
          </div>
          {scheduled.length ? scheduled.slice(0, 6).map((p) => <PostRow key={p.id} post={p} />) : <Empty icon={CalendarClock} title="Nothing scheduled yet">Create a post and pick a date — it will go out by itself.</Empty>}
        </Card>
        <div className="space-y-6 lg:col-span-2">
          {pending.length > 0 && (
            <Card className="p-2">
              <h2 className="px-3 pb-1 pt-2 font-bold">{manager ? 'Waiting for your approval' : 'Waiting for approval'}</h2>
              {pending.slice(0, 5).map((p) => <PostRow key={p.id} post={p} showAuthor />)}
              {pending.length > 5 && <Link to="/posts?tab=pending" className="block px-3 py-2 text-sm font-semibold text-brand-700">See all {pending.length}</Link>}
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
