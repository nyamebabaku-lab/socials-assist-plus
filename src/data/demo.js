// Demo backend: a pretend server kept on this device (IndexedDB). Same shape as live.js.
// The demo has three people so approvals can be tried: switch "Viewing as" in Settings.
import { idbStorage } from '../lib/idbStorage';
import { uid } from '../lib/format';
import { applyRules, outcome, SENT } from '../lib/posts';
import { fromZoned, todayYmd, addDays } from '../lib/time';
import { demoWrite } from '../lib/ai';

const KEY = 'sap-demo-db';
const TZ = 'Africa/Accra';
export const DEMO_PEOPLE = [
  { user_id: 'demo-ama', name: 'Ama Owusu', email: 'ama@asantebakery.demo', role: 'owner' },
  { user_id: 'demo-kofi', name: 'Kofi Mensah', email: 'kofi@asantebakery.demo', role: 'manager' },
  { user_id: 'demo-esi', name: 'Esi Boateng', email: 'esi@asantebakery.demo', role: 'staff' },
];

let db = null;
let me = 'demo-ama';
let metaWs = null;   // workspace of the pretend Facebook Login in progress
const now = () => new Date().toISOString();
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const save = () => idbStorage.setItem(KEY, JSON.stringify(db));

function seed() {
  const W = 'demo-ws-bakery';
  const W2 = 'demo-ws-gym';
  const t0 = todayYmd(TZ);
  const at = (d, hm) => fromZoned(addDays(t0, d), hm, TZ);
  const acc = (id, platform, name, handle, extra = {}) => ({ id, workspace_id: W, platform, name, handle, avatar: null, mode: 'test', status: 'ok', created_at: now(), updated_at: now(), ...extra });
  const accounts = [
    acc('a-fb', 'facebook', 'Asante Bakery', 'facebook.com/asantebakery'),
    acc('a-ig', 'instagram', 'asantebakery', '@asantebakery'),
    acc('a-tt', 'tiktok', 'Asante Bakery', '@asante.bakes'),
    acc('a-yt', 'youtube', 'Asante Bakery TV', '@asantebakerytv'),
    acc('a-x', 'x', 'Asante Bakery', '@asantebakery'),
    acc('a-li', 'linkedin', 'Asante Bakery Ltd', 'linkedin.com/company/asante-bakery'),
    acc('a-th', 'threads', 'asantebakery', '@asantebakery'),
    acc('a-pin', 'pinterest', 'Asante Bakery', 'pinterest.com/asantebakery', { mode: 'live', status: 'expired' }),
    acc('a-gbp', 'gbp', 'Asante Bakery — Adum', 'Kumasi'),
    { id: 'g-ig', workspace_id: W2, platform: 'instagram', name: 'kumasifit', handle: '@kumasifit', avatar: null, mode: 'test', status: 'ok', created_at: now(), updated_at: now() },
  ];
  const md = (id, file, name, kind = 'image', extra = {}) => ({ id, workspace_id: W, kind, url: `samples/${file}.svg`, path: null, name, size: 180000 + id.length * 9000, width: 1080, height: 1080, created_by: 'demo-ama', created_at: at(-10, '08:00'), ...extra });
  const media = [
    md('m-bread', 'bread', 'sugar-bread.jpg'), md('m-pie', 'meatpie', 'meat-pie-friday.jpg'), md('m-cake', 'cake', 'birthday-cakes.jpg'),
    md('m-dough', 'doughnut', 'doughnut-box.jpg'), md('m-xmas', 'christmas', 'christmas-orders.jpg'), md('m-team', 'team', 'meet-the-bakers.jpg'),
    md('m-vid', 'video', 'how-we-bake.mp4', 'video', { poster: 'samples/video.svg', duration: 58, width: 1080, height: 1920, size: 14800000 }),
  ];
  const P = (d, hm, caption, account_ids, media_ids, status, by = 'demo-ama', extra = {}) => ({
    id: uid(), workspace_id: W, caption, overrides: {}, media_ids, account_ids, scheduled_at: d == null ? null : at(d, hm), status, review_note: '',
    created_by: by, approved_by: status === 'scheduled' || SENT.includes(status) ? 'demo-ama' : null, approved_at: null, published_at: SENT.includes(status) ? at(d, hm) : null,
    created_at: at(-12, '10:00'), updated_at: at(-12, '10:00'), ...extra,
  });
  const all = ['a-fb', 'a-ig', 'a-x', 'a-th'];
  const posts = [
    P(-6, '07:00', 'Good morning Kumasi! ☀️ Fresh sugar bread is out of the oven. Come early — it goes fast. #AsanteBakery #Kumasi', all, ['m-bread'], 'published'),
    P(-4, '12:00', 'Meat Pie Friday is here 🥧 Buy 3, get 1 free at all our shops today only!', ['a-fb', 'a-ig', 'a-tt'], ['m-pie'], 'published'),
    P(-3, '18:30', 'Meet the hands behind your bread 👩🏾‍🍳 Our bakers start at 3 am every day so you get it fresh.', ['a-fb', 'a-ig', 'a-li'], ['m-team'], 'published'),
    P(-2, '09:00', 'Birthday coming up? 🎂 Order your cake 2 days ahead — call or WhatsApp 024 000 0000.', ['a-fb', 'a-ig', 'a-pin'], ['m-cake'], 'partial'),
    P(-1, '16:00', 'Doughnut box 🍩 12 for GH₵ 60. Perfect for the office!', ['a-fb', 'a-ig', 'a-x'], ['m-dough'], 'published'),
    P(0, '17:00', 'Christmas orders are OPEN 🎄 Fruit cakes, cookies and hampers. Order before 20 December.', ['a-fb', 'a-ig', 'a-th', 'a-gbp'], ['m-xmas'], 'scheduled'),
    P(1, '07:00', 'Fresh bread, fresh start. What are you having for breakfast today? 🍞', all, ['m-bread'], 'scheduled'),
    P(1, '19:00', 'How we bake 60 loaves before sunrise 🎬', ['a-yt', 'a-tt', 'a-ig'], ['m-vid'], 'scheduled', 'demo-ama', { overrides: { youtube: { title: 'How we bake 60 loaves before sunrise | Asante Bakery' } } }),
    P(2, '12:00', 'Lunch special: meat pie + Malta for GH₵ 25 🥧', ['a-fb', 'a-ig', 'a-x'], ['m-pie'], 'scheduled', 'demo-kofi'),
    P(3, '09:00', 'Our Christmas hampers are going fast 🎁 Only 40 left!', ['a-fb', 'a-ig', 'a-tt', 'a-li'], ['m-xmas'], 'pending', 'demo-esi'),
    P(4, '15:00', 'Weekend doughnut deal 🍩 Bring a friend!', ['a-ig', 'a-tt'], ['m-dough'], 'pending', 'demo-esi'),
    P(5, '08:00', 'Cake tasting this Saturday from 10 am. Free for everyone 🎂', ['a-fb', 'a-ig'], ['m-cake'], 'rejected', 'demo-esi', { review_note: 'Please add the shop address and change to 11 am.' }),
    P(6, '07:30', 'Thank you for 10,000 followers! 💛 A free doughnut with any order this week.', all, ['m-dough'], 'scheduled'),
    P(8, '12:00', 'Merry Christmas from all of us at Asante Bakery 🎄', [...all, 'a-li', 'a-gbp'], ['m-xmas'], 'scheduled'),
    P(10, '10:00', 'We are open on Boxing Day from 8 am to 4 pm.', ['a-fb', 'a-gbp', 'a-x'], [], 'scheduled', 'demo-kofi'),
    P(13, '09:00', 'New year, new treats. Something special is coming on 2 January… 👀', ['a-fb', 'a-ig', 'a-tt', 'a-th'], [], 'scheduled'),
    P(null, '', 'Idea: behind-the-scenes video of the morning bake for TikTok', ['a-tt'], [], 'draft'),
    P(null, '', 'Valentine\'s cake promo — needs photos', ['a-fb', 'a-ig'], ['m-cake'], 'draft', 'demo-esi'),
  ];
  const results = [];
  for (const p of posts.filter((x) => SENT.includes(x.status))) {
    for (const a of p.account_ids) {
      const A = accounts.find((x) => x.id === a);
      const fail = A.mode === 'live';
      results.push({ id: uid(), post_id: p.id, workspace_id: W, account_id: a, platform: A.platform, status: fail ? 'failed' : 'test', external_id: null, url: null, error: fail ? 'Pinterest connection expired — reconnect the account' : null, at: p.scheduled_at });
    }
  }
  return {
    workspaces: [
      { id: W, name: 'Asante Bakery', timezone: TZ, color: '#0f766e', brand_voice: 'Family bakery in Kumasi since 2009. Fresh bread, meat pies, cakes to order. Warm and homely, a little playful. We deliver in Kumasi. Order by WhatsApp.', ai_monthly_limit: 300, created_by: 'demo-ama', created_at: at(-30, '09:00'), updated_at: now() },
      { id: W2, name: 'Kumasi Fitness Club', timezone: TZ, color: '#f59e0b', created_by: 'demo-ama', created_at: at(-20, '09:00'), updated_at: now() },
    ],
    secrets: { [W]: 'BAKE24', [W2]: 'FIT777' },
    members: [
      ...DEMO_PEOPLE.map((p) => ({ workspace_id: W, ...p, needs_approval: p.role === 'staff', status: 'active', created_at: at(-30, '09:00') })),
      { workspace_id: W2, ...DEMO_PEOPLE[0], needs_approval: false, status: 'active', created_at: at(-20, '09:00') },
    ],
    accounts, media, posts, results,
    notifications: [
      ...posts.filter((p) => p.status === 'pending').flatMap((p) => ['demo-ama', 'demo-kofi'].map((u) => ({ id: uid(), workspace_id: W, user_id: u, kind: 'pending', post_id: p.id, title: 'Esi Boateng sent a post for approval', body: short(p.caption), read_at: null, created_at: at(-1, '15:00') }))),
      ...posts.filter((p) => p.status === 'partial').map((p) => ({ id: uid(), workspace_id: W, user_id: 'demo-ama', kind: 'failed', post_id: p.id, title: 'A post only partly went out', body: short(p.caption), read_at: null, created_at: p.scheduled_at })),
      ...posts.filter((p) => p.status === 'rejected').map((p) => ({ id: uid(), workspace_id: W, user_id: 'demo-esi', kind: 'rejected', post_id: p.id, title: 'Your post was sent back', body: p.review_note, read_at: null, created_at: at(-1, '10:00') })),
    ],
  };
}

