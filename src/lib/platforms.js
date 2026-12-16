// Everything the app knows about each social network: names, colours, text limits and media rules.
import { siFacebook, siInstagram, siTiktok, siYoutube, siX, siThreads, siPinterest, siGoogle, siLinkedin } from 'simple-icons';

const LINKEDIN_PATH = siLinkedin?.path;

/**
 * limit = most characters in the main text. title = extra title field (YouTube, Pinterest).
 * media: 'required' (needs a photo or video), 'video' (needs one video), 'image' (needs a picture), null (optional).
 * maxMedia = most files in one post. video = videos allowed.
 */
export const PLATFORMS = {
  facebook: { name: 'Facebook', short: 'FB', color: '#0866FF', path: siFacebook.path, limit: 63206, media: null, maxMedia: 10, video: true, what: 'Pages' },
  instagram: { name: 'Instagram', short: 'IG', color: '#E4405F', path: siInstagram.path, limit: 2200, media: 'required', maxMedia: 10, video: true, hashtags: 30, what: 'Business or Creator accounts' },
  tiktok: { name: 'TikTok', short: 'TT', color: '#111111', path: siTiktok.path, limit: 2200, media: 'required', maxMedia: 35, video: true, what: 'Videos and photo posts' },
  youtube: { name: 'YouTube', short: 'YT', color: '#FF0000', path: siYoutube.path, limit: 5000, title: 100, media: 'video', maxMedia: 1, video: true, what: 'Videos and Shorts' },
  x: { name: 'X', short: 'X', color: '#000000', path: siX.path, limit: 280, media: null, maxMedia: 4, video: true, what: 'Posts' },
  linkedin: { name: 'LinkedIn', short: 'in', color: '#0A66C2', path: LINKEDIN_PATH, limit: 3000, media: null, maxMedia: 9, video: true, what: 'Profiles and company pages' },
  threads: { name: 'Threads', short: 'TH', color: '#000000', path: siThreads.path, limit: 500, media: null, maxMedia: 10, video: true, what: 'Posts' },
  pinterest: { name: 'Pinterest', short: 'P', color: '#BD081C', path: siPinterest.path, limit: 500, title: 100, media: 'required', maxMedia: 1, video: true, what: 'Pins' },
  gbp: { name: 'Google Business', short: 'GB', color: '#4285F4', path: siGoogle.path, limit: 1500, media: null, maxMedia: 1, video: false, what: 'Business Profile updates' },
};
export const PLATFORM_IDS = Object.keys(PLATFORMS);

/** The text that goes to one platform (its own version if written, else the main caption). */
export function textFor(post, platform) {
  const o = post.overrides?.[platform];
  return o?.caption != null && o.caption !== '' ? o.caption : post.caption || '';
}
export const titleFor = (post, platform) => post.overrides?.[platform]?.title || '';

/** Counts like the platforms do: emoji and other wide characters count once. */
export const charCount = (s) => [...(s || '')].length;
const hashtagCount = (s) => (s.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;

/**
 * Checks a post against each chosen account's platform.
 * Returns [{ level: 'error' | 'warn', platform, msg }]. Errors stop scheduling; warnings don't.
 */
export function checkPost(post, accounts, media) {
  const out = [];
  const files = (post.media_ids || []).map((id) => media.find((m) => m.id === id)).filter(Boolean);
  const videos = files.filter((f) => f.kind === 'video').length;
  const images = files.length - videos;
  const platforms = [...new Set((post.account_ids || []).map((id) => accounts.find((a) => a.id === id)?.platform).filter(Boolean))];
  for (const p of platforms) {
    const P = PLATFORMS[p];
    const text = textFor(post, p);
    const n = charCount(text);
    const add = (level, msg) => out.push({ level, platform: p, msg });
    if (n > P.limit) add('error', `Text is ${n} characters; ${P.name} allows ${P.limit}.`);
    if (!text.trim() && !files.length) add('error', `${P.name} needs some text or a file.`);
    if (P.media === 'required' && !files.length) add('error', `${P.name} needs a photo or video.`);
    if (P.media === 'video' && !videos) add('error', `${P.name} needs a video.`);
    if (P.media === 'image' && !images) add('error', `${P.name} needs a picture.`);
    if (files.length > P.maxMedia) add('error', `${P.name} takes ${P.maxMedia === 1 ? 'one file' : `${P.maxMedia} files at most`}; this post has ${files.length}.`);
    if (videos && !P.video) add('error', `${P.name} doesn't take videos here.`);
    if (p === 'x' && videos && images) add('error', 'X can\'t mix photos and a video in one post.');
    if (p === 'x' && videos > 1) add('error', 'X takes one video per post.');
    if (P.hashtags && hashtagCount(text) > P.hashtags) add('error', `${P.name} allows ${P.hashtags} hashtags at most.`);
    if (P.title && !titleFor(post, p).trim()) add(p === 'youtube' ? 'error' : 'warn', `Add a ${P.name} title.`);
    if (P.title && charCount(titleFor(post, p)) > P.title) add('error', `${P.name} title is too long (${P.title} at most).`);
    if (P.media === null && !files.length && (p === 'facebook' || p === 'linkedin')) add('warn', `Posts with a picture usually do better on ${P.name}.`);
  }
  return out;
}
