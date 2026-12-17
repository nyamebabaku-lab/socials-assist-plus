import { Clock, UserRound, Check } from 'lucide-react';
import { useStore } from '../data/store';
import { openPost } from '../data/ui';
import { MediaThumb, PlatformIcon, StatusPill, cx } from './ui';
import { fmtWhen } from '../lib/time';

/** Platform marks for the accounts a post goes to (one per platform, with a count when more). */
export function PostPlatforms({ post, size = 11, max = 6 }) {
  const accounts = useStore((s) => s.accounts);
  const ps = [...new Set((post.account_ids || []).map((id) => accounts.find((a) => a.id === id)?.platform).filter(Boolean))];
  return (
    <span className="inline-flex items-center -space-x-1">
      {ps.slice(0, max).map((p) => <PlatformIcon key={p} platform={p} size={size} className="ring-2 ring-white dark:ring-ink-900" />)}
      {ps.length > max && <span className="pl-2 text-xs font-semibold text-slate-400">+{ps.length - max}</span>}
    </span>
  );
}

export default function PostRow({ post, showAuthor, className, right, selecting, checked, onCheck }) {
  const { media, members, workspace } = useStore();
  const tz = workspace?.timezone || 'Africa/Accra';
  const m = media.find((x) => x.id === post.media_ids?.[0]);
  const author = members.find((x) => x.user_id === post.created_by);
  return (
    <button type="button" onClick={() => (selecting ? onCheck(!checked) : openPost(post.id))} aria-pressed={selecting ? !!checked : undefined} className={cx('flex w-full items-start gap-3 rounded-2xl p-3 text-left transition hover:bg-slate-50 dark:hover:bg-white/5', checked && 'bg-brand-50 dark:bg-brand-500/10', className)}>
      {selecting && <span className={cx('mt-4 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2', checked ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 dark:border-white/20')}>{checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>}
      {m ? <MediaThumb m={m} className="h-14 w-14 shrink-0" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-50 to-sun-100 text-lg font-extrabold text-brand-700 dark:from-brand-500/20 dark:to-sun-500/10">Aa</span>}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium text-slate-800 dark:text-slate-100">{post.caption || <i className="text-slate-400">No text</i>}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <PostPlatforms post={post} />
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{fmtWhen(post.published_at && post.status !== 'scheduled' ? post.published_at : post.scheduled_at, tz)}</span>
          {showAuthor && author && <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5" />{author.name}</span>}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <StatusPill status={post.status} />
        {right}
      </span>
    </button>
  );
}
