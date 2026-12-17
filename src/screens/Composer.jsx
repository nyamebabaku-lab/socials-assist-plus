import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { ImagePlus, X, Send, CalendarClock, FileText, AlertTriangle, AlertCircle, CheckCircle2, ArrowLeft, Clock, Wand2, Trash2, Undo2, ChevronLeft, AtSign, Sparkles } from 'lucide-react';
import { useStore, savePost, deletePost } from '../data/store';
import { Button, Card, Field, Input, Textarea, MediaThumb, AccountAvatar, PlatformIcon, Empty, cx } from '../components/ui';
import MediaPicker, { UploadButton } from '../components/MediaPicker';
import PostPreviews from '../components/Preview';
import AIWriter from '../components/AIWriter';
import { applyOption } from '../lib/ai';
import { toast } from '../components/toast';
import { PLATFORMS, checkPost, charCount, textFor } from '../lib/platforms';
import { canEdit, canManage, saveMode, isSent } from '../lib/posts';
import { zoned, fromZoned, nextHour, addDays, todayYmd, fmtWhen } from '../lib/time';

/** Numbered section title. */
const Step = ({ n, children }) => (
  <h2 className="flex items-center gap-2.5 font-bold text-ink-900 dark:text-white">
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-800 dark:bg-brand-500/20 dark:text-brand-200">{n}</span>{children}
  </h2>
);

