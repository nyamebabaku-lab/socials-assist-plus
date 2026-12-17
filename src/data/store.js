// App state. The last-seen workspace is kept on the device (IndexedDB) so the app opens instantly,
// then refreshed from the server. Changes go straight to the server (posting needs internet anyway).
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { idbStorage } from '../lib/idbStorage';
import { DEMO, STORE_KEY } from '../config';
import { live } from './live';
import { demo } from './demo';
import { isNetwork, friendly } from '../lib/supabase';
import { uid } from '../lib/format';
import { fromZoned, zoned } from '../lib/time';

export const api = DEMO ? demo : live;

const emptyWs = () => ({ workspace: null, me: null, members: [], inviteCode: '', accounts: [], media: [], posts: [], results: [], notifications: [] });
const KEEP = ['session', 'workspaces', 'wsId', 'prefs', ...Object.keys(emptyWs())];

export const useStore = create(
  persist(
    () => ({ session: null, workspaces: [], wsId: null, ...emptyWs(), prefs: { dark: null, calView: 'month' }, hydrated: false, booted: false, loading: false, online: true, error: '', uploads: [] }),
    {
      name: STORE_KEY,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => Object.fromEntries(KEEP.map((k) => [k, s[k]])),
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);
const set = (p) => useStore.setState(p);
const get = () => useStore.getState();
export const tzNow = () => get().workspace?.timezone || 'Africa/Accra';

/** Runs a server call; turns failures into friendly messages. */
async function call(fn) {
  try {
    const r = await fn();
    if (!get().online) set({ online: true });
    return r;
  } catch (e) {
    if (isNetwork(e)) set({ online: false });
    throw Object.assign(new Error(friendly(e)), { setup: !!e?.setup });
  }
}

// ------------------------------------------------------------------ session & workspaces
export async function boot() {
  try {
    const session = await api.session();
    if (!session) { set({ session: null, booted: true }); return; }
    if (get().session?.userId !== session.userId) set({ ...emptyWs(), workspaces: [], wsId: null });
    set({ session });
    await loadWorkspaces();
  } catch (e) {
    if (isNetwork(e)) set({ online: false });
  } finally {
    set({ booted: true });
  }
}

export async function loadWorkspaces() {
  const list = await call(() => api.workspaces(get().session.userId));
  let wsId = get().wsId;
  if (!list.some((w) => w.id === wsId)) wsId = list[0]?.id || null;
  set({ workspaces: list });
  if (wsId !== get().wsId) set({ ...emptyWs(), wsId });
  if (wsId) await refresh();
}

let refreshing = null;
export async function refresh() {
  const { wsId, session } = get();
  if (!wsId || !session) return;
  if (refreshing) return refreshing;
  set({ loading: true });
  refreshing = (async () => {
    try {
      await api.runDue();
      const data = await call(() => api.load(wsId, session.userId));
      if (get().wsId !== wsId) return;
      if (!data.workspace || !data.me) { set({ ...emptyWs(), wsId: null }); await loadWorkspaces(); return; }
      set({ ...data, error: '' });
    } catch (e) {
      set({ error: e.message });
    } finally {
      set({ loading: false });
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function switchWorkspace(id) {
  if (id === get().wsId) return;
  set({ ...emptyWs(), wsId: id });
  await refresh();
}

export async function signIn(email, password, create = false) {
  const session = await call(() => (create ? api.signUp(email, password) : api.signIn(email, password)));
  set({ session, ...emptyWs(), workspaces: [], wsId: null });
  await loadWorkspaces();
}
export async function signOut() {
  try { await api.signOut(); } catch { /* offline: still sign out here */ }
  set({ session: null, ...emptyWs(), workspaces: [], wsId: null });
}
export async function createWorkspace(name, myName, tz) {
  const id = await call(() => api.createWorkspace(name, myName, tz));
  set({ wsId: id });
  await loadWorkspaces();
  return id;
}
export async function joinWorkspace(code, myName) {
  const id = await call(() => api.joinWorkspace(code, myName));
  set({ wsId: id });
  await loadWorkspaces();
  return id;
}
/** Demo only: switch between the owner, manager and staff member. */
export async function viewAs(userId) {
  await demo.viewAs(userId);
  await boot();
}

// ------------------------------------------------------------------ posts
const upsertLocal = (key, row) => set({ [key]: get()[key].some((x) => x.id === row.id) ? get()[key].map((x) => (x.id === row.id ? row : x)) : [...get()[key], row] });

export async function savePost(row) {
  const saved = await call(() => api.savePost(get().wsId, { id: row.id || uid(), ...row }));
  upsertLocal('posts', saved);
  if (saved.status === 'scheduled' && Date.parse(saved.scheduled_at) <= Date.now() + 1000) setTimeout(refresh, DEMO ? 300 : 65000);
  return saved;
}
export async function deletePost(id) {
  await call(() => api.deletePost(id));
  set({ posts: get().posts.filter((p) => p.id !== id), results: get().results.filter((r) => r.post_id !== id) });
}
/** Moves a post to another day, keeping its time of day. */
export async function movePost(post, ymd) {
  const tz = tzNow();
  const hm = post.scheduled_at ? zoned(post.scheduled_at, tz).hm : '09:00';
  const at = fromZoned(ymd, hm, tz);
  const status = post.status === 'rejected' ? 'draft' : post.status;
  const before = post;
  upsertLocal('posts', { ...post, scheduled_at: at });   // show it moved straight away
  try {
    return await savePost({ id: post.id, scheduled_at: at, status });
  } catch (e) {
    upsertLocal('posts', before);
    throw e;
  }
}
export async function reviewMany(ids, ok, note) { const n = await call(() => api.reviewMany(ids, ok, note)); await refresh(); return n; }
export async function deleteMany(ids) { const n = await call(() => api.deleteMany(ids)); await refresh(); return n; }
export async function importPosts(items, opts) { const n = await call(() => api.importPosts(get().wsId, items, opts)); await refresh(); return n; }
export async function undoImport(batch) { const n = await call(() => api.undoImport(batch)); await refresh(); return n; }
export async function readNotifications(ids) {
  if (!ids.length) return;
  const at = new Date().toISOString();
  set({ notifications: get().notifications.map((n) => (ids.includes(n.id) && !n.read_at ? { ...n, read_at: at } : n)) });
  try { await api.readNotifications(ids); } catch { /* shown as read here; the server catches up next time */ }
}
export async function reviewPost(id, ok, note) { await call(() => api.review(id, ok, note)); await refresh(); }
export async function retryPost(id) { await call(() => api.retry(id)); await refresh(); }
export function duplicatePost(p) {
  return { caption: p.caption, overrides: p.overrides || {}, media_ids: p.media_ids || [], account_ids: p.account_ids || [] };
}

// ------------------------------------------------------------------ accounts
export async function addAccount(row) { const a = await call(() => api.addAccount(get().wsId, row)); upsertLocal('accounts', a); return a; }
export async function updateAccount(id, patch) { const a = await call(() => api.updateAccount(id, patch)); upsertLocal('accounts', a); return a; }
export async function deleteAccount(id) { await call(() => api.deleteAccount(id)); set({ accounts: get().accounts.filter((a) => a.id !== id) }); }

// ------------------------------------------------------------------ media library
/** Reads size / length of a picture or video before upload. */
/** PNG/WebP pictures become JPEG (Instagram only accepts JPEG); very large pictures are scaled down. */
async function toJpeg(file) {
  if (!/^image\/(png|webp|avif|bmp)$/.test(file.type) && !(file.type === 'image/jpeg' && file.size > 8e6)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    return blob ? new File([blob], file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

function probe(file) {
  const kind = file.type.startsWith('video/') ? 'video' : 'image';
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const done = (m) => { URL.revokeObjectURL(url); resolve({ kind, ...m }); };
    if (kind === 'image') {
      const img = new Image();
      img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => done({});
      img.src = url;
    } else {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => done({ width: v.videoWidth, height: v.videoHeight, duration: Math.round(v.duration * 10) / 10 });
      v.onerror = () => done({});
      v.src = url;
    }
    setTimeout(() => done({}), 8000);
  });
}

export async function uploadFiles(files, maxBytes) {
  const out = [];
  for (const file of files) {
    const id = uid();
    if (!/^(image|video)\//.test(file.type)) throw new Error(`${file.name}: only pictures and videos can be added`);
    if (file.size > maxBytes) throw new Error(`${file.name} is too big (50 MB at most)`);
    set({ uploads: [...get().uploads, { id, name: file.name }] });
    try {
      const ready = await toJpeg(file);
      const meta = await probe(ready);
      const row = await call(() => api.upload(get().wsId, ready, meta));
      set({ media: [row, ...get().media] });
      out.push(row);
    } finally {
      set({ uploads: get().uploads.filter((u) => u.id !== id) });
    }
  }
  return out;
}
export async function deleteMedia(m) { await call(() => api.deleteMedia(m)); set({ media: get().media.filter((x) => x.id !== m.id) }); }

// ------------------------------------------------------------------ workspace & team
export async function updateWorkspace(patch) {
  await call(() => api.updateWorkspace(get().wsId, patch));
  set({ workspace: { ...get().workspace, ...patch }, workspaces: get().workspaces.map((w) => (w.id === get().wsId ? { ...w, ...patch } : w)) });
}
export async function deleteWorkspace() {
  await call(() => api.deleteWorkspace(get().wsId));
  set({ ...emptyWs(), wsId: null });
  await loadWorkspaces();
}
export async function updateMember(userId, patch) {
  await call(() => api.updateMember(get().wsId, userId, patch));
  set({ members: get().members.map((m) => (m.user_id === userId ? { ...m, ...patch } : m)) });
  if (userId === get().session.userId) await refresh();
}
export async function removeMember(userId) {
  await call(() => api.removeMember(get().wsId, userId));
  if (userId === get().session.userId) { set({ ...emptyWs(), wsId: null }); await loadWorkspaces(); return; }
  set({ members: get().members.filter((m) => m.user_id !== userId) });
}
export async function newInvite() { const code = await call(() => api.newInvite(get().wsId)); set({ inviteCode: code }); }
export const setPrefs = (p) => set({ prefs: { ...get().prefs, ...p } });

// ------------------------------------------------------------------ AI writer
export const aiWrite = (req) => call(() => api.aiWrite(get().wsId, req));
export const aiUsed = () => api.aiUsed(get().wsId).catch(() => null);

// ------------------------------------------------------------------ connecting Facebook & Instagram
export const metaStart = () => call(() => api.metaStart(get().wsId));
export const metaList = (id) => call(() => api.metaList(id));
export async function metaFinish(id, keys) { const r = await call(() => api.metaFinish(id, keys)); await refresh(); return r; }
