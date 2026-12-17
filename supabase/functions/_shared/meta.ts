// Facebook Pages + Instagram (Instagram API with Facebook Login) publishing through the Graph API.
// Pure functions: the caller passes fetch and the API version, so this can be tested with a pretend server.
export type Media = { kind: 'image' | 'video'; url: string; name?: string };
export type Fetch = typeof fetch;
export class MetaError extends Error {
  constructor(message: string, public code = 0, public subcode = 0, public transient = false, public auth = false) { super(message); }
}

export const graphBase = (ver: string, host = 'graph.facebook.com') => `https://${host}/${ver}`;

/** Calls the Graph API; throws MetaError with a plain-English message. */
export async function graph(f: Fetch, url: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'POST') {
  let r: Response;
  try {
    if (method === 'GET') r = await f(`${url}${url.includes('?') ? '&' : '?'}${new URLSearchParams(params)}`);
    else r = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  } catch (e) {
    throw new MetaError(`Could not reach Facebook (${(e as Error).message})`, 0, 0, true);
  }
  const body = await r.json().catch(() => ({}));
  if (r.ok && !body.error) return body;
  const e = body.error || {};
  const code = Number(e.code) || 0, sub = Number(e.error_subcode) || 0;
  const auth = code === 190 || code === 102 || (code === 10 && /permission/i.test(e.message || '')) || code === 200 && /permission/i.test(e.message || '');
  const transient = [1, 2, 4, 17, 32, 341, 613, 9].includes(code) || r.status >= 500 || !!e.is_transient;
  const msg = code === 190 ? 'The connection to this account has expired. Connect it again in Accounts.'
    : auth ? `Facebook refused: missing permission (${e.message || code}). Connect the account again and allow all permissions.`
    : code === 368 || code === 9 ? 'Facebook is limiting posts from this account for now. Try again later.'
    : (e.error_user_msg || e.message || `Facebook error ${r.status}`);
  throw new MetaError(msg, code, sub, transient, auth);
}

