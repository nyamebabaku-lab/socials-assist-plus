import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Pencil, Copy, Trash2, Check, Undo2, RotateCcw, ExternalLink, FlaskConical, AlertCircle, Clock, UserRound, Loader2 } from 'lucide-react';
import { useStore, deletePost, reviewPost, retryPost } from '../data/store';
import { useUi, closePost } from '../data/ui';
import { Modal, Button, StatusPill, MediaThumb, AccountAvatar, Textarea, PlatformIcon, cx } from '../components/ui';
import { toast } from '../components/toast';
import { canEdit, canManage, isSent } from '../lib/posts';
import PostPreviews from '../components/Preview';
import { PLATFORMS } from '../lib/platforms';
import { fmtWhen } from '../lib/time';

export default function PostView() {
  const id = useUi((s) => s.postId);
  const { posts, accounts, media, results, members, me, workspace } = useStore();
  const nav = useNavigate();
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState('');
  const post = posts.find((p) => p.id === id);
  const { pathname, search } = useLocation();
  useEffect(() => { closePost(); setNote(null); }, [pathname, search]);   // a new page closes the post
  if (!id) return null;
  const close = () => { setNote(null); closePost(); };
  if (!post) return <Modal open onClose={close} title="Post"><p className="text-sm text-slate-500">This post was deleted.</p></Modal>;

  const tz = workspace?.timezone || 'Africa/Accra';
  const files = post.media_ids.map((m) => media.find((x) => x.id === m)).filter(Boolean);
  const res = results.filter((r) => r.post_id === post.id);
  const author = members.find((m) => m.user_id === post.created_by);
  const approver = members.find((m) => m.user_id === post.approved_by);
  const manager = canManage(me);
  const editable = canEdit(me, post);
  const run = (k, fn, ok) => async () => {
    setBusy(k);
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error('That didn\'t work', e.message); } finally { setBusy(''); }
  };
  const go = (to) => { close(); nav(to); };
  const overrides = Object.entries(post.overrides || {}).filter(([, o]) => o.caption || o.title);

  return (
    <Modal
      open
      onClose={close}
      wide
      title={<span className="flex items-center gap-2">Post <StatusPill status={post.status} /></span>}
      footer={note != null ? (
        <>
          <Button variant="ghost" onClick={() => setNote(null)}>Cancel</Button>
          <span className="flex-1" />
          <Button variant="danger" loading={busy === 'reject'} onClick={run('reject', async () => { await reviewPost(post.id, false, note.trim()); setNote(null); }, 'Sent back to the writer')}><Undo2 className="h-4 w-4" /> Send back</Button>
        </>
      ) : (
        <>
          {(manager || (post.created_by === me.user_id && !isSent(post))) && <Button variant="ghost" className="text-rose-600" loading={busy === 'del'} onClick={run('del', async () => { if (!confirm('Delete this post?')) return; await deletePost(post.id); close(); }, '')}><Trash2 className="h-4 w-4" /></Button>}
          <Button variant="outline" onClick={() => go(`/compose?copy=${post.id}`)}><Copy className="h-4 w-4" /> Copy</Button>
          <span className="flex-1" />
          {manager && ['failed', 'partial'].includes(post.status) && <Button variant="soft" loading={busy === 'retry'} onClick={run('retry', () => retryPost(post.id), 'Trying again')}><RotateCcw className="h-4 w-4" /> Try again</Button>}
          {editable && <Button variant={post.status === 'pending' && manager ? 'outline' : 'primary'} onClick={() => go(`/compose/${post.id}`)}><Pencil className="h-4 w-4" /> Edit</Button>}
          {manager && post.status === 'pending' && (
            <>
              <Button variant="outline" className="text-orange-700" onClick={() => setNote('')}><Undo2 className="h-4 w-4" /> Send back</Button>
              <Button variant="success" loading={busy === 'ok'} onClick={run('ok', () => reviewPost(post.id, true), 'Approved and scheduled')}><Check className="h-4 w-4" /> Approve</Button>
            </>
          )}
        </>
      )}
    >
      {note != null ? (
        <div>
          <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">Tell {author?.name?.split(' ')[0] || 'them'} what to change. The post goes back to them.</p>
          <Textarea autoFocus rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please add the price and the shop address." />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />{post.status === 'published' || post.status === 'partial' ? `Went out ${fmtWhen(post.published_at, tz)}` : fmtWhen(post.scheduled_at, tz)}</span>
            {author && <span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" />By {author.name}{approver && approver.user_id !== author.user_id ? ` · approved by ${approver.name}` : ''}</span>}
          </div>
          {post.status === 'rejected' && post.review_note && <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-500/10 dark:text-orange-200"><b>Sent back:</b> {post.review_note}</p>}
          {post.status === 'pending' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{manager ? 'This post is waiting for your approval. It will go out at its time once approved.' : 'Waiting for a manager to approve it.'}</p>}

          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">{post.caption || <i className="text-slate-400">No text</i>}</p>
          {files.length > 0 && <div className="flex flex-wrap gap-2">{files.map((m) => <MediaThumb key={m.id} m={m} className="h-28 w-28" controls={m.kind === 'video' && !m.poster} />)}</div>}

          {overrides.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Own version for</p>
              {overrides.map(([p, o]) => (
                <div key={p} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold"><PlatformIcon platform={p} size={9} /> {PLATFORMS[p]?.name}</p>
                  {o.title && <p className="font-semibold">{o.title}</p>}
                  {o.caption && <p className="whitespace-pre-wrap text-slate-600 dark:text-slate-300">{o.caption}</p>}
                </div>
              ))}
            </div>
          )}

          <details className="group rounded-xl border border-slate-200 p-3 dark:border-white/10">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700 dark:text-brand-300">Preview on each platform</summary>
            <PostPreviews className="mt-3 max-w-sm" post={post} accounts={accounts} media={media} />
          </details>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Accounts</p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
              {post.account_ids.map((aid) => {
                const a = accounts.find((x) => x.id === aid);
                const r = res.find((x) => x.account_id === aid);
                return (
                  <div key={aid} className="flex items-center gap-3 p-2.5">
                    {a ? <AccountAvatar account={a} size={32} /> : <span className="h-8 w-8 rounded-full bg-slate-100" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a?.name || 'Removed account'}</p>
                      {r?.error && <p className={cx('text-xs', r.status === 'failed' ? 'text-rose-600' : 'text-amber-700 dark:text-amber-400')}><AlertCircle className="mr-1 inline h-3 w-3" />{r.status === 'failed' ? '' : 'Will try again: '}{r.error}</p>}
                    </div>
                    {r?.status === 'test' && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><FlaskConical className="h-3 w-3" /> Test — not sent</span>}
                    {r?.status === 'published' && (r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">Published <ExternalLink className="h-3 w-3" /></a> : <span className="text-xs font-semibold text-emerald-600">Published</span>)}
                    {r?.status === 'failed' && <span className="text-xs font-semibold text-rose-600">Failed</span>}
                    {(r?.status === 'queued' || r?.status === 'processing') && <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300"><Loader2 className="h-3 w-3 animate-spin" /> {r.status === 'processing' ? 'Processing…' : 'Sending…'}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