export default function Composer() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { posts, accounts, media, me, workspace } = useStore();
  const tz = workspace?.timezone || 'Africa/Accra';
  const existing = id ? posts.find((p) => p.id === id) : null;
  const copyOf = params.get('copy') ? posts.find((p) => p.id === params.get('copy')) : null;

  const init = useMemo(() => {
    const src = existing || copyOf;
    const nh = nextHour(tz);
    const when = existing?.scheduled_at ? zoned(existing.scheduled_at, tz) : null;
    const date = when?.ymd || params.get('date') || nh.ymd;
    return {
      caption: src?.caption || '',
      overrides: src?.overrides || {},
      media_ids: src?.media_ids || (params.get('media') ? [params.get('media')] : []),
      account_ids: (src?.account_ids || (accounts.length <= 3 ? accounts.map((a) => a.id) : [])).filter((a) => accounts.some((x) => x.id === a)),
      date,
      time: when?.hm || (params.get('date') && params.get('date') !== nh.ymd ? '09:00' : nh.hm),
    };
  }, [existing?.id, copyOf?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(init);
  useEffect(() => setF(init), [init]);
  const [custom, setCustom] = useState(null);   // platform tab being customised
  const [ai, setAi] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState('');
  const up = (p) => setF((s) => ({ ...s, ...p }));

  if (id && !existing) return <Empty icon={FileText} title="This post was deleted or can't be found"><Link to="/posts" className="font-semibold text-brand-700">Back to posts</Link></Empty>;
  if (existing && !canEdit(me, existing)) {
    return (
      <Card className="mx-auto mt-8 max-w-md p-6 text-center">
        <p className="font-bold">{isSent(existing) ? 'This post has already gone out' : 'You can only change your own posts'}</p>
        <p className="mt-1 text-sm text-slate-500">{isSent(existing) ? 'Make a copy to post it again.' : 'Ask a manager to change it.'}</p>
        <div className="mt-4 flex justify-center gap-2"><Button variant="outline" onClick={() => nav(-1)}>Back</Button>{isSent(existing) && <Button onClick={() => nav(`/compose?copy=${existing.id}`)}>Make a copy</Button>}</div>
      </Card>
    );
  }

  const chosen = accounts.filter((a) => f.account_ids.includes(a.id));
  const platforms = [...new Set(chosen.map((a) => a.platform))];
  const draft = { caption: f.caption, overrides: f.overrides, media_ids: f.media_ids, account_ids: f.account_ids };
  const issues = checkPost(draft, accounts, media);
  const errors = issues.filter((i) => i.level === 'error');
  const tightest = platforms.filter((p) => !f.overrides[p]?.caption).sort((a, b) => PLATFORMS[a].limit - PLATFORMS[b].limit)[0];
  const mode = saveMode(me);
  const files = f.media_ids.map((m) => media.find((x) => x.id === m)).filter(Boolean);
  const when = fromZoned(f.date, f.time, tz);
  const past = Date.parse(when) < Date.now() - 60e3;

  const setOverride = (p, key, val) => up({ overrides: { ...f.overrides, [p]: { ...(f.overrides[p] || {}), [key]: val } } });
  const toggleAcc = (aid) => up({ account_ids: f.account_ids.includes(aid) ? f.account_ids.filter((x) => x !== aid) : [...f.account_ids, aid] });

  async function save(kind) {
    if (kind !== 'draft') {
      if (!f.account_ids.length) return toast.error('Choose where to post', 'Tick at least one account.');
      if (errors.length) return toast.error('Fix the problems first', errors[0].msg);
      if (kind === 'schedule' && past) return toast.error('That time has passed', 'Pick a later time, or use Post now.');
    } else if (!f.caption.trim() && !f.media_ids.length) return toast.error('Nothing to save yet', 'Write something or add a file.');
    setBusy(kind);
    try {
      const overrides = Object.fromEntries(Object.entries(f.overrides).filter(([p, o]) => platforms.includes(p) && (o.caption || o.title)));
      const row = {
        id: existing?.id,
        ...draft,
        overrides,
        status: kind === 'draft' ? 'draft' : 'scheduled',
        scheduled_at: kind === 'now' ? new Date().toISOString() : when,
        review_note: existing?.status === 'rejected' && kind !== 'draft' ? '' : existing?.review_note || '',
      };
      const saved = await savePost(row);
      if (saved.status === 'pending') toast.success('Sent for approval', 'A manager will check it before it goes out.');
      else if (saved.status === 'draft') toast.success('Draft saved');
      else if (kind === 'now') toast.success('Posting now', 'It goes out within a minute.');
      else toast.success('Scheduled', fmtWhen(saved.scheduled_at, tz));
      nav(saved.status === 'draft' ? '/posts?tab=drafts' : '/calendar');
    } catch (e) { toast.error('Could not save', e.message); } finally { setBusy(''); }
  }

  async function remove() {
    if (!confirm('Delete this post?')) return;
    try { await deletePost(existing.id); toast.success('Post deleted'); nav('/posts'); } catch (e) { toast.error('Could not delete', e.message); }
  }

  const quick = [
    { label: 'In 1 hour', ...nextHour(tz) },
    { label: 'Tomorrow 7 am', ymd: addDays(todayYmd(tz), 1), hm: '07:00' },
    { label: 'Tomorrow 12 pm', ymd: addDays(todayYmd(tz), 1), hm: '12:00' },
    { label: 'Tomorrow 6 pm', ymd: addDays(todayYmd(tz), 1), hm: '18:00' },
  ];

  return (
    <div className="pb-20 lg:pb-0">
      <div className="mb-5 flex items-center gap-2">
        <button type="button" onClick={() => nav(-1)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5" aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
        <h1 className="flex-1 text-2xl font-extrabold tracking-tight">{existing ? 'Edit post' : copyOf ? 'Copy of post' : 'Create post'}</h1>
        {existing && <Button variant="ghost" size="sm" onClick={remove} className="text-rose-600"><Trash2 className="h-4 w-4" /> Delete</Button>}
      </div>

      {existing?.status === 'rejected' && existing.review_note && (
        <div className="mb-4 flex gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200">
          <Undo2 className="h-5 w-5 shrink-0" /><div><p className="font-bold">Sent back by a manager</p><p>{existing.review_note}</p></div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* 1. Where */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <Step n={1}>Post to</Step>
              {accounts.length > 1 && <button type="button" className="text-sm font-semibold text-brand-700" onClick={() => up({ account_ids: f.account_ids.length === accounts.length ? [] : accounts.map((a) => a.id) })}>{f.account_ids.length === accounts.length ? 'Clear' : 'Select all'}</button>}
            </div>
            {accounts.length ? (
              <div className="flex flex-wrap gap-2">
                {accounts.map((a) => {
                  const on = f.account_ids.includes(a.id);
                  return (
                    <button type="button" key={a.id} onClick={() => toggleAcc(a.id)} aria-pressed={on} className={cx('flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm font-semibold transition', on ? 'border-brand-400 bg-brand-50 text-brand-800 dark:border-brand-500/50 dark:bg-brand-500/15 dark:text-brand-100' : 'border-slate-200 text-slate-500 opacity-70 hover:opacity-100 dark:border-white/10')}>
                      <AccountAvatar account={a} size={28} />
                      <span className="max-w-[140px] truncate">{a.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300">
                No accounts connected yet. {canManage(me) ? <Link to="/accounts" className="font-semibold text-brand-700"><AtSign className="inline h-4 w-4" /> Connect accounts</Link> : 'Ask a manager to connect them.'}
              </div>
            )}
          </Card>

          {/* 2. Text */}
          <Card className="p-4 sm:p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Step n={2}>Text</Step>
              <span className="flex-1" />
              <button type="button" onClick={() => setAi(true)} className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sun-300 to-sun-400 px-3 py-1.5 text-xs font-bold text-ink-950 shadow-sm transition hover:brightness-105"><Sparkles className="h-3.5 w-3.5" /> Write with AI</button>
              {tightest && <span className={cx('text-xs font-semibold', charCount(f.caption) > PLATFORMS[tightest].limit ? 'text-rose-600' : 'text-slate-400')}>{charCount(f.caption)} / {PLATFORMS[tightest].limit.toLocaleString()} ({PLATFORMS[tightest].name})</span>}
            </div>
            <Textarea value={f.caption} onChange={(e) => up({ caption: e.target.value })} rows={6} placeholder="What do you want to say? Add hashtags like #Kumasi" className="min-h-[150px] text-base" />
            <AIWriter open={ai} onClose={() => setAi(false)} platforms={platforms} currentText={f.caption} onUse={(o) => { up(applyOption(f, o, platforms)); setCustom(null); }} />
            {platforms.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300"><Wand2 className="h-4 w-4 text-brand-500" /> Change it for one platform <span className="font-normal text-slate-400">(optional)</span></p>
                <div className="flex flex-wrap gap-1.5">
                  {platforms.map((p) => {
                    const has = f.overrides[p]?.caption || f.overrides[p]?.title;
                    const bad = issues.some((i) => i.platform === p && i.level === 'error');
                    return (
                      <button type="button" key={p} onClick={() => setCustom(custom === p ? null : p)} className={cx('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold', custom === p ? 'border-brand-500 bg-brand-700 text-white' : 'border-slate-200 dark:border-white/10')}>
                        <PlatformIcon platform={p} size={9} /> {PLATFORMS[p].name}
                        {bad ? <AlertCircle className="h-3.5 w-3.5 text-rose-500" /> : has ? <CheckCircle2 className={cx('h-3.5 w-3.5', custom === p ? 'text-white' : 'text-emerald-500')} /> : null}
                      </button>
                    );
                  })}
                </div>
                {custom && platforms.includes(custom) && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-500/30 dark:bg-brand-500/5">
                    {PLATFORMS[custom].title && (
                      <Field label={`${PLATFORMS[custom].name} title`} right={<span className="text-xs text-slate-400">{charCount(f.overrides[custom]?.title || '')} / {PLATFORMS[custom].title}</span>}>
                        <Input value={f.overrides[custom]?.title || ''} onChange={(e) => setOverride(custom, 'title', e.target.value)} placeholder={custom === 'youtube' ? 'Video title (needed)' : 'Pin title'} />
                      </Field>
                    )}
                    <Field label={`Text for ${PLATFORMS[custom].name}`} right={<span className={cx('text-xs', charCount(textFor(draft, custom)) > PLATFORMS[custom].limit ? 'font-bold text-rose-600' : 'text-slate-400')}>{charCount(textFor(draft, custom))} / {PLATFORMS[custom].limit.toLocaleString()}</span>}>
                      <Textarea rows={4} value={f.overrides[custom]?.caption || ''} onChange={(e) => setOverride(custom, 'caption', e.target.value)} placeholder={f.caption || 'Same as the main text'} />
                    </Field>
                    {f.overrides[custom]?.caption && <button type="button" className="text-xs font-semibold text-brand-700" onClick={() => setOverride(custom, 'caption', '')}>Use the main text again</button>}
                  </div>
                )}
                {!custom && platforms.some((p) => PLATFORMS[p].title) && <p className="mt-2 text-xs text-slate-500">Tip: tap {platforms.filter((p) => PLATFORMS[p].title).map((p) => PLATFORMS[p].name).join(' or ')} to add its title.</p>}
              </div>
            )}
          </Card>

          {/* 3. Media */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <Step n={3}>Pictures & videos</Step>
              <span className="text-xs text-slate-400">{files.length} added</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {files.map((m, i) => (
                <div key={m.id} className="group relative">
                  <MediaThumb m={m} className="h-24 w-24" />
                  <button type="button" aria-label="Remove" onClick={() => up({ media_ids: f.media_ids.filter((x) => x !== m.id) })} className="absolute -right-1.5 -top-1.5 rounded-full bg-ink-900 p-1 text-white shadow"><X className="h-3 w-3" /></button>
                  {i > 0 && <button type="button" aria-label="Move earlier" onClick={() => { const a = [...f.media_ids]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; up({ media_ids: a }); }} className="absolute bottom-1 left-1 rounded-md bg-white/90 p-0.5 text-slate-700 opacity-0 shadow group-hover:opacity-100"><ChevronLeft className="h-3.5 w-3.5" /></button>}
                  {i === 0 && files.length > 1 && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] font-bold text-white">1st</span>}
                </div>
              ))}
              <button type="button" onClick={() => setPicker(true)} className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 text-xs font-semibold text-slate-500 hover:border-brand-300 hover:text-brand-600 dark:border-white/10">
                <ImagePlus className="h-6 w-6" /> Library
              </button>
              <UploadButton variant="ghost" className="!h-24 !w-24 flex-col !rounded-xl border-2 border-dashed border-slate-200 !text-xs dark:border-white/10" onDone={(rows) => up({ media_ids: [...f.media_ids, ...rows.map((r) => r.id)] })} />
            </div>
          </Card>
        </div>

        {/* Right: when + checks */}
        <div className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-4 sm:p-5">
            <div className="mb-3"><Step n={4}>When</Step></div>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={f.date} min={todayYmd(tz)} onChange={(e) => e.target.value && up({ date: e.target.value })} aria-label="Date" />
              <Input type="time" value={f.time} onChange={(e) => e.target.value && up({ time: e.target.value })} aria-label="Time" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {quick.map((q) => <button type="button" key={q.label} onClick={() => up({ date: q.ymd, time: q.hm })} className={cx('rounded-full border px-2.5 py-1 text-xs font-semibold', f.date === q.ymd && f.time === q.hm ? 'border-brand-400 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200' : 'border-slate-200 text-slate-500 dark:border-white/10')}>{q.label}</button>)}
            </div>
            <p className={cx('mt-2 flex items-center gap-1 text-xs', past ? 'font-semibold text-rose-600' : 'text-slate-500')}><Clock className="h-3.5 w-3.5" />{past ? 'That time has passed' : fmtWhen(when, tz)} · {tz.replace('_', ' ')} time</p>

            <div className="mt-4 space-y-2">
              <Button className="w-full" size="lg" loading={busy === 'schedule'} disabled={!!busy} onClick={() => save('schedule')}>
                <CalendarClock className="h-5 w-5" /> {mode === 'submit' ? 'Send for approval' : existing?.status === 'scheduled' ? 'Save changes' : 'Schedule'}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" loading={busy === 'draft'} disabled={!!busy} onClick={() => save('draft')}><FileText className="h-4 w-4" /> Save draft</Button>
                <Button variant="soft" loading={busy === 'now'} disabled={!!busy} onClick={() => save('now')}><Send className="h-4 w-4" /> Post now</Button>
              </div>
              {mode === 'submit' && <p className="text-xs text-slate-500">Your posts are checked by a manager before they go out.</p>}
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-3 font-bold">Preview</h2>
            <PostPreviews post={draft} accounts={accounts} media={media} />
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-2 font-bold">Checks</h2>
            {!platforms.length ? <p className="text-sm text-slate-500">Choose accounts to check the post against each platform's rules.</p>
              : !issues.length ? <p className="flex items-center gap-2 text-sm font-semibold text-emerald-600"><CheckCircle2 className="h-4 w-4" /> Ready for {platforms.map((p) => PLATFORMS[p].name).join(', ')}</p>
                : (
                  <ul className="space-y-2">
                    {issues.map((i, k) => (
                      <li key={k} className="flex items-start gap-2 text-sm">
                        {i.level === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
                        <span className="flex-1">{i.msg}</span>
                        <PlatformIcon platform={i.platform} size={8} />
                      </li>
                    ))}
                  </ul>
                )}
            {chosen.some((a) => a.mode === 'test') && <p className="mt-3 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">Test accounts: the post is marked as published but nothing is sent yet. Real posting is switched on when each platform approves the app.</p>}
          </Card>
        </div>
      </div>
      {/* Phone: keep the main action in reach */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-slate-200/80 bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden dark:border-white/5 dark:bg-ink-900/95">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1 text-xs">
            <p className={cx('truncate font-semibold', past ? 'text-rose-600' : 'text-ink-900 dark:text-white')}>{past ? 'That time has passed' : fmtWhen(when, tz)}</p>
            <p className={cx('truncate', errors.length ? 'text-rose-600' : 'text-slate-500')}>{!f.account_ids.length ? 'No accounts chosen' : errors.length ? `${errors.length} problem${errors.length > 1 ? 's' : ''} to fix` : `${f.account_ids.length} account${f.account_ids.length > 1 ? 's' : ''} · ready`}</p>
          </div>
          <Button loading={busy === 'schedule'} disabled={!!busy} onClick={() => save('schedule')}><CalendarClock className="h-4 w-4" /> {mode === 'submit' ? 'Send for approval' : 'Schedule'}</Button>
        </div>
      </div>
      <MediaPicker key={picker ? 'open' : 'shut'} open={picker} onClose={() => setPicker(false)} selected={f.media_ids} onChoose={(ids) => up({ media_ids: ids })} />
    </div>
  );
}