const isJpeg = (m: Media) => !/\.(png|webp|gif|svg|heic|bmp)(\?|#|$)/i.test(m.url);

/** Posts to a Facebook Page. Returns { id, url }. */
export async function publishFacebook(f: Fetch, ver: string, pageId: string, token: string, text: string, media: Media[]) {
  const g = graphBase(ver);
  const videos = media.filter((m) => m.kind === 'video');
  if (videos.length && media.length > 1) throw new MetaError('A Facebook post can have one video, or pictures, but not both. Split it into two posts.');
  let id: string;
  if (videos.length) {
    const r = await graph(f, `${graphBase(ver, 'graph-video.facebook.com')}/${pageId}/videos`, { access_token: token, file_url: videos[0].url, description: text });
    id = r.id;
    return { id, url: `https://www.facebook.com/${pageId}/videos/${id}` };
  }
  if (media.length === 1) {
    const r = await graph(f, `${g}/${pageId}/photos`, { access_token: token, url: media[0].url, caption: text });
    id = r.post_id || r.id;
  } else if (media.length > 1) {
    const ids: string[] = [];
    for (const m of media.slice(0, 10)) ids.push((await graph(f, `${g}/${pageId}/photos`, { access_token: token, url: m.url, published: 'false' })).id);
    const p: Record<string, string> = { access_token: token, message: text };
    ids.forEach((x, i) => { p[`attached_media[${i}]`] = JSON.stringify({ media_fbid: x }); });
    id = (await graph(f, `${g}/${pageId}/feed`, p)).id;
  } else {
    if (!text.trim()) throw new MetaError('This post has no text or pictures.');
    id = (await graph(f, `${g}/${pageId}/feed`, { access_token: token, message: text })).id;
  }
  return { id, url: `https://www.facebook.com/${id}` };
}

export type IgState = { phase: 'children'; children: string[] } | { phase: 'container'; container: string };
export type IgStep = { done: true; id: string; url: string } | { done: false; state: IgState };

/** Starts an Instagram post: makes the media container(s). */
export async function startInstagram(f: Fetch, ver: string, igId: string, token: string, text: string, media: Media[]): Promise<IgState> {
  const g = graphBase(ver);
  if (!media.length) throw new MetaError('Instagram needs a picture or video.');
  const bad = media.find((m) => m.kind === 'image' && !isJpeg(m));
  if (bad) throw new MetaError(`Instagram only accepts JPEG pictures. "${bad.name || 'A picture'}" is not a JPEG: upload it again (the app converts new uploads to JPEG).`);
  if (media.length === 1) {
    const m = media[0];
    const p = m.kind === 'video' ? { media_type: 'REELS', video_url: m.url } : { image_url: m.url };
    const r = await graph(f, `${g}/${igId}/media`, { access_token: token, caption: text, ...p });
    return { phase: 'container', container: r.id };
  }
  const children: string[] = [];
  for (const m of media.slice(0, 10)) {
    const p = m.kind === 'video' ? { media_type: 'VIDEO', video_url: m.url } : { image_url: m.url };
    children.push((await graph(f, `${g}/${igId}/media`, { access_token: token, is_carousel_item: 'true', ...p })).id);
  }
  return { phase: 'children', children };
}

const status = async (f: Fetch, g: string, id: string, token: string) => (await graph(f, `${g}/${id}`, { access_token: token, fields: 'status_code,status' }, 'GET'));

/** Moves an Instagram post one step on: waits for processing, then publishes. */
export async function stepInstagram(f: Fetch, ver: string, igId: string, token: string, text: string, state: IgState): Promise<IgStep> {
  const g = graphBase(ver);
  if (state.phase === 'children') {
    const st = await Promise.all(state.children.map((c) => status(f, g, c, token)));
    const bad = st.find((s) => s.status_code === 'ERROR' || s.status_code === 'EXPIRED');
    if (bad) throw new MetaError(`Instagram could not process a file in this post${bad.status ? ` (${bad.status})` : ''}.`);
    if (!st.every((s) => s.status_code === 'FINISHED')) return { done: false, state };
    const r = await graph(f, `${g}/${igId}/media`, { access_token: token, media_type: 'CAROUSEL', children: state.children.join(','), caption: text });
    return { done: false, state: { phase: 'container', container: r.id } };
  }
  const s = await status(f, g, state.container, token);
  if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new MetaError(`Instagram could not process this post${s.status ? ` (${s.status})` : ''}. Check the file type and size.`);
  if (s.status_code !== 'FINISHED') return { done: false, state };
  const pub = await graph(f, `${g}/${igId}/media_publish`, { access_token: token, creation_id: state.container });
  let url = 'https://www.instagram.com/';
  try { url = (await graph(f, `${g}/${pub.id}`, { access_token: token, fields: 'permalink' }, 'GET')).permalink || url; } catch { /* link is optional */ }
  return { done: true, id: pub.id, url };
}

/** After Facebook Login: long-lived user token, then the Pages (with non-expiring Page tokens) and their Instagram accounts. */
export async function listMetaAccounts(f: Fetch, ver: string, appId: string, secret: string, redirectUri: string, code: string) {
  const g = graphBase(ver);
  const short = await graph(f, `${g}/oauth/access_token`, { client_id: appId, client_secret: secret, redirect_uri: redirectUri, code }, 'GET');
  const long = await graph(f, `${g}/oauth/access_token`, { grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: short.access_token }, 'GET');
  const items: { key: string; platform: 'facebook' | 'instagram'; external_id: string; name: string; handle: string; avatar: string | null; token: string; page_id: string; page_name: string }[] = [];
  let url = `${g}/me/accounts`;
  let params: Record<string, string> = { access_token: long.access_token, limit: '100', fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}' };
  for (let n = 0; n < 5 && url; n++) {
    const r = await graph(f, url, params, 'GET');
    for (const p of r.data || []) {
      items.push({ key: `facebook:${p.id}`, platform: 'facebook', external_id: p.id, name: p.name, handle: '', avatar: p.picture?.data?.url || null, token: p.access_token, page_id: p.id, page_name: p.name });
      const ig = p.instagram_business_account;
      if (ig?.id) items.push({ key: `instagram:${ig.id}`, platform: 'instagram', external_id: ig.id, name: ig.name || ig.username || p.name, handle: ig.username ? `@${ig.username}` : '', avatar: ig.profile_picture_url || null, token: p.access_token, page_id: p.id, page_name: p.name });
    }
    url = r.paging?.next || '';
    params = {};
  }
  return items;
}