const short = (t) => (t.length > 80 ? `${t.slice(0, 77)}…` : t || '(no text)');
/** Same alerts the server's post_alerts trigger makes. */
function alert(p, oldStatus, actor) {
  if (oldStatus === p.status) return;
  const W = p.workspace_id;
  const name = (u) => db.members.find((m) => m.workspace_id === W && m.user_id === u)?.name || 'Someone';
  const push = (user_id, kind, title, body) => db.notifications.push({ id: uid(), workspace_id: W, user_id, kind, post_id: p.id, title, body, read_at: null, created_at: now() });
  const managers = (skip) => db.members.filter((m) => m.workspace_id === W && m.status === 'active' && m.role !== 'staff' && m.user_id !== skip).map((m) => m.user_id);
  if (p.status === 'pending' && !p.import_batch) managers(p.created_by).forEach((u) => push(u, 'pending', `${name(p.created_by)} sent a post for approval`, short(p.caption)));
  else if (oldStatus === 'pending' && p.status === 'scheduled' && p.created_by !== actor) push(p.created_by, 'approved', 'Your post was approved', short(p.caption));
  else if (p.status === 'rejected' && p.created_by !== actor) push(p.created_by, 'rejected', 'Your post was sent back', p.review_note || short(p.caption));
  else if (p.status === 'failed' || p.status === 'partial') {
    const t = p.status === 'failed' ? 'didn\'t go out' : 'only partly went out';
    managers(p.created_by).forEach((u) => push(u, 'failed', `A post ${t}`, short(p.caption)));
    if (p.created_by) push(p.created_by, 'failed', `Your post ${t}`, short(p.caption));
  }
}

