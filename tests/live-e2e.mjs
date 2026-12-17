// Live check against the real Supabase project. Makes throwaway users, then deletes everything it made.
// Run: node tests/live-e2e.mjs   (reads .env.local; cleanup uses the CLI login via scripts/sql.mjs)
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const URL = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_ANON_KEY;
const TAG = `sap-e2e-${Date.now()}`;
const mk = () => createClient(URL, KEY, { db: { schema: 'socialsplus' }, auth: { persistSession: false } });
const results = [];
const ok = (name, cond, extra = '') => results.push([cond ? '✔' : '✖', name, cond ? '' : extra]);
const must = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('node', ['scripts/sql.mjs', '-e', q], { encoding: 'utf8' });

const owner = mk(), staff = mk(), outsider = mk();
let ws;
try {
  for (const [c, who] of [[owner, 'owner'], [staff, 'staff'], [outsider, 'out']]) await must(c.auth.signUp({ email: `${TAG}-${who}@example.com`, password: 'test-pass-123' }));
  ok('sign up (no email confirmation needed)', true);

  ws = await must(owner.rpc('create_workspace', { p_name: 'E2E Bakery', p_my_name: 'Owner', p_timezone: 'Africa/Accra' }));
  const [{ invite_code: code }] = await must(owner.from('workspace_secrets').select('invite_code').eq('workspace_id', ws));
  await must(staff.rpc('join_workspace', { p_code: code, p_my_name: 'Staff' }));
  ok('create workspace + join with code', !!ws && code.length === 6);
  ok('outsider sees no workspace', (await must(outsider.from('workspaces').select('id'))).length === 0);

  const acc = (await must(owner.from('accounts').insert({ workspace_id: ws, platform: 'facebook', name: 'E2E Page' }).select()))[0];
  const staffAcc = await staff.from('accounts').insert({ workspace_id: ws, platform: 'x', name: 'nope' });
  ok('owner adds account; staff cannot', !!acc && !!staffAcc.error);

  // storage upload under the workspace folder
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const path = `${ws}/e2e.png`;
  await must(owner.storage.from('socialsplus').upload(path, png, { contentType: 'image/png' }));
  const pub = owner.storage.from('socialsplus').getPublicUrl(path).data.publicUrl;
  const fetched = await fetch(pub);
  const bad = await outsider.storage.from('socialsplus').upload(`${ws}/hack.png`, png, { contentType: 'image/png' });
  ok('upload to library, public link works, outsider blocked', fetched.ok && !!bad.error, `${fetched.status} ${bad.error?.message}`);
  const media = (await must(owner.from('media').insert({ workspace_id: ws, kind: 'image', url: pub, path, name: 'e2e.png', size: png.length }).select()))[0];

  const past = new Date(Date.now() - 30e3).toISOString();
  const post = (await must(owner.from('posts').insert({ workspace_id: ws, caption: 'E2E now', account_ids: [acc.id], media_ids: [media.id], scheduled_at: past, status: 'scheduled' }).select()))[0];
  // a "live" Facebook account with a fake (but properly encrypted) token: Facebook must reject it
  const liveAcc = (await must(owner.from('accounts').insert({ workspace_id: ws, platform: 'facebook', name: 'E2E Live Page', mode: 'live', external_id: '100000000000001' }).select()))[0];
  const k = await crypto.subtle.importKey('raw', Buffer.from(env.SOCIALSPLUS_TOKEN_KEY, 'base64'), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode('FAKE-TOKEN-E2E')));
  sql(`insert into socialsplus.account_tokens (account_id, access_token) values ('${liveAcc.id}', 'v1:${Buffer.from(iv).toString('base64')}:${ct.toString('base64')}')`);
  const livePost = (await must(owner.from('posts').insert({ workspace_id: ws, caption: 'E2E live', account_ids: [liveAcc.id], scheduled_at: past, status: 'scheduled' }).select()))[0];
  const sp = (await must(staff.from('posts').insert({ workspace_id: ws, caption: 'E2E staff', account_ids: [acc.id], scheduled_at: past, status: 'scheduled' }).select()))[0];
  ok('staff post goes to approval', sp.status === 'pending', sp.status);

  // wait for the every-minute publisher
  let st = 'scheduled';
  for (let i = 0; i < 16 && st === 'scheduled'; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    st = (await must(owner.from('posts').select('status').eq('id', post.id)))[0].status;
  }
  const res = await must(owner.from('post_results').select('status').eq('post_id', post.id));
  ok('pg_cron publisher marked the post published (test mode)', st === 'published' && res[0]?.status === 'test', `${st} ${JSON.stringify(res)}`);
  let ls = 'scheduled';
  for (let i = 0; i < 30 && ['scheduled', 'publishing'].includes(ls); i++) {
    ls = (await must(owner.from('posts').select('status').eq('id', livePost.id)))[0].status;
    if (['scheduled', 'publishing'].includes(ls)) await new Promise((r) => setTimeout(r, 5000));
  }
  const lr = (await must(owner.from('post_results').select('status, error, tries').eq('post_id', livePost.id)))[0];
  const la = (await must(owner.from('accounts').select('status').eq('id', liveAcc.id)))[0];
  ok('live publishing: cron → queue → publisher → Facebook rejects fake login → account needs reconnecting', ls === 'failed' && lr?.status === 'failed' && /expired|Connect it again/i.test(lr.error) && la.status === 'expired', JSON.stringify({ ls, lr, la }));
  ok('live publishing: tokens not readable by the app', !!(await owner.from('account_tokens').select('*')).error);
  const pubCall = await fetch(`${URL}/functions/v1/socialsplus-publish`, { method: 'POST', body: '{}' });
  ok("publisher refuses calls without the server secret", pubCall.status === 401, String(pubCall.status));
  const cs = await owner.functions.invoke('socialsplus-connect', { body: { action: 'start', workspace_id: ws, return_to: 'https://nyamebabaku-lab.github.io/socials-assist-plus/' } });
  const csBody = cs.error ? await cs.error.context.json().catch(() => ({})) : cs.data;
  ok('connect: says "not set up yet" until the Meta app keys are added', (cs.error && csBody.setup === true) || !!csBody.url, JSON.stringify(csBody));
  const cst = await staff.functions.invoke('socialsplus-connect', { body: { action: 'start', workspace_id: ws, return_to: 'https://nyamebabaku-lab.github.io/socials-assist-plus/' } });
  ok('connect: staff cannot start it', !!cst.error);
  ok('staff post not published while pending', (await must(owner.from('posts').select('status').eq('id', sp.id)))[0].status === 'pending');

  const rv = await staff.rpc('review_post', { p_id: sp.id, p_ok: true });
  await must(owner.rpc('review_post', { p_id: sp.id, p_ok: false, p_note: 'fix' }));
  ok('only a manager can review', !!rv.error && (await must(staff.from('posts').select('status').eq('id', sp.id)))[0].status === 'rejected');

  // alerts
  const ownerNotes = await must(owner.from('notifications').select('kind, post_id'));
  const staffNotes = await must(staff.from('notifications').select('id, kind, post_id, user_id'));
  ok('alerts: manager told of pending post, staff told it was sent back', ownerNotes.some((n) => n.kind === 'pending' && n.post_id === sp.id) && staffNotes.some((n) => n.kind === 'rejected' && n.post_id === sp.id), JSON.stringify([ownerNotes, staffNotes]));
  ok('alerts: each person sees only their own', staffNotes.every((n) => n.kind !== 'pending'));
  await must(staff.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', staffNotes[0].id));
  ok('alerts: mark as read', !!(await must(staff.from('notifications').select('read_at').eq('id', staffNotes[0].id)))[0].read_at);

  // bulk import by staff → one summary alert → manager approves all → undo
  const batch = crypto.randomUUID();
  const later = new Date(Date.now() + 864e5).toISOString();
  await must(staff.from('posts').insert([1, 2, 3].map((i) => ({ workspace_id: ws, caption: `E2E import ${i}`, account_ids: [acc.id], scheduled_at: later, status: 'scheduled', import_batch: batch, label: 'E2E' }))));
  await must(staff.rpc('notify_import', { p_batch: batch }));
  const imp = await must(owner.from('notifications').select('kind, title').in('kind', ['import', 'pending']));
  ok('import: posts wait for approval, one summary alert (not one per post)', imp.filter((n) => n.kind === 'import').length === 1 && imp.filter((n) => n.kind === 'pending').length === 1, JSON.stringify(imp));
  const ids = (await must(owner.from('posts').select('id').eq('import_batch', batch))).map((p) => p.id);
  const n = await must(owner.rpc('review_many', { p_ids: ids, p_ok: true, p_note: '' }));
  ok('bulk approve', n === 3 && (await must(owner.from('posts').select('status').eq('import_batch', batch))).every((p) => p.status === 'scheduled'), String(n));
  const gone = await must(owner.from('posts').delete().eq('import_batch', batch).not('status', 'in', '(publishing,published,partial)').select('id'));
  ok('undo import', gone.length === 3);

  // AI writer
  await must(owner.from('workspaces').update({ brand_voice: 'E2E voice', ai_monthly_limit: 99999 }).eq('id', ws));
  const [wsRow] = await must(owner.from('workspaces').select('brand_voice, ai_monthly_limit').eq('id', ws));
  ok('AI: owner saves brand voice; cannot raise own limit', wsRow.brand_voice === 'E2E voice' && wsRow.ai_monthly_limit === 300, JSON.stringify(wsRow));
  const ask = async (c) => { const r = await c.functions.invoke('socialsplus-ai', { body: { workspace_id: ws, mode: 'write', brief: 'Christmas cakes now taking orders: small GH₵150, medium GH₵250, large GH₵400. Order 3 days ahead on WhatsApp.', platforms: ['facebook', 'instagram', 'x', 'youtube'] } }); return r.error ? { status: r.error.context?.status, body: await r.error.context?.json?.().catch(() => null) } : { status: 200, body: r.data }; };
  const outAsk = await ask(outsider);
  const staffAsk = await ask(staff);
  const keySet = staffAsk.status === 200;
  if (keySet) console.log('AI_SAMPLE', JSON.stringify(staffAsk.body, null, 1));
  ok('AI: outsider refused', outAsk.status === 403, JSON.stringify(outAsk));
  ok(keySet ? 'AI: staff gets captions' : 'AI: staff gets "not switched on yet" (no key)', keySet ? staffAsk.body.options?.length > 0 : staffAsk.status === 503 && /not switched on/.test(staffAsk.body?.error), JSON.stringify(staffAsk));
  ok('AI: usage readable', typeof (await must(staff.rpc('ai_used', { ws }))) === 'number');
  sql(`update socialsplus.workspaces set ai_monthly_limit = 0 where id = '${ws}'`);
  const capped = await ask(staff);
  ok('AI: monthly limit enforced', capped.status === 429 && /used all 0/.test(capped.body?.error), JSON.stringify(capped));

  const edit = await owner.from('posts').update({ caption: 'changed' }).eq('id', post.id);
  ok('published post is locked', /gone out/.test(edit.error?.message || ''), edit.error?.message);
  ok('outsider reads no posts', (await must(outsider.from('posts').select('id'))).length === 0);
  ok('tokens table closed to the app', !!(await owner.from('account_tokens').select('*')).error);

  await owner.storage.from('socialsplus').remove([path]);
  const del = await must(owner.from('workspaces').delete().eq('id', ws).select('id'));
  ok('owner deletes the workspace', del.length === 1);
  ws = null;
} catch (e) {
  ok('unexpected error', false, e.message);
} finally {
  if (ws) sql(`delete from socialsplus.workspaces where id = '${ws}'`);
  sql(`delete from auth.users where email like '${TAG}-%@example.com'`);   // storage files are removed through the API above
  const left = sql(`select (select count(*) from auth.users where email like 'sap-e2e-%') users, (select count(*) from socialsplus.workspaces) workspaces, (select count(*) from storage.objects where bucket_id = 'socialsplus') files`);
  console.log('cleanup left:', left.trim());
}
for (const r of results) console.log(r.filter(Boolean).join('  '));
const bad = results.filter((r) => r[0] === '✖').length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
