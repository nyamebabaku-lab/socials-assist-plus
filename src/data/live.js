// Live backend: Supabase (schema "socialsplus"). Same shape as demo.js.
import { supabase } from '../lib/supabase';
import { BUCKET } from '../config';
import { uid } from '../lib/format';

async function must(p) {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}
async function all(q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await must(q().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
const POST_FIELDS = ['caption', 'overrides', 'media_ids', 'account_ids', 'scheduled_at', 'status', 'review_note', 'label'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));

/** Calls one of our Edge Functions and turns its { error } reply into a plain message. */
async function fn(name, body, offline = 'Could not reach the server. Check your internet.') {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let msg = error.message, extra = {};
    try { extra = await error.context.json(); msg = extra.error || msg; } catch { /* not JSON */ }
    if (/Failed to send|NetworkError|fetch/i.test(msg)) msg = offline;
    throw Object.assign(new Error(msg), { setup: !!extra.setup });
  }
  return data;
}

export const live = {
  async session() {
    const { data } = await supabase.auth.getSession();
    const u = data.session?.user;
    return u ? { userId: u.id, email: u.email } : null;
  },
  async signIn(email, password) {
    const r = await must(supabase.auth.signInWithPassword({ email: email.trim(), password }));
    return { userId: r.user.id, email: r.user.email };
  },
  async signUp(email, password) {
    const r = await must(supabase.auth.signUp({ email: email.trim(), password }));
    if (!r.session) throw new Error('Account made — check your email to confirm it, then sign in.');
    return { userId: r.user.id, email: r.user.email };
  },
  async signOut() { await supabase.auth.signOut(); },
  async changePassword(pw) { await must(supabase.auth.updateUser({ password: pw })); },

  /** Workspaces this person belongs to, with their role in each. */
  async workspaces(userId) {
    const mine = await must(supabase.from('members').select('workspace_id, role, status').eq('user_id', userId).eq('status', 'active'));
    if (!mine.length) return [];
    const ws = await must(supabase.from('workspaces').select('*').in('id', mine.map((m) => m.workspace_id)).order('name'));
    return ws.map((w) => ({ ...w, role: mine.find((m) => m.workspace_id === w.id)?.role }));
  },
  createWorkspace: (name, myName, tz) => must(supabase.rpc('create_workspace', { p_name: name, p_my_name: myName, p_timezone: tz })),
  joinWorkspace: (code, myName) => must(supabase.rpc('join_workspace', { p_code: code, p_my_name: myName })),

  /** Everything in one workspace. */
  async load(wsId, userId) {
    const [ws, members, accounts, media, posts, results] = await Promise.all([
      must(supabase.from('workspaces').select('*').eq('id', wsId)),
      must(supabase.from('members').select('*').eq('workspace_id', wsId).order('name')),
      must(supabase.from('accounts').select('*').eq('workspace_id', wsId).order('created_at')),
      all(() => supabase.from('media').select('*').eq('workspace_id', wsId).order('created_at', { ascending: false }).order('id')),
      all(() => supabase.from('posts').select('*').eq('workspace_id', wsId).order('scheduled_at', { nullsFirst: false }).order('id')),
      all(() => supabase.from('post_results').select('*').eq('workspace_id', wsId).order('at').order('id')),
    ]);
    const notifications = await must(supabase.from('notifications').select('*').eq('workspace_id', wsId).eq('user_id', userId).order('created_at', { ascending: false }).limit(60));
    const me = members.find((m) => m.user_id === userId) || null;
    let inviteCode = '';
    if (me && me.role !== 'staff') inviteCode = (await must(supabase.from('workspace_secrets').select('invite_code').eq('workspace_id', wsId)))[0]?.invite_code || '';
    return { workspace: ws[0] || null, members, me, inviteCode, accounts, media, posts, results, notifications };
  },

  async savePost(wsId, row) {
    const exists = row.id && (await must(supabase.from('posts').select('id').eq('id', row.id))).length;
    if (exists) return (await must(supabase.from('posts').update(pick(row, POST_FIELDS)).eq('id', row.id).select()))[0];
    return (await must(supabase.from('posts').insert({ id: row.id || uid(), workspace_id: wsId, ...pick(row, POST_FIELDS) }).select()))[0];
  },
  async deletePost(id) {
    const r = await must(supabase.from('posts').delete().eq('id', id).select('id'));
    if (!r.length) throw new Error('You are not allowed to delete this post');
  },
  review: (id, ok, note) => must(supabase.rpc('review_post', { p_id: id, p_ok: ok, p_note: note || '' })),
  retry: (id) => must(supabase.rpc('retry_post', { p_id: id })),

  reviewMany: (ids, ok, note) => must(supabase.rpc('review_many', { p_ids: ids, p_ok: ok, p_note: note || '' })),
  async deleteMany(ids) {
    let n = 0;
    for (let i = 0; i < ids.length; i += 100) n += (await must(supabase.from('posts').delete().in('id', ids.slice(i, i + 100)).select('id'))).length;
    return n;
  },

  /**
   * Saves imported rows as posts in one batch. items: [{ caption, scheduled_at, account_ids, mediaRefs, overrides, label }].
   * Web links not yet in the library are added to it. Returns the number of posts made.
   */
  async importPosts(wsId, items, { batch, status, onProgress }) {
    const urls = [...new Set(items.flatMap((it) => it.mediaRefs.filter((m) => !m.id && /^https?:/i.test(m.ref)).map((m) => m.ref)))];
    const ids = {};
    for (let i = 0; i < urls.length; i += 100) {
      const chunk = urls.slice(i, i + 100).map((u) => { const r = items.flatMap((it) => it.mediaRefs).find((m) => m.ref === u); return { workspace_id: wsId, kind: r.kind, url: u, path: null, name: r.name.slice(0, 200), size: 0 }; });
      for (const m of await must(supabase.from('media').insert(chunk).select('id, url'))) ids[m.url] = m.id;
    }
    const rows = items.map((it) => ({
      id: uid(), workspace_id: wsId, caption: it.caption, overrides: it.overrides || {}, label: it.label || '',
      media_ids: it.mediaRefs.map((m) => m.id || ids[m.ref]).filter(Boolean), account_ids: it.account_ids,
      scheduled_at: it.scheduled_at, status, import_batch: batch,
    }));
    let done = 0;
    for (let i = 0; i < rows.length; i += 50) {
      await must(supabase.from('posts').insert(rows.slice(i, i + 50)));
      done += Math.min(50, rows.length - i);
      onProgress?.(done, rows.length);
    }
    await supabase.rpc('notify_import', { p_batch: batch });
    return done;
  },
  async undoImport(batch) {
    const r = await must(supabase.from('posts').delete().eq('import_batch', batch).not('status', 'in', '(publishing,published,partial)').select('id'));
    return r.length;
  },
  readNotifications: (ids) => must(supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids).is('read_at', null)),

  addAccount: async (wsId, row) => (await must(supabase.from('accounts').insert({ workspace_id: wsId, ...pick(row, ['platform', 'name', 'handle', 'avatar', 'mode']) }).select()))[0],
  updateAccount: async (id, patch) => (await must(supabase.from('accounts').update(pick(patch, ['name', 'handle', 'avatar'])).eq('id', id).select()))[0],
  deleteAccount: (id) => must(supabase.from('accounts').delete().eq('id', id)),

  /** Uploads a file to the library. meta = { kind, width, height, duration }. */
  async upload(wsId, file, meta) {
    const ext = (file.name.split('.').pop() || (meta.kind === 'video' ? 'mp4' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    const path = `${wsId}/${uid()}.${ext}`;
    await must(supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false }));
    const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    try {
      return (await must(supabase.from('media').insert({ workspace_id: wsId, kind: meta.kind, url, path, name: file.name.slice(0, 200), size: file.size, width: meta.width || null, height: meta.height || null, duration: meta.duration || null }).select()))[0];
    } catch (e) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw e;
    }
  },
  async deleteMedia(m) {
    await must(supabase.from('media').delete().eq('id', m.id));
    if (m.path) await supabase.storage.from(BUCKET).remove([m.path]);
  },

  updateWorkspace: (id, patch) => must(supabase.from('workspaces').update(pick(patch, ['name', 'timezone', 'color', 'brand_voice'])).eq('id', id)),
  async metaStart(wsId) { return fn('socialsplus-connect', { action: 'start', workspace_id: wsId, return_to: `${location.origin}${location.pathname}` }); },
  metaList: (id) => fn('socialsplus-connect', { action: 'list', id }),
  metaFinish: (id, keys) => fn('socialsplus-connect', { action: 'finish', id, keys }),
  aiUsed: (wsId) => must(supabase.rpc('ai_used', { ws: wsId })),
  aiWrite: (wsId, req) => fn('socialsplus-ai', { ...req, workspace_id: wsId }, 'Could not reach the AI writer. Check your internet.'),
  async deleteWorkspace(id) {
    const files = await all(() => supabase.from('media').select('path').eq('workspace_id', id).order('id'));
    const r = await must(supabase.from('workspaces').delete().eq('id', id).select('id'));
    if (!r.length) throw new Error('Only an owner can delete the workspace');
    const paths = files.map((f) => f.path).filter(Boolean);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
  },
  updateMember: (wsId, userId, patch) => must(supabase.from('members').update(pick(patch, ['role', 'needs_approval', 'status', 'name'])).eq('workspace_id', wsId).eq('user_id', userId)),
  async removeMember(wsId, userId) {
    const r = await must(supabase.from('members').delete().eq('workspace_id', wsId).eq('user_id', userId).select('user_id'));
    if (!r.length) throw new Error('You are not allowed to remove this person');
  },
  async newInvite(wsId) {
    const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    await must(supabase.from('workspace_secrets').update({ invite_code: code }).eq('workspace_id', wsId));
    return code;
  },
  async runDue() { /* the server does this every minute */ },
};
