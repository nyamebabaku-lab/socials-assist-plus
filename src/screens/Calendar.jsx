import { useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, GripVertical } from 'lucide-react';
import { useStore, movePost, setPrefs } from '../data/store';
import { openPost } from '../data/ui';
import { Button, Card, Segmented, PlatformIcon, cx } from '../components/ui';
import PostRow from '../components/PostRow';
import { toast } from '../components/toast';
import { canEdit, STATUS } from '../lib/posts';
import { monthGrid, weekOf, monthName, todayYmd, zoned, addDays, fmtTime, fromZoned, fmtDay } from '../lib/time';

/** When the last drag ended: the click that follows a drop must not open the post or start a new one. */
let lastDragEnd = 0;
const justDragged = () => Date.now() - lastDragEnd < 400;

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Drag a post to another day. Mouse: press and move. Touch: press and hold (so the page can still scroll).
 * Day cells carry data-day="YYYY-MM-DD".
 */
function useDragMove(onDrop) {
  const [drag, setDrag] = useState(null);   // { post, x, y, over }
  const st = useRef(null);
  useEffect(() => {
    function move(e) {
      const s = st.current;
      if (!s) return;
      const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
      if (!s.active) {
        if (s.touch) { if (Math.hypot(dx, dy) > 10) { clearTimeout(s.timer); st.current = null; } return; }
        if (Math.hypot(dx, dy) < 6) return;
        s.active = true;
      }
      e.preventDefault();
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-day]');
      setDrag({ post: s.post, x: e.clientX, y: e.clientY, over: el?.dataset.day || null });
    }
    function up(e) {
      const s = st.current;
      st.current = null;
      if (!s) return;
      clearTimeout(s.timer);
      if (!s.active) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-day]');
      setDrag(null);
      lastDragEnd = Date.now();
      if (el) onDrop(s.post, el.dataset.day);
    }
    const tm = (e) => { if (st.current?.active) e.preventDefault(); };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', () => { if (st.current && !st.current.active) { clearTimeout(st.current.timer); st.current = null; } });
    window.addEventListener('touchmove', tm, { passive: false });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('touchmove', tm); };
  }, [onDrop]);

  const start = (post, e) => {
    if (e.button && e.button !== 0) return;
    const touch = e.pointerType === 'touch';
    const s = { post, x0: e.clientX, y0: e.clientY, touch, active: false };
    st.current = s;
    if (touch) {
      s.timer = setTimeout(() => {
        if (st.current !== s) return;
        s.active = true;
        navigator.vibrate?.(15);
        setDrag({ post, x: s.x0, y: s.y0, over: null });
      }, 350);
    }
  };
  return { drag, start, dragging: !!drag };
}