async function open() {
  if (db) return db;
  try { db = JSON.parse((await idbStorage.getItem(KEY)) || 'null'); } catch { db = null; }
  if (!db?.workspaces) { db = seed(); await save(); }
  db.notifications ||= [];
  return db;
}
const member = (wsId, userId = me) => db.members.find((m) => m.workspace_id === wsId && m.user_id === userId && m.status === 'active');
const mustMember = (wsId) => { const m = member(wsId); if (!m) throw new Error('You are not in this workspace'); return m; };
const mustManager = (wsId) => { const m = mustMember(wsId); if (m.role === 'staff') throw new Error('Only a manager can do that'); return m; };

export const demo = {
  /** Demo only: whose eyes the app is seen through. */
  async viewAs(userId) { me = userId; await idbStorage.setItem('sap-demo-me', userId); },
  async session() {
    await open();
    me = (await idbStorage.getItem('sap-demo-me')) || me;
    const p = DEMO_PEOPLE.find((x) => x.user_id === me) || DEMO_PEOPLE[0];
    return { userId: p.user_id, email: p.email, demo: true };
  },
  async signIn() { return demo.session(); },
  async signUp() { return demo.session(); },
  async signOut() {},
  async changePassword() {},
  async reset() { db = seed(); me = 'demo-ama'; await save(); await idbStorage.setItem('sap-demo-me', me); },

  async workspaces(userId) {
    await open();
    return db.workspaces.filter((w) => member(w.id, userId)).map((w) => ({ ...w, role: member(w.id, userId).role })).sort((a, b) => a.name.localeCompare(b.name));
  },
  async createWorkspace(name, myName, tz) {
    await open(); await wait();
    const id = uid();
    db.workspaces.push({ id, name: name.trim(), timezone: tz || TZ, color: '#0f766e', created_by: me, created_at: now(), updated_at: now() });
    db.secrets[id] = Math.random().toString(36).slice(2, 8).toUpperCase();
    const p = DEMO_PEOPLE.find((x) => x.user_id === me);
    db.members.push({ workspace_id: id, user_id: me, name: myName || p?.name || '', email: p?.email || '', role: 'owner', needs_approval: false, status: 'active', created_at: now() });
    await save();
    return id;
  },
  async joinWorkspace(code) {
    await open(); await wait();
    const id = Object.keys(db.secrets).find((k) => db.secrets[k] === code.trim().toUpperCase());
    if (!id) throw new Error('That invite code is not right');
    if (!member(id)) {
      const p = DEMO_PEOPLE.find((x) => x.user_id === me);
      db.members.push({ workspace_id: id, user_id: me, name: p?.name || '', email: p?.email || '', role: 'staff', needs_approval: true, status: 'active', created_at: now() });
      await save();
    }
    return id;
  },

  async load(wsId, userId) {
    await open(); await wait(60);
    const meRow = member(wsId, userId) || null;
    if (!meRow) return { workspace: null, members: [], me: null, inviteCode: '', accounts: [], media: [], posts: [], results: [], notifications: [] };
    const f = (list) => list.filter((x) => x.workspace_id === wsId);
    return {
      workspace: db.workspaces.find((w) => w.id === wsId) || null,
      members: f(db.members).sort((a, b) => a.name.localeCompare(b.name)),
      me: meRow,
      inviteCode: meRow.role === 'staff' ? '' : db.secrets[wsId],
      accounts: f(db.accounts), media: f(db.media).sort((a, b) => b.created_at.localeCompare(a.created_at)), posts: f(db.posts), results: f(db.results),
      notifications: f(db.notifications).filter((n) => n.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 60),
    };
  },

  async savePost(wsId, row) {
    await open(); await wait();
    const m = mustMember(wsId);
    const old = db.posts.find((p) => p.id === row.id && p.workspace_id === wsId) || null;
    for (const a of row.account_ids || []) if (!(old?.account_ids || []).includes(a) && !db.accounts.some((x) => x.id === a && x.workspace_id === wsId)) throw new Error('One of the chosen accounts is not in this workspace');
    const defaults = old ? {} : { overrides: {}, media_ids: [], account_ids: [], review_note: '', caption: '', status: 'draft', scheduled_at: null };   // only for new posts
    const next = applyRules(m, old, { ...defaults, ...row, workspace_id: wsId });
    next.updated_at = now();
    const was = old?.status;
    if (old) Object.assign(old, next);
    else db.posts.push({ ...next, id: row.id || uid(), created_at: now() });
    alert(old || db.posts[db.posts.length - 1], was, me);
    await save();
    return { ...(old || db.posts[db.posts.length - 1]) };
  },
  async deletePost(id) {
    await open(); await wait();
    const p = db.posts.find((x) => x.id === id);
    if (!p) return;
    const m = mustMember(p.workspace_id);
    if (m.role === 'staff' && (p.created_by !== me || SENT.includes(p.status))) throw new Error('You are not allowed to delete this post');
    db.posts = db.posts.filter((x) => x.id !== id);
    db.results = db.results.filter((r) => r.post_id !== id);
    await save();
  },
  async review(id, ok, note) {
    await open(); await wait();
    const p = db.posts.find((x) => x.id === id);
    mustManager(p.workspace_id);
    if (p.status !== 'pending') throw new Error('This post is not waiting for approval');
    Object.assign(p, ok ? { status: 'scheduled', review_note: '', approved_by: me, approved_at: now() } : { status: 'rejected', review_note: note || '' }, { updated_at: now() });
    alert(p, 'pending', me);
    await save();
  },
  async retry(id) {
    await open(); await wait();
    const p = db.posts.find((x) => x.id === id);
    mustManager(p.workspace_id);
    if (!['failed', 'partial'].includes(p.status)) throw new Error('Only failed posts can be retried');
    db.results = db.results.filter((r) => !(r.post_id === id && r.status === 'failed'));
    p.status = 'scheduled';
    p.scheduled_at = new Date(Math.max(Date.parse(p.scheduled_at || now()), Date.now())).toISOString();
    await save();
    await demo.runDue();
  },

  async reviewMany(ids, ok, note) {
    let n = 0;
    for (const id of ids) if (db.posts.find((p) => p.id === id)?.status === 'pending') { await demo.review(id, ok, note); n++; }
    return n;
  },
  async deleteMany(ids) {
    let n = 0;
    for (const id of ids) { try { await demo.deletePost(id); n++; } catch { /* not allowed: skip */ } }
    return n;
  },
  async importPosts(wsId, items, { batch, status, onProgress }) {
    await open();
    const m = mustMember(wsId);
    const byUrl = {};
    for (const it of items) for (const r of it.mediaRefs) {
      if (r.id || byUrl[r.ref] || !/^https?:/i.test(r.ref)) continue;
      const row = { id: uid(), workspace_id: wsId, kind: r.kind, url: r.ref, path: null, name: r.name, size: 0, width: null, height: null, created_by: me, created_at: now() };
      db.media.push(row); byUrl[r.ref] = row.id;
    }
    let n = 0;
    for (const it of items) {
      const row = applyRules(m, null, { caption: it.caption, overrides: it.overrides || {}, label: it.label || '', media_ids: it.mediaRefs.map((r) => r.id || byUrl[r.ref]).filter(Boolean), account_ids: it.account_ids, scheduled_at: it.scheduled_at, status, review_note: '', workspace_id: wsId, import_batch: batch });
      db.posts.push({ ...row, id: uid(), created_at: now(), updated_at: now() });
      if (++n % 50 === 0) { onProgress?.(n, items.length); await wait(30); }
    }
    const pend = db.posts.filter((p) => p.import_batch === batch && p.status === 'pending').length;
    if (pend) {
      const who = db.members.find((x) => x.workspace_id === wsId && x.user_id === me)?.name || 'Someone';
      db.members.filter((x) => x.workspace_id === wsId && x.role !== 'staff' && x.user_id !== me).forEach((x) => db.notifications.push({ id: uid(), workspace_id: wsId, user_id: x.user_id, kind: 'import', post_id: null, title: `${who} imported ${pend} posts for approval`, body: 'Open Posts → Need approval to check them.', read_at: null, created_at: now() }));
    }
    onProgress?.(n, items.length);
    await save();
    return n;
  },
  async undoImport(batch) {
    await open();
    const gone = db.posts.filter((p) => p.import_batch === batch && !SENT.includes(p.status)).map((p) => p.id);
    db.posts = db.posts.filter((p) => !gone.includes(p.id));
    db.results = db.results.filter((r) => !gone.includes(r.post_id));
    await save();
    return gone.length;
  },
  async readNotifications(ids) {
    await open();
    for (const n of db.notifications) if (ids.includes(n.id) && !n.read_at) n.read_at = now();
    await save();
  },

  async addAccount(wsId, row) {
    await open(); await wait(); mustManager(wsId);
    const a = { id: uid(), workspace_id: wsId, avatar: null, handle: '', mode: 'test', status: 'ok', external_id: null, created_at: now(), updated_at: now(), ...row };
    db.accounts.push(a); await save(); return a;
  },
  async updateAccount(id, patch) {
    await open(); const a = db.accounts.find((x) => x.id === id); mustManager(a.workspace_id);
    Object.assign(a, patch, { updated_at: now() }); await save(); return a;
  },
  async deleteAccount(id) {
    await open(); const a = db.accounts.find((x) => x.id === id); mustManager(a.workspace_id);
    db.accounts = db.accounts.filter((x) => x.id !== id); await save();
  },

  /** Keeps the picture on this device (pictures over 6 MB and videos are shown but not kept after reload). */
  async upload(wsId, file, meta) {
    await open(); mustMember(wsId); await wait(300);
    let url = URL.createObjectURL(file);
    if (meta.kind === 'image' && file.size < 6 * 1024 * 1024) url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    const row = { id: uid(), workspace_id: wsId, kind: meta.kind, url, path: null, name: file.name, size: file.size, width: meta.width || null, height: meta.height || null, duration: meta.duration || null, poster: meta.poster || null, created_by: me, created_at: now() };
    db.media.push(row); await save(); return row;
  },
  async deleteMedia(m) {
    await open(); const x = db.media.find((y) => y.id === m.id); if (!x) return;
    const mm = mustMember(x.workspace_id);
    if (mm.role === 'staff' && x.created_by !== me) throw new Error('You can only delete your own files');
    db.media = db.media.filter((y) => y.id !== m.id); await save();
  },

  // Pretend Facebook Login: the screen shows these Pages / Instagram accounts to pick from.
  async metaStart(wsId) { await open(); mustManager(wsId); metaWs = wsId; return { demo: true, id: 'demo-meta' }; },
  async metaList() {
    await open();
    const W = db.workspaces.find((w) => w.id === metaWs) || db.workspaces[0];
    const base = W.name;
    const items = [
      { key: 'facebook:demo1', platform: 'facebook', external_id: 'demo1', name: base, handle: '', avatar: null, page_name: base },
      { key: 'instagram:demo2', platform: 'instagram', external_id: 'demo2', name: base, handle: `@${base.toLowerCase().replace(/[^a-z0-9]/g, '')}`, avatar: null, page_name: base },
      { key: 'facebook:demo3', platform: 'facebook', external_id: 'demo3', name: `${base} Deliveries`, handle: '', avatar: null, page_name: `${base} Deliveries` },
    ];
    return { items: items.map((x) => ({ ...x, already: db.accounts.some((a) => a.workspace_id === W.id && a.platform === x.platform && a.external_id === x.external_id) })) };
  },
  async metaFinish(_id, keys) {
    const { items } = await demo.metaList();
    const W = db.workspaces.find((w) => w.id === metaWs) || db.workspaces[0];
    let added = 0;
    for (const x of items.filter((i) => keys.includes(i.key))) {
      const old = db.accounts.find((a) => a.workspace_id === W.id && a.platform === x.platform && a.external_id === x.external_id);
      const row = { name: x.name, handle: x.handle, mode: 'live', status: 'ok', external_id: x.external_id, demo_connected: true, updated_at: now() };
      if (old) Object.assign(old, row); else db.accounts.push({ id: uid(), workspace_id: W.id, platform: x.platform, avatar: null, created_at: now(), ...row });
      added++;
    }
    await save();
    return { added };
  },
  async aiUsed(wsId) { await open(); return (db.aiUsage || []).filter((x) => x.ws === wsId && x.at.slice(0, 7) === now().slice(0, 7)).length; },
  async aiWrite(wsId, req) {
    await open(); mustMember(wsId);
    const ws = db.workspaces.find((w) => w.id === wsId);
    const used = await demo.aiUsed(wsId);
    const limit = ws.ai_monthly_limit ?? 300;
    if (used >= limit) throw new Error(`This workspace has used all ${limit} AI requests for this month.`);
    if (req.mode === 'improve' ? !String(req.text || '').trim() : !String(req.brief || '').trim()) throw new Error(req.mode === 'improve' ? 'Write some text first' : 'Say what the post is about');
    await wait(900);
    (db.aiUsage ||= []).push({ ws: wsId, at: now() });
    await save();
    return { options: demoWrite(req, ws.name), used: used + 1, limit, demo: true };
  },
  async updateWorkspace(id, patch) { await open(); mustManager(id); Object.assign(db.workspaces.find((w) => w.id === id), patch, { updated_at: now() }); await save(); },
  async deleteWorkspace(id) {
    await open(); if (mustMember(id).role !== 'owner') throw new Error('Only an owner can delete the workspace');
    for (const k of ['workspaces']) db[k] = db[k].filter((x) => x.id !== id);
    for (const k of ['members', 'accounts', 'media', 'posts', 'results']) db[k] = db[k].filter((x) => x.workspace_id !== id);
    delete db.secrets[id]; await save();
  },
  async updateMember(wsId, userId, patch) {
    await open(); const r = mustManager(wsId).role;
    const m = db.members.find((x) => x.workspace_id === wsId && x.user_id === userId);
    if ((m.role === 'owner' || patch.role === 'owner') && r !== 'owner') throw new Error('Only an owner can change an owner');
    if (m.role === 'owner' && patch.role && patch.role !== 'owner' && !db.members.some((x) => x.workspace_id === wsId && x.role === 'owner' && x.user_id !== userId)) throw new Error('The workspace needs at least one owner');
    Object.assign(m, patch); await save();
  },
  async removeMember(wsId, userId) {
    await open();
    const m = db.members.find((x) => x.workspace_id === wsId && x.user_id === userId);
    if (userId !== me) mustManager(wsId);
    if (m.role === 'owner') throw new Error('An owner can\'t be removed');
    db.members = db.members.filter((x) => x !== m); await save();
  },
  async newInvite(wsId) { await open(); mustManager(wsId); db.secrets[wsId] = Math.random().toString(36).slice(2, 8).toUpperCase(); await save(); return db.secrets[wsId]; },

  /** The pretend publisher: same rules as socialsplus.run_due() on the server. */
  async runDue() {
    await open();
    const due = db.posts.filter((p) => p.status === 'scheduled' && p.scheduled_at && Date.parse(p.scheduled_at) <= Date.now());
    for (const p of due) {
      for (const a of p.account_ids) {
        const A = db.accounts.find((x) => x.id === a);
        if (!A || db.results.some((r) => r.post_id === p.id && r.account_id === a && r.status !== 'failed')) continue;
        db.results = db.results.filter((r) => !(r.post_id === p.id && r.account_id === a));
        const ok = A.mode === 'test' || (A.demo_connected && A.status === 'ok');
        const fakeUrl = A.platform === 'instagram' ? 'https://www.instagram.com/' : 'https://www.facebook.com/';
        db.results.push({ id: uid(), post_id: p.id, workspace_id: p.workspace_id, account_id: a, platform: A.platform, status: A.mode === 'test' ? 'test' : ok ? 'published' : 'failed', external_id: null, url: ok && A.mode !== 'test' ? fakeUrl : null, error: ok ? null : 'The connection to this account has expired. Connect it again in Accounts.', at: now() });
      }
      p.status = outcome(db.results.filter((r) => r.post_id === p.id));
      alert(p, 'scheduled', null);
      p.published_at = p.status === 'failed' ? null : now();
    }
    if (due.length) await save();
    return due.length;
  },
};
