// How a post will roughly look on each platform: text cut where the platform cuts it ("… more"),
// the picture/video shape each one uses, and titles where they show. Simplified look-alikes, not exact copies.
import { useState } from 'react';
import { Heart, MessageCircle, Send, Bookmark, Share2, ThumbsUp, Repeat2, Globe2, Music2, Play, MoreHorizontal, ExternalLink } from 'lucide-react';
import { PLATFORMS, textFor, titleFor } from '../lib/platforms';
import { Avatar, MediaThumb, PlatformIcon, cx } from './ui';

/** Where each platform folds long text behind "more" (characters). */
const FOLD = { facebook: 480, instagram: 125, tiktok: 90, youtube: 0, x: 280, linkedin: 210, threads: 500, pinterest: 100, gbp: 300 };

function Folded({ text, at, more = 'more', className, prefix }) {
  const chars = [...(text || '')];
  const lead = prefix ? <><b>{prefix}</b> </> : null;
  if (!at || chars.length <= at) return <p className={cx('whitespace-pre-wrap break-words', className)}>{lead}{text}</p>;
  return <p className={cx('whitespace-pre-wrap break-words', className)}>{lead}{chars.slice(0, at).join('').trimEnd()}… <span className="font-semibold text-slate-500">{more}</span></p>;
}
const Ago = () => <span className="text-slate-400">Just now</span>;

function Grid({ files, rounded = 'rounded-none', max = 4 }) {
  if (!files.length) return null;
  if (files.length === 1) return <MediaThumb m={files[0]} className={cx('aspect-square w-full !rounded-none', rounded)} />;
  const shown = files.slice(0, max);
  return (
    <div className={cx('grid gap-0.5 overflow-hidden', shown.length === 2 ? 'grid-cols-2' : 'grid-cols-2', rounded)}>
      {shown.map((m, i) => (
        <div key={m.id} className={cx('relative', shown.length === 3 && i === 0 && 'row-span-2')}>
          <MediaThumb m={m} className={cx('w-full !rounded-none', shown.length === 3 && i === 0 ? 'h-full' : 'aspect-square')} />
          {i === shown.length - 1 && files.length > max && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-bold text-white">+{files.length - max}</span>}
        </div>
      ))}
    </div>
  );
}

function Head({ account, sub, size = 'h-9 w-9' }) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={account.name} src={account.avatar} className={cx(size, 'text-xs')} />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[13px] font-bold text-slate-900 dark:text-white">{account.name}</p>
        <p className="truncate text-[11px] text-slate-400">{sub}</p>
      </div>
      <MoreHorizontal className="ml-auto h-4 w-4 text-slate-400" />
    </div>
  );
}