function Chip({ post, tz, onPointerDown, draggable, compact }) {
  const accounts = useStore((s) => s.accounts);
  const ps = [...new Set(post.account_ids.map((id) => accounts.find((a) => a.id === id)?.platform).filter(Boolean))];
  const S = STATUS[post.status];
  return (
    <button
      type="button"
      onPointerDown={draggable ? onPointerDown : undefined}
      onClick={(e) => { e.stopPropagation(); if (!justDragged()) openPost(post.id); }}
      onContextMenu={(e) => draggable && e.preventDefault()}
      className={cx('group flex w-full min-w-0 select-none items-center gap-1.5 rounded-lg border-l-[3px] bg-white px-1.5 py-1 text-left text-[11px] shadow-sm ring-1 ring-slate-200/70 transition hover:ring-brand-300 dark:bg-ink-800 dark:ring-white/5', draggable && 'cursor-grab touch-pan-y active:cursor-grabbing')}
      style={{ borderLeftColor: S.dot }}
      title={`${S.label} — ${post.caption.slice(0, 80)}`}
    >
      <span className="shrink-0 font-bold text-slate-700 dark:text-slate-200">{fmtTime(post.scheduled_at, tz).replace(':00', '').replace(' ', '')}</span>
      {!compact && <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">{post.caption || '—'}</span>}
      <span className="ml-auto flex shrink-0 -space-x-1">{ps.slice(0, compact ? 2 : 3).map((p) => <PlatformIcon key={p} platform={p} size={7} className="ring-1 ring-white dark:ring-ink-800" />)}</span>
    </button>
  );
}

export default function Calendar() {
  const { posts, workspace, me, prefs } = useStore();
  const tz = workspace?.timezone || 'Africa/Accra';
  const today = todayYmd(tz);
  const nav = useNavigate();
  const view = prefs.calView || 'month';
  const [anchor, setAnchor] = useState(today);
  const [picked, setPicked] = useState(today);

  const byDay = useMemo(() => {
    const m = {};
    for (const p of posts) {
      if (!p.scheduled_at || p.status === 'draft') continue;
      (m[zoned(p.scheduled_at, tz).ymd] ||= []).push(p);
    }
    for (const k in m) m[k].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    return m;
  }, [posts, tz]);

  const onDrop = async (post, day) => {
    const old = zoned(post.scheduled_at, tz);
    if (old.ymd === day) return;
    if (Date.parse(fromZoned(day, old.hm, tz)) < Date.now()) return toast.error('That time has passed', 'Drop it on today or a later day.');
    try {
      const saved = await movePost(post, day);
      toast.success(`Moved to ${fmtDay(day, tz)}`, saved.status === 'pending' && post.status === 'scheduled' ? 'It needs approval again.' : undefined);
    } catch (e) { toast.error('Could not move it', e.message); }
  };
  const { drag, start } = useDragMove(onDrop);

  const [y, m] = anchor.split('-').map(Number);
  const days = view === 'month' ? monthGrid(y, m) : weekOf(anchor);
  const step = (n) => {
    if (view === 'week') return setAnchor(addDays(anchor, 7 * n));
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setAnchor(d.toISOString().slice(0, 10));
  };
  const title = view === 'month' ? `${monthName(m)} ${y}` : `${fmtDay(days[0], tz)} – ${fmtDay(days[6], tz)}`;
  const newOn = (day) => {
    if (day < today) return;
    nav(`/compose?date=${day}`);
  };
  const draggable = (p) => canEdit(me, p) && !['failed'].includes(p.status);

  return (
    <div className={cx(drag && 'select-none')}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="mr-2 text-2xl font-extrabold tracking-tight">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={view} onChange={(v) => setPrefs({ calView: v })} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
          <div className="flex items-center rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-ink-900">
            <button type="button" aria-label="Previous" onClick={() => step(-1)} className="p-2.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => { setAnchor(today); setPicked(today); }} className="px-2 text-sm font-semibold">Today</button>
            <button type="button" aria-label="Next" onClick={() => step(1)} className="p-2.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
      <p className="mb-3 flex items-center gap-1.5 text-xs text-slate-500"><GripVertical className="h-3.5 w-3.5" /> Drag a post to another day to move it (on a phone: in Week view, press and hold a post, then drag). Tap a day to plan a post.</p>

      {view === 'month' ? (
        <>
          <Card className="overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/60 text-center text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:border-white/5 dark:bg-white/[.02]">
              {DOW.map((d) => <div key={d} className="py-2">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d, i) => {
                const list = byDay[d] || [];
                const inMonth = Number(d.slice(5, 7)) === m;
                const past = d < today;
                return (
                  <div
                    key={d}
                    data-day={d}
                    onClick={() => { if (justDragged()) return; setPicked(d); if (window.innerWidth >= 640 && !list.length) newOn(d); }}
                    className={cx('group relative min-h-[64px] cursor-pointer border-b border-r border-slate-100 p-1 transition sm:min-h-[118px] sm:p-1.5 dark:border-white/5', i % 7 === 6 && 'border-r-0', !inMonth && 'bg-slate-50/70 dark:bg-white/[.015]', past && inMonth && 'bg-slate-50/40 dark:bg-white/[.02]', drag?.over === d && (past ? 'bg-rose-50 ring-2 ring-inset ring-rose-300 dark:bg-rose-500/10' : 'bg-brand-50 ring-2 ring-inset ring-brand-400 dark:bg-brand-500/15'), picked === d && 'bg-brand-50/60 sm:bg-transparent dark:bg-brand-500/10 sm:dark:bg-transparent')}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className={cx('inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold', d === today ? 'bg-brand-600 text-white' : inMonth ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-600')}>{Number(d.slice(8))}</span>
                      {!past && <button type="button" aria-label={`New post on ${d}`} onClick={(e) => { e.stopPropagation(); newOn(d); }} className="hidden rounded-md p-0.5 text-slate-400 opacity-0 transition hover:bg-brand-100 hover:text-brand-700 group-hover:opacity-100 sm:block"><Plus className="h-4 w-4" /></button>}
                    </div>
                    {/* phone: coloured dots; bigger screens: chips */}
                    <div className="flex flex-wrap gap-0.5 sm:hidden">
                      {list.slice(0, 6).map((p) => <span key={p.id} className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[p.status].dot }} />)}
                    </div>
                    <div className="hidden space-y-1 sm:block">
                      {list.slice(0, 3).map((p) => <Chip key={p.id} post={p} tz={tz} compact={false} draggable={draggable(p)} onPointerDown={(e) => start(p, e)} />)}
                      {list.length > 3 && <button type="button" onClick={(e) => { e.stopPropagation(); setAnchor(d); setPrefs({ calView: 'week' }); }} className="px-1 text-[11px] font-semibold text-brand-600">+{list.length - 3} more</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          {/* Phone: the chosen day's posts under the month */}
          <div className="mt-4 sm:hidden">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold">{fmtDay(picked, tz)}</h2>
              {picked >= today && <Button size="sm" variant="soft" onClick={() => newOn(picked)}><Plus className="h-4 w-4" /> Post</Button>}
            </div>
            <Card className="p-1">
              {(byDay[picked] || []).length ? byDay[picked].map((p) => <PostRow key={p.id} post={p} />) : <p className="p-4 text-center text-sm text-slate-500">Nothing on this day.</p>}
            </Card>
          </div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-7 sm:gap-2">
          {days.map((d) => {
            const list = byDay[d] || [];
            const past = d < today;
            return (
              <div key={d} data-day={d} className={cx('rounded-2xl border bg-white p-2 transition dark:bg-ink-900', drag?.over === d ? (past ? 'border-rose-300 bg-rose-50' : 'border-brand-400 bg-brand-50 ring-2 ring-brand-300 dark:bg-brand-500/15') : 'border-slate-200/70 dark:border-white/5', 'sm:min-h-[420px]')}>
                <div className="mb-2 flex items-center justify-between px-1">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-400">{DOW[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]}</p>
                    <p className={cx('text-lg font-extrabold', d === today ? 'text-brand-600' : past ? 'text-slate-300 dark:text-slate-600' : '')}>{Number(d.slice(8))}</p>
                  </div>
                  {!past && <button type="button" aria-label={`New post on ${d}`} onClick={() => newOn(d)} className="rounded-lg p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700"><Plus className="h-4 w-4" /></button>}
                </div>
                <div className="space-y-1.5">
                  {list.map((p) => <Chip key={p.id} post={p} tz={tz} draggable={draggable(p)} onPointerDown={(e) => start(p, e)} />)}
                  {!list.length && <p className="px-1 py-2 text-xs text-slate-300 dark:text-slate-600">—</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {['scheduled', 'pending', 'published', 'failed'].map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: STATUS[s].dot }} />{STATUS[s].label}</span>)}
      </div>

      {drag && (
        <div className="pointer-events-none fixed z-[80] w-56 -translate-x-1/2 -translate-y-1/2 rotate-2 rounded-xl bg-white p-2 text-xs shadow-2xl ring-2 ring-brand-400 dark:bg-ink-800" style={{ left: drag.x, top: drag.y }}>
          <p className="font-bold">{drag.over ? `Move to ${fmtDay(drag.over, tz)}` : 'Drop on a day'}</p>
          <p className="truncate text-slate-500">{drag.post.caption}</p>
        </div>
      )}
    </div>
  );
}