export function PlatformPreview({ platform, account, text, title, files }) {
  const handle = account.handle?.startsWith('@') ? account.handle : `@${account.name.toLowerCase().replace(/\s+/g, '')}`;
  const shell = 'overflow-hidden rounded-2xl border border-slate-200 bg-white text-[13px] text-slate-800 shadow-sm dark:border-white/10 dark:bg-ink-950 dark:text-slate-100';
  switch (platform) {
    case 'instagram':
      return (
        <div className={shell}>
          <div className="p-2.5"><Head account={{ ...account, name: handle.slice(1) }} sub="" size="h-7 w-7" /></div>
          {files.length ? <div className="relative"><MediaThumb m={files[0]} className="aspect-square w-full !rounded-none" />{files.length > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">1/{files.length}</span>}</div> : <div className="flex aspect-square items-center justify-center bg-slate-100 text-xs text-rose-600 dark:bg-white/5">Instagram needs a photo or video</div>}
          <div className="flex gap-3 px-3 pt-2.5"><Heart className="h-5 w-5" /><MessageCircle className="h-5 w-5" /><Send className="h-5 w-5" /><Bookmark className="ml-auto h-5 w-5" /></div>
          <div className="px-3 pb-3 pt-1.5"><Folded at={FOLD.instagram} prefix={handle.slice(1)} text={text} /></div>
        </div>
      );
    case 'tiktok':
    case 'youtube': {
      if (platform === 'youtube' && !(files[0]?.height > files[0]?.width)) {
        return (
          <div className={shell}>
            <div className="relative aspect-video bg-black">{files[0] ? <MediaThumb m={files[0]} className="h-full w-full !rounded-none" /> : <div className="flex h-full items-center justify-center text-xs text-rose-300">YouTube needs a video</div>}</div>
            <div className="flex gap-2.5 p-3">
              <Avatar name={account.name} className="h-8 w-8 text-[10px]" />
              <div className="min-w-0"><p className="line-clamp-2 text-sm font-bold">{title || <span className="text-rose-600">Add a YouTube title</span>}</p><p className="text-[11px] text-slate-500">{account.name} · <Ago /></p></div>
            </div>
          </div>
        );
      }
      return (
        <div className="relative mx-auto aspect-[9/16] max-h-[460px] overflow-hidden rounded-2xl bg-black text-white shadow-sm">
          {files[0] ? <MediaThumb m={files[0]} className="absolute inset-0 h-full w-full !rounded-none opacity-95" /> : <div className="flex h-full items-center justify-center p-6 text-center text-xs text-rose-300">{PLATFORMS[platform].name} needs a {platform === 'youtube' ? 'video' : 'video or photos'}</div>}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 pr-12 pt-16">
            <p className="text-[13px] font-bold">{platform === 'youtube' ? account.name : handle}</p>
            {platform === 'youtube' ? <p className="line-clamp-2 text-xs">{title || text}</p> : <Folded at={FOLD.tiktok} text={text} more="more" className="text-xs [&_span]:text-white/70" />}
            {platform === 'tiktok' && <p className="mt-1.5 flex items-center gap-1 text-[11px] text-white/80"><Music2 className="h-3 w-3" /> Original sound — {account.name}</p>}
          </div>
          <div className="absolute bottom-16 right-2 flex flex-col items-center gap-4">{[Heart, MessageCircle, Bookmark, Share2].map((I, k) => <I key={k} className="h-6 w-6 drop-shadow" />)}</div>
          {platform === 'youtube' && <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 text-[10px] font-bold">Shorts</span>}
        </div>
      );
    }
    case 'x':
    case 'threads':
      return (
        <div className={cx(shell, 'flex gap-2.5 p-3')}>
          <Avatar name={account.name} src={account.avatar} className="h-9 w-9 text-xs" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px]"><b>{platform === 'x' ? account.name : handle.slice(1)}</b> {platform === 'x' && <span className="text-slate-400">{handle} · </span>}<Ago /></p>
            <Folded at={FOLD[platform]} text={text} className="mt-0.5" />
            {files.length > 0 && <div className="mt-2"><Grid files={files} rounded="rounded-2xl border border-slate-200 dark:border-white/10" /></div>}
            <div className="mt-2.5 flex justify-between pr-6 text-slate-400">{(platform === 'x' ? [MessageCircle, Repeat2, Heart, Bookmark] : [Heart, MessageCircle, Repeat2, Send]).map((I, k) => <I key={k} className="h-4 w-4" />)}</div>
          </div>
        </div>
      );
    case 'pinterest':
      return (
        <div className="mx-auto max-w-[260px]">
          {files[0] ? <MediaThumb m={files[0]} className="aspect-[3/4] w-full !rounded-3xl" /> : <div className="flex aspect-[3/4] items-center justify-center rounded-3xl bg-slate-100 text-xs text-rose-600 dark:bg-white/5">Pinterest needs a picture or video</div>}
          <p className="mt-2 line-clamp-2 px-1 text-sm font-bold">{title || <span className="text-slate-400">No pin title</span>}</p>
          <Folded at={FOLD.pinterest} text={text} className="px-1 text-xs text-slate-500" />
          <div className="mt-1.5 flex items-center gap-1.5 px-1 text-xs font-semibold"><Avatar name={account.name} className="h-5 w-5 text-[8px]" />{account.name}</div>
        </div>
      );
    case 'gbp':
      return (
        <div className={shell}>
          <div className="p-3"><Head account={account} sub="Update · Just now" /></div>
          {files[0] && <MediaThumb m={files[0]} className="aspect-[4/3] w-full !rounded-none" />}
          <Folded at={FOLD.gbp} text={text} more="Read more" className="p-3" />
          <div className="px-3 pb-3"><span className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-sky-700 dark:border-white/20 dark:text-sky-300">Learn more <ExternalLink className="h-3 w-3" /></span></div>
        </div>
      );
    default:   // facebook, linkedin
      return (
        <div className={shell}>
          <div className="p-3"><Head account={account} sub={<span className="inline-flex items-center gap-1">Just now · <Globe2 className="h-3 w-3" /></span>} /></div>
          <Folded at={FOLD[platform]} text={text} more={platform === 'linkedin' ? '…see more' : 'See more'} className="px-3 pb-2.5" />
          <Grid files={files} max={platform === 'linkedin' ? 4 : 5} />
          <div className="flex justify-around border-t border-slate-100 py-2 text-xs font-semibold text-slate-500 dark:border-white/10">
            {(platform === 'linkedin' ? [[ThumbsUp, 'Like'], [MessageCircle, 'Comment'], [Repeat2, 'Repost'], [Send, 'Send']] : [[ThumbsUp, 'Like'], [MessageCircle, 'Comment'], [Share2, 'Share']]).map(([I, l]) => <span key={l} className="inline-flex items-center gap-1"><I className="h-4 w-4" />{l}</span>)}
          </div>
        </div>
      );
  }
}

/** Platform tabs + preview for a post (draft or saved). */
export default function PostPreviews({ post, accounts, media, className }) {
  const chosen = accounts.filter((a) => (post.account_ids || []).includes(a.id));
  const platforms = [...new Set(chosen.map((a) => a.platform))];
  const [tab, setTab] = useState(null);
  const p = platforms.includes(tab) ? tab : platforms[0];
  if (!p) return <p className={cx('text-sm text-slate-500', className)}>Choose accounts to see how the post will look.</p>;
  const files = (post.media_ids || []).map((id) => media.find((m) => m.id === id)).filter(Boolean);
  const account = chosen.find((a) => a.platform === p);
  return (
    <div className={className}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {platforms.map((x) => (
          <button type="button" key={x} onClick={() => setTab(x)} title={PLATFORMS[x].name} aria-pressed={x === p} className={cx('flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-semibold transition', x === p ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'border-slate-200 text-slate-500 dark:border-white/10')}>
            <PlatformIcon platform={x} size={8} />{x === p && PLATFORMS[x].name}
          </button>
        ))}
      </div>
      <PlatformPreview platform={p} account={account} text={textFor(post, p)} title={titleFor(post, p)} files={files} />
      {files.some((f) => f.kind === 'video') && <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400"><Play className="h-3 w-3" /> Videos show their first frame here.</p>}
    </div>
  );
}
